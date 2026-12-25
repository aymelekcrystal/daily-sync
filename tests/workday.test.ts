import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright-core";
import { loadConfig } from "../engine/core/config.js";
import { root } from "./helpers.js";

const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const run = existsSync(CHROME) ? describe : describe.skip;
const fixture = "file://" + join(import.meta.dirname, "fixtures", "form-workday.html");
const ext = (f: string) => readFileSync(join(import.meta.dirname, "..", "extension", f), "utf8");

// the extension's page script with a fake chrome.runtime (as in extension.test.ts)
const stub = (queue: unknown, pw: string | null = null, store: Record<string, unknown> = {}) => `
  window.__inbox = []; window.__msgs = []; window.__store = ${JSON.stringify(store)};
  window.chrome = { runtime: { onMessage: { addListener() {} }, sendMessage(msg, cb) { setTimeout(() => {
    if (msg.type === "queue") cb({ ok: true, data: (() => { const q = ${JSON.stringify(queue)}; const m = /[#&]ds=([^&]+)/.exec(location.hash); let id = m ? decodeURIComponent(m[1]) : ""; try { if (id) sessionStorage.setItem("__bg_id", id); else id = sessionStorage.getItem("__bg_id") || ""; } catch {} for (const j of q.jobs || []) if (j.id === id && !j.keepUrl) j.url = location.href.split("#")[0]; return q; })() });
    else if (msg.type === "file") cb({ ok: true, data: btoa("%PDF-1.4 test") });
    else if (msg.type === "account:creds") cb({ ok: true, data: ${JSON.stringify(pw)} });
    else if (msg.type === "inbox") { window.__inbox.push(msg.body); cb({ ok: true, data: true }); }
    else if (msg.type === "store:get") cb({ ok: true, data: window.__store[msg.key] ?? null });
    else if (msg.type === "store:set") { window.__store[msg.key] = msg.value; cb({ ok: true }); }
    else if (msg.type === "pending:set") { try { sessionStorage.setItem("__bg_pend", JSON.stringify({ ...msg.body, hops: 0 })); } catch {} cb({ ok: true }); }
    else if (msg.type === "pending:clear") { try { sessionStorage.removeItem("__bg_pend"); } catch {} cb({ ok: true }); }
    else if (msg.type === "pending?") { let p = null; try { p = JSON.parse(sessionStorage.getItem("__bg_pend") || "null"); } catch {} if (p && (Date.now() - p.at > 300000 || p.hops >= 2)) p = null; if (p) { try { sessionStorage.setItem("__bg_pend", JSON.stringify({ ...p, hops: p.hops + 1 })); } catch {} } cb({ ok: true, data: p }); }
    else if (msg.type === "claim") { const k = "sent:" + msg.id; const granted = !window.__store[k]; if (granted) window.__store[k] = new Date().toISOString(); cb({ ok: true, data: { granted } }); }
    else { if (String(msg.type).startsWith("auto:")) window.__msgs.push(msg); cb({ ok: true, data: null }); }
  }, 5); } } };`;

type W = { __wd: { submitted: boolean; pages: string[]; presses: number; resume?: string; account?: { email: string; pw: string; same: boolean; terms: boolean } }; __msgs: { type: string; sent?: boolean; why?: string }[]; __inbox: { sent: boolean; job: string }[] };

