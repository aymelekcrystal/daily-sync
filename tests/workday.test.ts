import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright-core";
import { loadConfig } from "../engine/core/config.js";
import { root, TEST_PDF } from "./helpers.js";

const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const run = existsSync(CHROME) ? describe : describe.skip;
const fixture = "file://" + join(import.meta.dirname, "fixtures", "form-workday.html");
const ext = (f: string) => readFileSync(join(import.meta.dirname, "..", "extension", f), "utf8");

// the extension's page script with a fake chrome.runtime (as in extension.test.ts)
const stub = (queue: unknown, pw: string | null = null, store: Record<string, unknown> = {}, pwAt = 0) => `
  window.__inbox = []; window.__msgs = []; window.__store = ${JSON.stringify(store)};
  window.chrome = { runtime: { onMessage: { addListener() {} }, sendMessage(msg, cb) { setTimeout(() => {
    if (msg.type === "queue") cb({ ok: true, data: (() => { const q = ${JSON.stringify(queue)}; const m = /[#&]ds=([^&]+)/.exec(location.hash); let id = m ? decodeURIComponent(m[1]) : ""; try { if (id) sessionStorage.setItem("__bg_id", id); else id = sessionStorage.getItem("__bg_id") || ""; } catch {} for (const j of q.jobs || []) if (j.id === id && !j.keepUrl) j.url = location.href.split("#")[0]; return q; })() });
    else if (msg.type === "file") cb({ ok: true, data: btoa(${JSON.stringify(TEST_PDF)}) });
    else if (msg.type === "account:creds") cb({ ok: true, data: ${JSON.stringify(pw ? { pw, at: pwAt } : null)} });
    else if (msg.type === "account:lock") { const k = "acct-busy:" + msg.key; if (msg.release) { window.__store[k] = ""; cb({ ok: true, data: { granted: true } }); } else if (window.__store[k] && Date.now() - Date.parse(window.__store[k]) < 180000) cb({ ok: true, data: { granted: false } }); else { window.__store[k] = new Date().toISOString(); cb({ ok: true, data: { granted: true } }); } }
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
  beforeAll(async () => { browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:9" } }); /* nothing reaches a real site */ }, 30000);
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

  it("a search prompt other than 'How did you hear' takes her answer or nothing (never a near or first choice)", async () => {
    const q = { ...queue, jobs: [{ ...queue.jobs[0]!, items: [...queue.jobs[0]!.items, { n: 2, label: "Field of Study", answer: "Computer Science" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(q));
    await page.goto(fixture + "?study=1#ds=" + encodeURIComponent("workday:acme:JR1"));
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => !!document.querySelector("#source--source") && !!document.querySelector("[data-automation-id=formField-source] [data-automation-id=selectedItem]"), undefined, { timeout: 90000 });
    await page.waitForTimeout(4000);
    const chosen = await page.evaluate(() => [...document.querySelectorAll("[data-automation-id=formField-fieldOfStudy] [data-automation-id=selectedItem]")].map((x) => x.textContent));
    expect(chosen).toEqual([]);
    await page.close();
  }, 120000);

  it("work and school history rows are left as Workday filled them (no stop, no home town as a job's location)", async () => {
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(fixture + "?exp=1#ds=" + encodeURIComponent("workday:acme:JR1") + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as W).__msgs.some((m) => m.type === "auto:done") || !!document.querySelector("#we1-location"), undefined, { timeout: 90000 });
    await page.waitForFunction(() => (window as unknown as W).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 90000 });
    const r = await page.evaluate(() => ({ msgs: (window as unknown as W).__msgs, wd: (window as unknown as W).__wd, store: (window as unknown as { __store: Record<string, unknown> }).__store }));
    expect(r.wd.submitted).toBe(true);
    expect(r.msgs.at(-1)).toMatchObject({ sent: true });
    expect(Object.keys(r.store).filter((k) => /halt/.test(k))).toEqual([]);
    await page.close();
  }, 120000);
  it("an empty history row gets none of her own details", async () => {
    const page = await open("", "?exp=1");
    await page.waitForFunction(() => (window as unknown as W).__wd.pages.includes("questions"), undefined, { timeout: 90000 });
    await page.waitForTimeout(5000);
    const v = await page.evaluate(() => ["we1-company", "we1-location", "we2-title", "we2-company", "we2-location", "ed1-school", "ed1-field"].map((id) => (document.getElementById(id) as HTMLInputElement | null)?.value));
    expect(v).toEqual(["Oldco LLC", "Durham, NC", "", "", "", "", ""]);
    await page.close();
  }, 120000);

  it("a page she went back to is left as she has it: her own choice stays, Next is not pressed by itself", async () => {
    const page = await open(""); // her own page (Düzelt): fills and goes on to Review
    await page.waitForFunction(() => (window as unknown as W).__wd.pages.includes("review"), undefined, { timeout: 90000 });
    await page.waitForTimeout(1500);
    await page.click("[data-automation-id=pageFooterBackButton]");
    // she picks "Yes" by hand right away, before the page is read again
    await page.click("#q--a2");
    await page.click("ul.pop li:has-text('Yes')");
    await page.waitForTimeout(8000);
    const r = await page.evaluate(() => ({ last: (window as unknown as W).__wd.pages.at(-1), a2: document.getElementById("q--a2")?.textContent }));
    expect(r.last).toBe("questions");
    expect(r.a2).toBe("Yes");
    await page.close();
  }, 150000);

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

  const oracleCode = async (search: string, reply: object | null) => {
    const q = { ...queue, ctx: { ...queue.ctx, answers: { ...cfg.answers, facts: { ...(cfg.answers.facts ?? {}), attest: true } } }, jobs: [{ id: "oracle:acme:9", company: "Acme", title: "QA", url: "https://edmn.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/9", resume: "profile/state/pdf/x/Crystal_Aymelek_Resume.pdf", chrome: true, manual: "this site needs an account first", items: [] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(q) + `
      window.__asked = [];
      { const old = window.chrome.runtime.sendMessage; window.chrome.runtime.sendMessage = (m, cb) => m.type === "mail:code" ? (window.__asked.push(m), setTimeout(() => cb({ ok: true, data: window.__asked.length > 1 ? ${JSON.stringify(reply)} : { code: "" } }), 5)) : old(m, cb); }`);
    await page.goto(fixture.replace("form-workday", "form-oracle") + search + "#ds=" + encodeURIComponent("oracle:acme:9") + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as W).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 80000 });
    const w = await page.evaluate(() => ({ or: (window as unknown as { __or: { pages: string[]; submitted: boolean; typed?: string } }).__or, asked: (window as unknown as { __asked: { length: number; since: number }[] }).__asked, msgs: (window as unknown as W).__msgs, all: JSON.stringify([(window as unknown as W).__inbox, (window as unknown as { __store: object }).__store]) }));
    return { page, w };
  };

  it("Oracle: the code the site mailed is typed once it arrives, then the form is filled and sent; it is recorded nowhere", async () => {
    const { page, w } = await oracleCode("?code=1", { code: "482913" });
    expect(w.asked).toHaveLength(2); // the first look found nothing yet
    expect(w.asked[0]!.length).toBe(6);
    expect(w.or).toEqual({ pages: ["email", "code", "form"], submitted: true, typed: "482913" });
    expect(w.msgs.at(-1)).toMatchObject({ sent: true });
    expect(w.all).not.toContain("482913");
    await page.close();
  }, 100000);

  it("a mailed code that checks for a person is hers: never asked for, never typed; once she typed it the form is filled", async () => {
    const { page, w } = await oracleCode("?code=human", { code: "482913" });
    expect(w.asked).toEqual([]);
    expect(w.or.typed).toBeUndefined();
    expect(w.msgs.at(-1)).toMatchObject({ sent: false });
    expect(w.msgs.at(-1)!.why).toMatch(/mailed a code that is left to you/);
    for (let i = 0; i < 6; i++) { await page.focus(`#pin-code-${i + 1}`); await page.keyboard.type("482913"[i]!); }
    await page.click("text=VERIFY");
    await page.waitForFunction(() => (document.getElementById("fn") as HTMLInputElement | null)?.value === "Crystal", undefined, { timeout: 20000 });
    expect(await page.evaluate(() => (window as unknown as { __or: { submitted: boolean } }).__or.submitted)).toBe(false);
    await page.close();
  }, 100000);

  it("a wrong or unreadable code is left to her, and the page is not tried again by itself", async () => {
    for (const reply of [{ code: "111111" }, { why: "Your application Gmail is not signed in in this Chrome." }]) {
      const { page, w } = await oracleCode("?code=1", reply);
      expect(w.or.pages).toEqual(["email", "code"]);
      expect(w.msgs.at(-1)).toMatchObject({ sent: false });
      await page.waitForTimeout(5000);
      expect(await page.evaluate(() => (window as unknown as { __asked: unknown[] }).__asked.length)).toBe(2);
      await page.close();
    }
  }, 160000);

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
      const q = { ...queue, jobs: [{ id: "x:acme:2", company: "Acme", title: "QA", url: "https://x.com/2", full: true, resume: "profile/state/pdf/x/r.pdf", items: [] }] };
      const page = await browser.newPage();
      await page.addInitScript(stub(q));
      await page.goto(fixture.replace("form-workday", "form-talent") + search + "#ds=" + encodeURIComponent("x:acme:2") + "&send=1&auto=1");
      // this test is about the robot box: the page is an application here (a talent-community page is never sent)
      await page.evaluate(() => { document.querySelector("h2")!.textContent = "Apply for QA Engineer"; document.querySelector("input")!.insertAdjacentHTML("beforebegin", '<label for="cv9">Resume</label><input type="file" id="cv9">'); });
      await page.addScriptTag({ content: ext("read.js") });
      await page.addScriptTag({ content: ext("content.js") });
      await page.waitForFunction(() => (window as unknown as { __clicks: number }).__clicks > 0, undefined, { timeout: 40000 });
      await page.close();
    }
  }, 90000);

  // account tests run on Workday's real addresses (https, the page code refuses any other page), served from the fixture
  const html = readFileSync(join(import.meta.dirname, "fixtures", "form-workday.html"), "utf8");
  type R = { msgs: W["__msgs"]; wd: W["__wd"] & { signedInAs?: string }; store: Record<string, string>; typed: boolean };
  const jobs = [
    { id: "workday:acme:JR1", url: "https://acme.wd5.myworkdayjobs.com/External/job/Remote/QA_JR1" },
    { id: "workday:beta:JR2", url: "https://wd1.myworkdaysite.com/recruiting/beta/External/job/QA_JR2" },
    { id: "workday:gamma:JR3", url: "https://wd1.myworkdaysite.com/recruiting/gamma/External/job/QA_JR3" },
    { id: "workday:beta:JR4", url: "https://wd1.myworkdaysite.com/es/recruiting/beta/External/job/QA_JR4" },
  ];
  // keepUrl: the test background leaves the posting's own address (it would otherwise take the page's)
  const acctQueue = { ...queue, jobs: jobs.map((j) => ({ ...queue.jobs[0], ...j, keepUrl: true })) };
  const acct = async (search: string, store: Record<string, unknown>, o: { pw?: string; job?: number; pwAt?: number; wait?: string; at?: string } = {}): Promise<R> => {
    const j = { ...jobs[o.job ?? 0]!, ...(o.at ? { url: o.at } : {}) };
    const page = await browser.newPage();
    await page.route(/myworkday(jobs|site)\.com/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: html }));
    await page.addInitScript(stub(acctQueue, o.pw ?? "Shared!Pass9", store, o.pwAt ?? 0));
    await page.goto(j.url + "?signedin=0" + search + "#ds=" + encodeURIComponent(j.id) + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(o.wait ?? "window.__msgs.some((m) => m.type === 'auto:done')", undefined, { timeout: 90000 });
    const r = await page.evaluate((pw) => ({ msgs: (window as unknown as W).__msgs, wd: (window as unknown as W).__wd, store: (window as unknown as { __store: Record<string, string> }).__store,
      typed: [...document.querySelectorAll("input")].some((x) => x.value === pw) }), o.pw ?? "Shared!Pass9");
    await page.close();
    return r;
  };
  const SENT = "window.__wd.submitted";
  it("with the shared password saved, it opens the Workday account itself (her email, terms ticked) and sends", async () => {
    const r = await acct("", {}, { wait: SENT });
    expect(r.wd.account).toEqual({ email: cfg.profile.person.email, pw: "Shared!Pass9", same: true, terms: true });
    expect(r.wd.pages).toEqual(["posting", "signin", "emailsignin", "create", "resume", "info", "questions", "review", "done"]);
    expect(r.store["acct:acme.myworkdayjobs.com"]).toBeTruthy();
    expect(r.store["acct-try:acme.myworkdayjobs.com"]).toBe("");
  }, 120000);
  it("a wrong shared password is tried once per company, never again by itself (her account must not get locked)", async () => {
    const r1 = await acct("", { "acct:acme.myworkdayjobs.com": "2026-12-25T00:00:00Z" }, { pw: "Wrong!Pass9" });
    expect(r1.msgs.at(-1)!.why).toMatch(/did not let me in/);
    expect(r1.store["acct-fail:acme.myworkdayjobs.com"]).toBeTruthy();
    expect(r1.typed).toBe(false); // not left typed in the form
    const r2 = await acct("", r1.store, { pw: "Wrong!Pass9" });
    expect(r2.msgs.at(-1)!.why).toMatch(/did not work on this company's Workday site before/);
    expect(r2.wd.pages).not.toContain("emailsignin");
  }, 180000);
  it("a password saved again after a failure is tried once more (she may have fixed it)", async () => {
    const store = { "acct:acme.myworkdayjobs.com": "2026-12-25T00:00:00Z", "acct-fail:acme.myworkdayjobs.com": "2026-12-25T01:00:00Z", "acct-try:acme.myworkdayjobs.com": "2026-12-25T01:00:00Z" };
    const r = await acct("", store, { pwAt: Date.parse("2026-12-25T02:00:00Z"), wait: SENT });
    expect(r.wd.signedInAs).toBe("Shared!Pass9");
    expect(r.store["acct-fail:acme.myworkdayjobs.com"]).toBe("");
  }, 120000);
  it("on myworkdaysite.com each company in the path has its own marks", async () => {
    const r1 = await acct("", { "acct:wd1.myworkdaysite.com/beta": "2026-12-25T00:00:00Z" }, { pw: "Wrong!Pass9", job: 1 });
    expect(r1.store["acct-fail:wd1.myworkdaysite.com/beta"]).toBeTruthy();
    // gamma is another company on the same host: beta's failure does not stop it, it opens its own account
    const r2 = await acct("", r1.store, { pw: "Wrong!Pass9", job: 2, wait: SENT });
    expect(r2.wd.account).toMatchObject({ same: true });
    expect(r2.store["acct:wd1.myworkdaysite.com/gamma"]).toBeTruthy();
    expect(r2.store["acct-fail:wd1.myworkdaysite.com/beta"]).toBeTruthy();
  }, 180000);
  // second and third whole-program reviews, 2026-12-25
  it("a sign-in press that got no answer is never pressed again on the next load", async () => {
    const r1 = await acct("&silent=1", { "acct:acme.myworkdayjobs.com": "2026-12-25T00:00:00Z" });
    expect(r1.wd.presses).toBe(1);
    expect(r1.store["acct-try:acme.myworkdayjobs.com"]).toBeTruthy();
    const r2 = await acct("&silent=1", r1.store);
    expect(r2.wd.presses).toBe(0);
    expect(r2.msgs.at(-1)!.why).toMatch(/tried the shared password/);
  }, 180000);
  it("a form that disappears for a loading screen and comes back with an error is no sign-in", async () => {
    const r = await acct("&flicker=1", { "acct:acme.myworkdayjobs.com": "2026-12-25T00:00:00Z" });
    expect(r.msgs.at(-1)!.why).toMatch(/did not let me in/);
    expect(r.store["acct-fail:acme.myworkdayjobs.com"]).toBeTruthy();
    expect(r.wd.submitted).toBe(false);
  }, 90000);
  it("with an account recorded, a page that opens on Create Account goes to Sign In first", async () => {
    const r = await acct("&createfirst=1", { "acct:acme.myworkdayjobs.com": "2026-12-25T00:00:00Z" }, { wait: SENT });
    expect(r.wd.signedInAs).toBe("Shared!Pass9");
    expect(r.wd.account).toBeUndefined(); // no second account
  }, 120000);
  it("a password-rule error beside a static verification hint is a failure, not an opened account", async () => {
    const r = await acct("&rules=1", {});
    expect(r.msgs.at(-1)!.why).toMatch(/password rules/);
    expect(r.store["acct:acme.myworkdayjobs.com"]).toBeFalsy();
    expect(r.store["acct-fail:acme.myworkdayjobs.com"]).toBeTruthy();
  }, 90000);
  // re-read of 2026-12-25
  it("a loading screen that keeps the step bar is no sign-in (the wrong password is not pressed again)", async () => {
    const r1 = await acct("&flicker=1", { "acct:acme.myworkdayjobs.com": "2026-12-25T00:00:00Z" });
    expect(r1.store["acct-fail:acme.myworkdayjobs.com"]).toBeTruthy();
    const r2 = await acct("&flicker=1", r1.store);
    expect(r2.wd.presses).toBe(0);
  }, 180000);
  it("a verification hint that stood on the Create form before the press, and a late error, open no account", async () => {
    const r = await acct("&rules=1&late=1", {});
    expect(r.msgs.at(-1)!.why).toMatch(/password rules/);
    expect(r.store["acct:acme.myworkdayjobs.com"]).toBeFalsy();
  }, 90000);
  it("'not been verified' after a sign-in keeps the try mark: Sign In is not pressed on every load", async () => {
    const r1 = await acct("&unverified=1", { "acct:acme.myworkdayjobs.com": "2026-12-25T00:00:00Z" });
    expect(r1.msgs.at(-1)!.why).toMatch(/not verified yet/);
    expect(r1.store["acct-try:acme.myworkdayjobs.com"]).toBeTruthy();
    const r2 = await acct("&unverified=1", r1.store);
    expect(r2.wd.presses).toBe(0);
  }, 180000);
  it("a sign-in whose first page has the older pageFooterNextButton is recognised", async () => {
    const r = await acct("&oldbtn=1", {}, { wait: SENT });
    expect(r.store["acct:acme.myworkdayjobs.com"]).toBeTruthy();
    expect(r.store["acct-try:acme.myworkdayjobs.com"]).toBe("");
  }, 120000);
  it("a tagged link that lands on another company's Workday opens nothing there", async () => {
    const r = await acct("", {}, { job: 0, at: "https://wd1.myworkdaysite.com/recruiting/delta/External/job/QA_JR1" });
    expect(r.wd.presses).toBe(0);
    expect(r.wd.account).toBeUndefined();
    expect(Object.keys(r.store).filter((k) => k.startsWith("acct"))).toEqual([]);
  }, 90000);
  it("a language part like /es/ still finds the company on myworkdaysite.com", async () => {
    const r = await acct("", {}, { job: 3, wait: SENT });
    expect(r.store["acct:wd1.myworkdaysite.com/beta"]).toBeTruthy();
    expect(r.store["acct:wd1.myworkdaysite.com"]).toBeUndefined();
  }, 120000);
  // second re-read of 2026-12-25
  it("another tab holding the company's lock: nothing is read or pressed here", async () => {
    const r = await acct("", { "acct:acme.myworkdayjobs.com": "2026-12-25T00:00:00Z", "acct-busy:acme.myworkdayjobs.com": new Date().toISOString() });
    expect(r.wd.presses).toBe(0);
    expect(r.msgs.at(-1)!.why).toMatch(/another tab/);
  }, 90000);
  it("her own sign-in lifts the try mark but keeps the shared password's failure", async () => {
    const store = { "acct-fail:acme.myworkdayjobs.com": "2026-12-25T01:00:00Z", "acct-try:acme.myworkdayjobs.com": "2026-12-25T01:00:00Z" };
    const page = await browser.newPage();
    await page.route(/myworkday(jobs|site)\.com/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: html }));
    await page.addInitScript(stub(acctQueue, "Shared!Pass9", store));
    await page.goto(jobs[0]!.url + "#ds=" + encodeURIComponent(jobs[0]!.id) + "&send=1&auto=1"); // signed in already
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as { __store: Record<string, string> }).__store["acct-try:acme.myworkdayjobs.com"] === "", undefined, { timeout: 60000 });
    const st = await page.evaluate(() => (window as unknown as { __store: Record<string, string> }).__store);
    expect(st["acct-fail:acme.myworkdayjobs.com"]).toBe("2026-12-25T01:00:00Z");
    await page.close();
  }, 90000);
  it("on myworkdaysite.com another company's page with the same posting code opens no account", async () => {
    const r = await acct("", {}, { job: 1, at: "https://wd1.myworkdaysite.com/recruiting/gamma/External/job/QA_JR2" });
    expect(r.wd.presses).toBe(0);
    expect(r.wd.account).toBeUndefined();
  }, 90000);
  it("the password is never typed into a box that shows it (not type=password)", async () => {
    const r = await acct("&pwtext=1", {});
    expect(r.typed).toBe(false);
    expect(r.wd.presses).toBe(0);
  }, 90000);
  it("a failed read of its own notes stops the step (never counted as 'never tried')", async () => {
    const page = await browser.newPage();
    await page.route(/myworkday(jobs|site)\.com/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: html }));
    await page.addInitScript(stub(acctQueue, "Shared!Pass9", {}).replace('if (msg.type === "store:get") cb({ ok: true,', 'if (msg.type === "store:get" && String(msg.key).startsWith("acct")) cb({ ok: false }); else if (msg.type === "store:get") cb({ ok: true,'));
    await page.goto(jobs[0]!.url + "?signedin=0#ds=" + encodeURIComponent(jobs[0]!.id) + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as W).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 60000 });
    const r = await page.evaluate(() => ({ msgs: (window as unknown as W).__msgs, wd: (window as unknown as W).__wd }));
    expect(r.wd.presses).toBe(0);
    expect(r.msgs.at(-1)!.why).toMatch(/could not read or write/);
    await page.close();
  }, 90000);
});
