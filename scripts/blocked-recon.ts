/**
 * Read-only look at application sites the cloud marked "needs her" (account, bot check, form did not open):
 * which frames, boxes (also inside shadow roots), buttons and check widgets each step shows. It only presses
 * buttons that open a page (Apply, Apply Manually, I'm interested); it never types, signs in or submits.
 *   npx tsx scripts/blocked-recon.ts <url> [<url> ...]
 */
import { chromium, type Frame, type Page } from "playwright-core";

const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";

const DUMP = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const all = [];
  const walk = (root, depth) => { for (const e of root.querySelectorAll("*")) { all.push([e, depth]); if (e.shadowRoot) walk(e.shadowRoot, depth + 1); } };
  walk(document, 0);
  const lab = (e) => (e.getAttribute("aria-label") || (e.labels && e.labels[0] && e.labels[0].innerText) || e.getAttribute("placeholder") || e.name || e.id || "").replace(/\\s+/g, " ").trim().slice(0, 60);
  const boxes = all.filter(([e]) => /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) && e.type !== "hidden").map(([e, d]) => (d ? "[shadow" + d + "] " : "") + e.tagName.toLowerCase() + ":" + (e.type || "") + (vis(e) ? "" : "(hidden)") + " " + lab(e) + (e.getAttribute("data-automation-id") ? " @" + e.getAttribute("data-automation-id") : ""));
  const buttons = all.filter(([e]) => (e.tagName === "BUTTON" || e.getAttribute("role") === "button" || (e.tagName === "A" && /apply|sign|creat|interest|next|continue|submit/i.test(e.innerText || ""))) && vis(e)).map(([e]) => ((e.innerText || e.getAttribute("aria-label") || "").replace(/\\s+/g, " ").trim().slice(0, 40)) + (e.getAttribute("data-automation-id") ? " @" + e.getAttribute("data-automation-id") : "")).filter(Boolean);
  const autos = [...new Set(all.map(([e]) => e.getAttribute("data-automation-id")).filter(Boolean))];
  const custom = [...new Set(all.map(([e]) => e.tagName.toLowerCase()).filter((t) => t.includes("-")))];
  const checks = [...document.querySelectorAll("iframe")].map((f) => f.src).filter((s) => /captcha|turnstile|challenge|datadome|arkose|funcaptcha/i.test(s));
  const text = (document.body && document.body.innerText || "").replace(/\\s+/g, " ").slice(0, 300);
  return { boxes: boxes.slice(0, 60), nBoxes: boxes.length, buttons: [...new Set(buttons)].slice(0, 30), autos: autos.slice(0, 80), custom: custom.slice(0, 30), checks, text };
})()`;

async function dump(page: Page, step: string): Promise<void> {
  console.log(`\n=== ${step}: ${page.url()}\n    title: ${await page.title().catch(() => "")}`);
  for (const f of page.frames()) {
    const r = (await (f as Frame).evaluate(DUMP).catch((e: Error) => ({ error: String(e.message).slice(0, 120) }))) as Record<string, unknown>;
    if (f !== page.mainFrame() && !(r as { nBoxes?: number }).nBoxes && !(r as { buttons?: string[] }).buttons?.length) continue;
    console.log(`  -- frame ${f === page.mainFrame() ? "main" : f.url().slice(0, 140)}`);
    for (const [k, v] of Object.entries(r)) console.log(`     ${k}: ${Array.isArray(v) ? v.join(" | ") : String(v)}`);
  }
}

async function press(page: Page, re: RegExp, autoId?: string): Promise<boolean> {
  const cands = [
    ...(autoId ? [page.locator(`[data-automation-id="${autoId}"]`)] : []),
    page.getByRole("button", { name: re }),
    page.getByRole("link", { name: re }),
  ];
  for (const c of cands) {
    const l = c.filter({ visible: true }).first();
    if (await l.count().catch(() => 0)) {
      await l.click({ timeout: 5000 }).catch(() => {});
      await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
      await page.waitForTimeout(2500);
      return true;
    }
  }
  return false;
}

async function main(): Promise<void> {
  const urls = process.argv.slice(2);
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
  for (const arg of urls) {
    const [url = "", ...needles] = arg.split("::");
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(3000);
      await dump(page, "open");
      if (/myworkdayjobs/.test(url)) {
        await press(page, /^accept( cookies)?$/i, "legalNoticeAcceptButton");
        if (await press(page, /^apply$/i, "adventureButton")) await dump(page, "after Apply");
        if (await press(page, /^apply manually$/i, "applyManually")) await dump(page, "after Apply Manually");
      } else if (/zohorecruit/.test(url)) {
        if (await press(page, /^i['’]m interested$/i)) await dump(page, "after I'm interested");
      } else if (/smartrecruiters/.test(url) && !/oneclick-ui/.test(url)) {
        if (await press(page, /^(i['’]m interested|apply( now)?)$/i)) await dump(page, "after I'm interested");
      } else if (!/\/apply\/email|login/.test(url)) {
        if (await press(page, /^\s*(apply( now| for this (job|position))?|apply online)\s*$/i)) await dump(page, "after Apply");
      }
      // the HTML around texts given after "::" (to teach the page code a widget), e.g. url::I agree::NEXT
      for (const n of needles) {
        const html = await page.evaluate((t) => {
          const hit = [...document.querySelectorAll("label, button, span, a, div")].find((e) => e.children.length < 4 && (e.textContent || "").trim().toLowerCase().startsWith(t.toLowerCase()));
          let b: Element | null | undefined = hit;
          for (let i = 0; i < 2 && b?.parentElement; i++) b = b.parentElement;
          return b ? b.outerHTML.replace(/\s+/g, " ").slice(0, 3000) : "(not found)";
        }, n!).catch((e: Error) => String(e.message));
        console.log(`  -- html around "${n}":\n${html}`);
      }
    } catch (e) {
      console.log(`\n=== ${url}\n  error: ${(e as Error).message.slice(0, 200)}`);
    }
    await ctx.close();
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