run("Workday: every page of the application in her Chrome", { concurrent: true }, () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] }); }, 30000);
  afterAll(async () => { await browser?.close(); });

  const cfg = loadConfig(root);
  const queue = {
    resumeStem: "Crystal_Aymelek",
    bank: { "first name": "Crystal", "last name": "Aymelek", "phone number": "9195550000", "how did you hear about us": "IMPLAN Careers Website" },
    ctx: { profile: { person: cfg.profile.person }, answers: cfg.answers },
    jobs: [{ id: "workday:acme:JR1", company: "Acme", title: "QA", url: "https://acme.wd5.myworkdayjobs.com/External/job/Remote/QA_JR1", resume: "profile/state/pdf/x/Crystal_Aymelek_Resume.pdf", chrome: true,
      manual: "this site needs an account first", items: [{ n: 1, label: "Have you ever worked for Acme?", answer: "No" }] }],
  };
  const open = async (hash: string, search = ""): Promise<Page> => {
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(fixture + search + "#ds=" + encodeURIComponent("workday:acme:JR1") + hash);
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    return page;
  };

  it("opens Apply -> Autofill with Resume, fills each page, goes on page by page and sends on Review (auto)", async () => {
    const page = await open("&send=1&auto=1");
    await page.waitForFunction(() => (window as unknown as W).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 90000 });
    const w = await page.evaluate(() => ({ wd: (window as unknown as W).__wd, msgs: (window as unknown as W).__msgs, inbox: (window as unknown as W).__inbox }));
    expect(w.wd.pages).toEqual(["posting", "resume", "info", "questions", "review", "done"]);
    expect(w.wd.resume).toBe("Crystal_Aymelek_Resume.pdf");
    expect(w.wd.submitted).toBe(true);
    expect(w.msgs.map((m) => m.type)).toEqual(["auto:clicked", "auto:done"]);
    expect(w.msgs[1]).toMatchObject({ sent: true });
    expect(w.inbox[0]).toMatchObject({ job: "workday:acme:JR1", sent: true });
    await page.close();
  }, 120000);

  it("fills Workday's lists and its source prompt with plain answers (her saved answer for another company is not an option)", async () => {
    const page = await open(""); // Düzelt: fills and goes on, but never presses Submit
    await page.waitForFunction(() => (window as unknown as W).__wd.pages.includes("review"), undefined, { timeout: 90000 });
    await page.waitForTimeout(3000);
    const w = await page.evaluate(() => (window as unknown as W).__wd);
    expect(w.submitted).toBe(false);
    expect(w.pages.at(-1)).toBe("review");
    await page.close();
  }, 120000);

  it("on the sign-in screen it asks her to sign in once and goes on by itself after that", async () => {
    const page = await open("&send=1&auto=1", "?signedin=0");
    await page.waitForFunction(() => (window as unknown as W).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 40000 });
    const m = await page.evaluate(() => (window as unknown as W).__msgs.find((x) => x.type === "auto:done")!);
    expect(m.sent).toBe(false);
    expect(m.why).toMatch(/sign in once/);
    // she signs in (in her own visible window): the pages are filled after that
    await page.evaluate(() => (window as unknown as { __signIn: () => void }).__signIn());
    await page.waitForFunction(() => (window as unknown as W).__wd.pages.includes("review"), undefined, { timeout: 90000 });
    await page.close();
  }, 150000);

  it("Oracle: email and terms on the first page, NEXT, then the application is filled and sent (auto)", async () => {
    // her fact sheet (on her computer only) says to tick terms / privacy consent boxes
    const q = { ...queue, ctx: { ...queue.ctx, answers: { ...cfg.answers, facts: { ...(cfg.answers.facts ?? {}), attest: true } } }, jobs: [{ id: "oracle:acme:9", company: "Acme", title: "QA", url: "https://edmn.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/9", resume: "profile/state/pdf/x/Crystal_Aymelek_Resume.pdf", chrome: true, manual: "this site needs an account first", items: [] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(q));
    await page.goto(fixture.replace("form-workday", "form-oracle") + "#ds=" + encodeURIComponent("oracle:acme:9") + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as W).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 60000 });
    const w = await page.evaluate(() => ({ or: (window as unknown as { __or: { pages: string[]; submitted: boolean } }).__or, msgs: (window as unknown as W).__msgs }));
    expect(w.msgs.at(-1)).toMatchObject({ sent: true });
    expect(w.or).toEqual({ pages: ["email", "form"], submitted: true });
    await page.close();
  }, 90000);

  it("her Chrome never sends a talent-community page (name but no resume), nor past a robot-check box", async () => {
    for (const search of ["", "?robot=1"]) {
      // the robot-check case is a job allowed to go out by itself anyway: only the check may stop it
      const q = { ...queue, jobs: [{ id: "x:acme:1", company: "Acme", title: "QA", url: "https://x.com/1", ...(search ? { full: true } : { chrome: true, manual: "the form did not open by itself" }), items: [] }] };
      const page = await browser.newPage();
      await page.addInitScript(stub(q));
      await page.goto(fixture.replace("form-workday", "form-talent") + search + "#ds=" + encodeURIComponent("x:acme:1") + "&send=1&auto=1");
      await page.addScriptTag({ content: ext("read.js") });
      await page.addScriptTag({ content: ext("content.js") });
      await page.waitForFunction(() => (window as unknown as W).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 40000 });
      const w = await page.evaluate(() => ({ clicks: (window as unknown as { __clicks: number }).__clicks, msgs: (window as unknown as W).__msgs }));
      expect(w.clicks).toBe(0);
      expect(w.msgs.at(-1)!.why).toMatch(search ? /robot check/ : /may not be the application/);
      await page.close();
    }
  }, 90000);

  it("review 2026-12-25: a talent-community page is never sent, even for a posting marked complete", async () => {
    const q = { ...queue, jobs: [{ id: "x:acme:2", company: "Acme", title: "QA", url: "https://x.com/2", full: true, auto: true, items: [] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(q));
    await page.goto(fixture.replace("form-workday", "form-talent") + "?robot=solved#ds=" + encodeURIComponent("x:acme:2") + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as { __msgs: { type: string }[] }).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 40000 });
    const w = await page.evaluate(() => ({ clicks: (window as unknown as { __clicks?: number }).__clicks || 0, done: (window as unknown as { __msgs: { type: string; sent?: boolean; why?: string }[] }).__msgs.find((m) => m.type === "auto:done") }));
    expect(w.clicks).toBe(0);
    expect(w.done).toMatchObject({ sent: false });
    await page.close();
  }, 60000);

  it("a robot box that is already passed, or the invisible kind, does not stop a send that may go out", async () => {
    for (const search of ["?robot=solved", "?robot=invisible"]) {
      const q = { ...queue, jobs: [{ id: "x:acme:2", company: "Acme", title: "QA", url: "https://x.com/2", full: true, items: [] }] };
      const page = await browser.newPage();
      await page.addInitScript(stub(q));
      await page.goto(fixture.replace("form-workday", "form-talent") + search + "#ds=" + encodeURIComponent("x:acme:2") + "&send=1&auto=1");
      // this test is about the robot box: the page is an application here (a talent-community page is never sent)
      await page.evaluate(() => { document.querySelector("h2")!.textContent = "Apply for QA Engineer"; });
      await page.addScriptTag({ content: ext("read.js") });
      await page.addScriptTag({ content: ext("content.js") });
      await page.waitForFunction(() => (window as unknown as { __clicks: number }).__clicks > 0, undefined, { timeout: 40000 });
      await page.close();
    }
  }, 90000);

  it("with the shared password saved, it opens the Workday account itself (her email, terms ticked) and sends", async () => {
    const page = await browser.newPage();
    await page.addInitScript(stub(queue, "Shared!Pass9"));
    await page.goto(fixture + "?signedin=0#ds=" + encodeURIComponent("workday:acme:JR1") + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as W).__wd.submitted, undefined, { timeout: 90000 });
    const w = await page.evaluate(() => ({ wd: (window as unknown as W).__wd, msgs: (window as unknown as W).__msgs }));
    expect(w.wd.account).toEqual({ email: cfg.profile.person.email, pw: "Shared!Pass9", same: true, terms: true });
    expect(w.wd.pages).toEqual(["posting", "signin", "emailsignin", "create", "resume", "info", "questions", "review", "done"]);
    await page.close();
  }, 120000);

  it("a wrong shared password is tried once per company, never again by itself (her account must not get locked)", async () => {
    const run1 = await browser.newPage();
    await run1.addInitScript(stub(queue, "Wrong!Pass9", { "acct:": "2026-12-25T00:00:00Z" })); // an account exists here
    await run1.goto(fixture + "?signedin=0#ds=" + encodeURIComponent("workday:acme:JR1") + "&send=1&auto=1");
    await run1.addScriptTag({ content: ext("read.js") });
    await run1.addScriptTag({ content: ext("content.js") });
    await run1.waitForFunction(() => (window as unknown as W).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 60000 });
    const r = await run1.evaluate(() => ({ msgs: (window as unknown as W).__msgs, store: (window as unknown as { __store: Record<string, string> }).__store }));
    expect(r.msgs.at(-1)!.why).toMatch(/did not let me in/);
    expect(r.store["acct-fail:"]).toBeTruthy();
    await run1.close();
    const run2 = await browser.newPage();
    await run2.addInitScript(stub(queue, "Wrong!Pass9", r.store));
    await run2.goto(fixture + "?signedin=0#ds=" + encodeURIComponent("workday:acme:JR1") + "&send=1&auto=1");
    await run2.addScriptTag({ content: ext("read.js") });
    await run2.addScriptTag({ content: ext("content.js") });
    await run2.waitForFunction(() => (window as unknown as W).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 60000 });
    const w = await run2.evaluate(() => ({ msgs: (window as unknown as W).__msgs, pages: (window as unknown as W).__wd.pages }));
    expect(w.msgs.at(-1)!.why).toMatch(/did not work on this company's Workday site before/);
    expect(w.pages).not.toContain("emailsignin");
    await run2.close();
  }, 150000);

  // second whole-program review, 2026-12-25: a press with no answer, a static hint, a text box called "password"
  const acct = async (search: string, store: Record<string, unknown>) => {
    const page = await browser.newPage();
    await page.addInitScript(stub(queue, "Shared!Pass9", store));
    await page.goto(fixture + "?signedin=0" + search + "#ds=" + encodeURIComponent("workday:acme:JR1") + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as W).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 60000 });
    const r = await page.evaluate(() => ({ msgs: (window as unknown as W).__msgs, wd: (window as unknown as W).__wd, store: (window as unknown as { __store: Record<string, string> }).__store,
      typed: [...document.querySelectorAll("input")].some((x) => x.value === "Shared!Pass9") }));
    await page.close();
    return r;
  };
  it("a sign-in press that got no answer is never pressed again on the next load", async () => {
    const r1 = await acct("&silent=1", { "acct:": "2026-12-25T00:00:00Z" });
    expect(r1.wd.presses).toBe(1);
    expect(r1.store["acct-try:"]).toBeTruthy();
    const r2 = await acct("&silent=1", r1.store);
    expect(r2.wd.presses).toBe(0);
    expect(r2.msgs.at(-1)!.why).toMatch(/tried the shared password/);
  }, 180000);
  it("a password-rule error beside a static verification hint is a failure, not an opened account", async () => {
    const r = await acct("&rules=1", {});
    expect(r.msgs.at(-1)!.why).toMatch(/password rules/);
    expect(r.store["acct:"]).toBeFalsy();
    expect(r.store["acct-fail:"]).toBeTruthy();
  }, 90000);
  it("the password is never typed into a box that shows it (not type=password)", async () => {
    const r = await acct("&pwtext=1", {});
    expect(r.typed).toBe(false);
    expect(r.wd.presses).toBe(0);
  }, 90000);
});
