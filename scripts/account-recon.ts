/**
 * Build step 4b, read-only reconnaissance of account sites (Workday, Oracle, iCIMS, SuccessFactors, Phenom).
 * Opens real postings, clicks Apply / "Apply Manually" style buttons, and prints what the page offers at each
 * step (buttons, inputs, automation ids) until a sign-in / create-account page shows. NEVER types into a form,
 * never creates an account, never submits. Usage: tsx scripts/account-recon.ts [perAts=3]
 */
import { chromium, type Page } from "playwright-core";
import { loadConfig } from "../engine/core/config.js";
import { loadFeed } from "../engine/pick/feed.js";
import { ADAPTERS, formTarget } from "../engine/forms/adapters.js";
import { reachAuth } from "../engine/forms/account.js";

const perAts = Number(process.argv[2] ?? 3);
const mode = process.argv[3] ?? "explore"; // "reach": test engine/forms/account.ts reachAuth (still types nothing)
const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";

const STEP_RE = /^\s*(apply( now| here| online| for this (job|position|role))?|apply manually|sign in with email|apply now »|autofill with resume|use my last application|start (your )?application|i'?m interested|continue|create account|sign in)\s*$/i;

const snapshot = (page: Page) =>
  page.evaluate(`(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const txt = (e) => (e.innerText || e.value || e.getAttribute("aria-label") || "").trim().replace(/\\s+/g, " ").slice(0, 50);
    const buttons = Array.from(document.querySelectorAll("button,a,[role=button],input[type=submit]")).filter(vis).map(txt).filter((t) => t && t.length < 40);
    const inputs = Array.from(document.querySelectorAll("input,select,textarea")).filter(vis).map((e) => (e.type || e.tagName) + ":" + (e.getAttribute("aria-label") || e.name || e.id || "").slice(0, 40) + (e.getAttribute("data-automation-id") ? "@" + e.getAttribute("data-automation-id") : ""));
    const autoIds = Array.from(new Set(Array.from(document.querySelectorAll("[data-automation-id]")).filter(vis).map((e) => e.getAttribute("data-automation-id")))).slice(0, 60);
    const iframes = Array.from(document.querySelectorAll("iframe")).map((f) => (f.src || "").slice(0, 80)).filter(Boolean).slice(0, 4);
    return { title: document.title.slice(0, 80), url: location.href.slice(0, 140), buttons: Array.from(new Set(buttons)).slice(0, 25), inputs: inputs.slice(0, 25), autoIds, iframes };
  })()`);

async function main(): Promise<void> {
  const cfg = loadConfig();
  const p = cfg.profile;
  const feed = await loadFeed(p.feed.jobsUrl, p.feed.descUrl);
  const byAts = new Map<string, { url: string; company: string }[]>();
  for (const j of feed.jobs) {
    const t = formTarget(j);
    if (!t || !ADAPTERS[t.ats]?.needsAccount) continue;
    const list = byAts.get(t.ats) ?? [];
    if (list.length < perAts) list.push({ url: t.url, company: j.company });
    byAts.set(t.ats, list);
  }
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
  for (const [ats, list] of byAts) {
    for (const t of list) {
      console.log(`\n===== ${ats} | ${t.company} | ${t.url}`);
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 1800 } });
      const page = await ctx.newPage();
      if (mode === "reach") {
        const ok = await reachAuth(page, ats, t.url).catch((e) => (console.log(`   error: ${String(e).slice(0, 120)}`), false));
        console.log(`   REACH ${ats} ${ok ? "ok" : "no"} ${page.url().slice(0, 120)}`);
        if (!ok) console.log(`   page: ${JSON.stringify(await snapshot(page).catch(() => null)).slice(0, 900)}`);
        await ctx.close();
        continue;
      }
      try {
        await page.goto(t.url, { waitUntil: "domcontentloaded", timeout: 45000 });
        await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
        const clicked = new Set<string>();
        const cookie = page.locator('[data-automation-id="legalNoticeAcceptButton"]');
        if (await cookie.count()) await cookie.first().click({ timeout: 3000 }).catch(() => {});
        for (let step = 0; step < 5; step++) {
          const s = (await snapshot(page)) as { inputs: string[] };
          console.log(`-- step ${step}: ${JSON.stringify(s)}`);
          for (const f of page.frames().slice(1)) {
            if (!/icims|apply|career/i.test(f.url())) continue;
            const fs = await snapshot(f as unknown as Page).catch(() => null);
            if (fs) console.log(`   frame ${f.url().slice(0, 80)}: ${JSON.stringify(fs)}`);
          }
          if (s.inputs.some((i) => /^(password|email):/i.test(i))) {
            const links = await page.getByRole("button").or(page.getByRole("link")).filter({ visible: true }).allInnerTexts().catch(() => []);
            console.log(`   auth page links: ${JSON.stringify(links.filter((t) => /account|sign|register|forgot/i.test(t)))}`);
            break;
          } // reached sign-in / email page: stop, type nothing
          // iCIMS keeps the whole posting in an iframe: click inside it
          const host = page.frames().find((f) => /icims\.com.*in_iframe=1/.test(f.url())) ?? page;
          const btn = host.getByRole("button", { name: STEP_RE }).or(host.getByRole("link", { name: STEP_RE })).filter({ visible: true });
          const names = await btn.allInnerTexts().catch(() => [] as string[]);
          // prefer "apply manually" over autofill; never press sign-in/create-account; never the same text twice
          const pick = names.findIndex((n) => /apply manually|sign in with email/i.test(n));
          const idx = pick >= 0 ? pick : names.findIndex((n) => !clicked.has(n.trim()) && !/sign in|create account|autofill|last application/i.test(n));
          if (idx >= 0) clicked.add(names[idx]!.trim());
          if (idx < 0) break;
          console.log(`   click: ${names[idx]}`);
          const popup = ctx.waitForEvent("page", { timeout: 4000 }).catch(() => null);
          await btn.nth(idx).click({ timeout: 5000 }).catch((e) => console.log(`   click failed: ${String(e).slice(0, 80)}`));
          const np = await popup;
          if (np) {
            console.log(`   opened new tab`);
            await np.waitForLoadState("domcontentloaded").catch(() => {});
          }
          const target = np ?? page;
          await target.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
          if (np) {
            const s2 = await snapshot(np);
            console.log(`-- new tab: ${JSON.stringify(s2)}`);
            break;
          }
        }
      } catch (e) {
        console.log(`   error: ${String(e).slice(0, 120)}`);
      } finally {
        await ctx.close();
      }
    }
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
