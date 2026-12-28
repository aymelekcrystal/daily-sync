import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright-core";
import { loadConfig } from "../engine/core/config.js";
import { root, TEST_PDF } from "./helpers.js";

const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const run = existsSync(CHROME) ? describe : describe.skip;
const page0 = "file://" + join(import.meta.dirname, "fixtures", "form-basic.html");
const ext = (f: string) => readFileSync(join(import.meta.dirname, "..", "extension", f), "utf8");

// the extension's page script with a fake chrome.runtime: queue, files and inbox are answered here
const stub = (queue: unknown, store: Record<string, unknown> = {}) => `
  window.__inbox = [];
  window.__msgs = [];
  window.__store = ${JSON.stringify(store)};
  window.chrome = { runtime: {
    onMessage: { addListener() {} },
    sendMessage(msg, cb) {
      setTimeout(() => {
        if (msg.type === "queue") cb({ ok: true, data: (() => { const q = ${JSON.stringify(queue)}; const m = /[#&]ds=([^&]+)/.exec(location.hash); let id = m ? decodeURIComponent(m[1]) : ""; try { if (id) sessionStorage.setItem("__bg_id", id); else id = sessionStorage.getItem("__bg_id") || ""; } catch {} for (const j of q.jobs || []) if (j.id === id && !j.keepUrl) j.url = location.href.split("#")[0]; return q; })() });
        else if (msg.type === "file") cb({ ok: true, data: btoa(window.__store.__pdf ?? ${JSON.stringify(TEST_PDF)}) });
        else if (msg.type === "inbox") { window.__inbox.push(msg.body); cb({ ok: true, data: true }); }
        else if (msg.type === "store:get") cb({ ok: true, data: window.__store[msg.key] ?? null });
        else if (msg.type === "store:set") { window.__store[msg.key] = msg.value; cb({ ok: true }); }
        else if (msg.type === "pending:set") { try { sessionStorage.setItem("__bg_pend", JSON.stringify({ ...msg.body, hops: 0 })); } catch {} cb({ ok: true }); }
    else if (msg.type === "pending:clear") { try { sessionStorage.removeItem("__bg_pend"); } catch {} cb({ ok: true }); }
    else if (msg.type === "pending?") { let p = null; try { p = JSON.parse(sessionStorage.getItem("__bg_pend") || "null"); } catch {} if (p && (Date.now() - p.at > 300000 || p.hops >= 2)) p = null; if (p) { try { sessionStorage.setItem("__bg_pend", JSON.stringify({ ...p, hops: p.hops + 1 })); } catch {} } cb({ ok: true, data: p }); }
    else if (msg.type === "claim") { const k = "sent:" + msg.id; const granted = !window.__store[k]; if (granted) window.__store[k] = new Date().toISOString(); cb({ ok: true, data: { granted } }); }
        else if (msg.type === "from?") cb({ ok: true, data: window.__store.__from ?? null });
        else { if (String(msg.type).startsWith("auto:")) window.__msgs.push(msg); cb({ ok: true, data: null }); }
      }, 5);
    } } };`;

// the tests share one browser but each has its own page and fake extension state: run side by side (CI minutes)
run("chrome extension (page side)", { concurrent: true }, () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] }); }, 30000);
  afterAll(async () => { await browser?.close(); });

  it("fills the prepared job from the Düzelt link, attaches the resume, marks what is empty, learns on submit", async () => {
    const queue = {
      resumeStem: "Crystal_Aymelek",
      jobs: [{ id: "greenhouse:acme:1", company: "Acme", title: "QA", url: "https://example.com/x", resume: "profile/state/pdf/x/Crystal_Aymelek_Resume.pdf",
        items: [{ n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "Will you now or in the future require sponsorship?", answer: "No" }, { n: 3, label: "Are you legally authorized to work in the United States?", answer: "Yes" }] }],
      bank: { "last name": "Aymelek", email: "a@b.c", "middle name": "Ece", "linkedin profile": "https://linkedin.com/in/x" },
    };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0 + "#ds=" + encodeURIComponent("greenhouse:acme:1"));
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (document.getElementById("first_name") as HTMLInputElement).value === "Crystal", undefined, { timeout: 10000 });
    await page.waitForTimeout(1500);
    expect(await page.inputValue("#last_name")).toBe("Aymelek");
    expect(await page.inputValue("#email")).toBe("a@b.c");
    expect(await page.locator("#spons").inputValue()).toBe("No");
    expect(await page.isChecked('input[name="auth"][value="1"]')).toBe(true);
    expect(await page.evaluate(() => (document.getElementById("resume") as HTMLInputElement).files?.[0]?.name)).toBe("Crystal_Aymelek_Resume.pdf");
    expect(await page.inputValue("#honey-pot")).toBe(""); // bot trap untouched
    expect(await page.evaluate(() => document.querySelectorAll("[data-ds-mark]").length)).toBeGreaterThan(0); // "why" stays yellow
    // a box that appears later (next step, upload box opened) is filled too
    await page.evaluate(() => { const d = document.createElement("div"); d.innerHTML = '<label for="li2">Middle Name</label><input id="li2" type="text">'; document.querySelector("form")!.appendChild(d); });
    await page.waitForFunction(() => (document.getElementById("li2") as HTMLInputElement).value === "Ece", undefined, { timeout: 8000 });
    // she types the missing answer and presses Submit: the answer is learned (not sent: no confirmation page)
    await page.click("#why");
    const WHY = "I like the product. ".repeat(9).trim(); // a written answer of some length: kept as an example of her voice
    await page.keyboard.type(WHY); // real key presses: only those count as hers
    await page.fill("#phone", "9195551234");
    await page.click("text=Submit application");
    await page.waitForFunction(() => (window as unknown as { __inbox: unknown[] }).__inbox.length > 0, undefined, { timeout: 20000 });
    const inbox = await page.evaluate(() => (window as unknown as { __inbox: { sent: boolean; job: string; answers: { label: string; value: string }[] }[] }).__inbox[0]!);
    expect(inbox.job).toBe("greenhouse:acme:1");
    expect(inbox.sent).toBe(false);
    expect(inbox.answers.map((a) => a.value)).toContain(WHY);
    expect(inbox.answers.map((a) => a.value)).not.toContain("9195551234"); // her phone number never leaves her browser
    expect(inbox.answers.map((a) => a.value)).not.toContain("Crystal"); // ours, unchanged
    // every box as it stood at Submit is kept in this browser's own store
    const rec = await page.evaluate(() => (window as unknown as { __store: Record<string, { boxes: { l: string; v: string }[] }> }).__store["fill:greenhouse:acme:1"]);
    expect(rec!.boxes.map((x) => x.v)).toEqual(expect.arrayContaining(["Crystal", "9195551234", WHY]));
    await page.close();
  }, 40000);

  it("answers boxes the cloud never saw with the engine's own rules (sponsorship, work authorization)", async () => {
    const cfg = loadConfig(root);
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, ctx: { profile: { person: cfg.profile.person }, answers: cfg.answers },
      jobs: [{ id: "bamboohr:acme:3", company: "Acme", title: "QA", url: "https://example.com/z", salary: "", items: [] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0 + "#ds=" + encodeURIComponent("bamboohr:acme:3"));
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (document.getElementById("first_name") as HTMLInputElement).value === "Crystal", undefined, { timeout: 10000 });
    await page.waitForTimeout(1000);
    expect(await page.locator("#spons").inputValue()).toBe("No");
    expect(await page.isChecked('input[name="auth"][value="1"]')).toBe(true);
    expect(await page.inputValue("#email")).toBe(cfg.profile.person.email);
    await page.close();
  }, 30000);

  it("Gönder (send=1): fills, presses Submit once, reports sent after the confirmation page", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "ashby:acme:2", company: "Acme", title: "QA", url: "https://example.com/y", resume: "profile/state/pdf/x/r.pdf",
      items: [{ n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "Are you at least 18 years old?", answer: "Yes" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0.replace("form-basic", "form-autosend") + "#ds=" + encodeURIComponent("ashby:acme:2") + "&send=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as { __inbox: unknown[] }).__inbox.length > 0, undefined, { timeout: 25000 });
    const inbox = await page.evaluate(() => (window as unknown as { __inbox: { sent: boolean; job: string }[] }).__inbox[0]!);
    expect(inbox).toMatchObject({ job: "ashby:acme:2", sent: true });
    expect(await page.evaluate(() => (window as unknown as { __clicks: number }).__clicks)).toBe(1);
    await page.close();
  }, 40000);

  it("Gönder never presses Submit again for a job already sent from another tab", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "ashby:acme:2", company: "Acme", title: "QA", url: "https://example.com/y", resume: "profile/state/pdf/x/r.pdf",
      items: [{ n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "Are you at least 18 years old?", answer: "Yes" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue, { "u:sent:ashby:acme:2": "2026-12-09T20:00:00Z", "sent:ashby:acme:2": "2026-12-09T20:00:00Z" }));
    await page.goto(page0.replace("form-basic", "form-autosend") + "#ds=" + encodeURIComponent("ashby:acme:2") + "&send=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForTimeout(6000);
    expect(await page.evaluate(() => (window as unknown as { __clicks?: number }).__clicks ?? 0)).toBe(0);
    await page.close();
  }, 30000);

  it("automatic sending (auto=1): reports the click and the confirmed send to the extension, send does not start a run", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "ashby:acme:2", company: "Acme", title: "QA", url: "https://example.com/y", resume: "profile/state/pdf/x/r.pdf",
      items: [{ n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "Are you at least 18 years old?", answer: "Yes" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0.replace("form-basic", "form-autosend") + "#ds=" + encodeURIComponent("ashby:acme:2") + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as { __msgs: { type: string }[] }).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 25000 });
    const w = await page.evaluate(() => ({ msgs: (window as unknown as { __msgs: { type: string; sent?: boolean }[] }).__msgs, inbox: (window as unknown as { __inbox: { sent: boolean; auto?: boolean }[] }).__inbox }));
    expect(w.msgs.map((m) => m.type)).toEqual(["auto:clicked", "auto:done"]);
    expect(w.msgs[1]).toMatchObject({ sent: true });
    expect(w.inbox[0]).toMatchObject({ sent: true, auto: true });
    await page.close();
  }, 40000);

  it("automatic sending never presses Submit with a required box empty: it reports why and stops", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "ashby:acme:2", company: "Acme", title: "QA", url: "https://example.com/y", resume: "profile/state/pdf/x/r.pdf", items: [{ n: 1, label: "First Name", answer: "Crystal" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0.replace("form-basic", "form-autosend") + "#ds=" + encodeURIComponent("ashby:acme:2") + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as { __msgs: { type: string }[] }).__msgs.length > 0, undefined, { timeout: 25000 });
    const w = await page.evaluate(() => ({ msgs: (window as unknown as { __msgs: { type: string; sent?: boolean; why?: string }[] }).__msgs, clicks: (window as unknown as { __clicks?: number }).__clicks ?? 0 }));
    expect(w.msgs[0]).toMatchObject({ type: "auto:done", sent: false });
    expect(w.msgs[0]!.why).toMatch(/required/);
    expect(w.clicks).toBe(0);
    await page.close();
  }, 40000);
  it("automatic sending fills again when a late-loading page wipes the boxes, then sends (2026-12-23)", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "ashby:acme:2", company: "Acme", title: "QA", url: "https://example.com/y", resume: "profile/state/pdf/x/r.pdf", items: [{ n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "Email", answer: "c@example.com" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0.replace("form-basic", "form-late") + "#ds=" + encodeURIComponent("ashby:acme:2") + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as { __msgs: { type: string }[] }).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 30000 });
    const w = await page.evaluate(() => ({ msgs: (window as unknown as { __msgs: { type: string; sent?: boolean }[] }).__msgs, wiped: (window as unknown as { __wiped?: boolean }).__wiped, sentWith: (window as unknown as { __sentWith?: string }).__sentWith, clicks: (window as unknown as { __clicks?: number }).__clicks }));
    expect(w.wiped).toBe(true);
    expect(w.msgs.at(-1)).toMatchObject({ type: "auto:done", sent: true });
    expect(w.sentWith).toBe("Crystal");
    expect(w.clicks).toBe(1);
    await page.close();
  }, 45000);

  it("presses Zoho's \"I'm interested\" once to open the form, then fills it (2026-12-24)", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "zoho_recruit:9", company: "Acme", title: "QA", url: "https://example.com/q", items: [{ n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "Email", answer: "c@example.com" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0.replace("form-basic", "form-zoho") + "#ds=" + encodeURIComponent("zoho_recruit:9"));
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (document.getElementById("em") as HTMLInputElement).value !== "", undefined, { timeout: 20000 });
    const w = await page.evaluate(() => ({ opens: (window as unknown as { __opens?: number }).__opens, fn: (document.getElementById("fn") as HTMLInputElement).value }));
    expect(w).toEqual({ opens: 1, fn: "Crystal" });
    await page.close();
  }, 30000);

  it("try-all round on a page the helper leaves to her: fills, says what is left, never presses Submit (2026-12-24)", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "zoho_recruit:9", company: "Acme", title: "QA", url: "https://example.com/q", manual: "the form asks for the code in a picture", items: [{ n: 1, label: "First Name", answer: "Crystal" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0.replace("form-basic", "form-zoho") + "#ds=" + encodeURIComponent("zoho_recruit:9") + "&auto=1&probe=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as { __msgs: { type: string }[] }).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 25000 });
    const w = await page.evaluate(() => ({ done: (window as unknown as { __msgs: { type: string; sent?: boolean; why?: string }[] }).__msgs.find((m) => m.type === "auto:done"), clicked: (window as unknown as { __msgs: { type: string }[] }).__msgs.some((m) => m.type === "auto:clicked"), fn: (document.getElementById("fn") as HTMLInputElement).value }));
    expect(w.done).toMatchObject({ sent: false, why: "the form asks for the code in a picture | 1 required box(es) empty: Email" });
    expect(w.clicked).toBe(false);
    expect(w.fn).toBe("Crystal");
    await page.close();
  }, 35000);

  it("a page that wipes the boxes and removes the panel after the fill is filled again (greenhouse, 2026-12-24)", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "zoho_recruit:9", company: "Acme", title: "QA", url: "https://example.com/q", items: [{ n: 1, label: "First Name", answer: "Crystal" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0.replace("form-basic", "form-zoho") + "#ds=" + encodeURIComponent("zoho_recruit:9"));
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (document.getElementById("fn") as HTMLInputElement).value === "Crystal" && [...document.documentElement.children].some((e) => e.shadowRoot), undefined, { timeout: 20000 });
    // the page "finishes loading": boxes empty again, panel gone
    await page.evaluate(() => { (document.getElementById("fn") as HTMLInputElement).value = ""; [...document.documentElement.children].filter((e) => e.shadowRoot).forEach((e) => e.remove()); });
    await page.waitForFunction(() => (document.getElementById("fn") as HTMLInputElement).value === "Crystal" && [...document.documentElement.children].some((e) => e.shadowRoot), undefined, { timeout: 20000 });
    const left = await page.evaluate(() => JSON.parse(document.documentElement.getAttribute("data-ds-left") || "[]") as { l: string; known: boolean }[]);
    expect(left.some((x) => x.l === "Email" && x.known === false)).toBe(true);
    await page.close();
  }, 50000);

  it("a list that opens on a click and shows its value as text is filled and read (Paylocity, 2026-12-24)", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "paylocity:9", company: "Acme", title: "QA", url: "https://example.com/p", items: [{ n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "May we text you?", answer: "No" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0.replace("form-basic", "form-rwlist") + "#ds=" + encodeURIComponent("paylocity:9"));
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => document.documentElement.hasAttribute("data-ds-left"), undefined, { timeout: 20000 });
    const w = await page.evaluate(() => ({ shown: document.querySelector("#sms .rw-input")!.textContent, left: (JSON.parse(document.documentElement.getAttribute("data-ds-left")!) as { l: string }[]).map((x) => x.l) }));
    expect(w).toEqual({ shown: "No", left: ["Email"] });
    await page.close();
  }, 30000);

  it("second step of a form is filled into its own boxes; look-alike options are never guessed (audit 2026-12-24)", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "careerplug:9", company: "Acme", title: "QA", url: "https://example.com/c", items: [
      { n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "Email", answer: "c@example.com" }, { n: 3, label: "City", answer: "Raleigh" },
      { n: 4, label: "Country", answer: "United States" }, { n: 5, label: "Are you authorized to work?", answer: "Yes" }, { n: 6, label: "Start date", answer: "Within 2 weeks" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0.replace("form-basic", "form-steps") + "#ds=" + encodeURIComponent("careerplug:9"));
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (document.getElementById("em") as HTMLInputElement).value !== "", undefined, { timeout: 20000 });
    await page.click("#next");
    await page.waitForFunction(() => (document.getElementById("ct") as HTMLInputElement | null)?.value === "Raleigh", undefined, { timeout: 20000 });
    await page.waitForTimeout(1500);
    const w = await page.evaluate(() => ({
      country: (document.getElementById("co") as HTMLSelectElement).selectedOptions[0]!.text,
      auth: (document.getElementById("au") as HTMLSelectElement).selectedIndex,
      start: (document.getElementById("st") as HTMLInputElement).value,
      left: (JSON.parse(document.documentElement.getAttribute("data-ds-left")!) as { l: string }[]).map((x) => x.l).sort(),
    }));
    // the country that is the United States; the two "Yes..." options are not guessed; "Within 2 weeks" becomes the day two weeks from now
    expect(w).toEqual({ country: "United States of America", auth: 0, start: expect.stringMatching(/^\d\d\/\d\d\/20\d\d$/) as string, left: ["Are you authorized to work?"] });
    await page.close();
  }, 60000);

  it("edge cases of the third audit: comma in an option, number boxes, a filled suggestion box, nested groups", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "x:9", company: "Acme", title: "QA", url: "https://example.com/e", items: [
      { n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "Work authorization", answer: "Yes, I am authorized to work in the US, no sponsorship needed" },
      { n: 3, label: "Phone", answer: "(919) 555-0100" }, { n: 4, label: "Years of experience", answer: "8+ years" }, { n: 5, label: "City", answer: "Durham" },
      { n: 6, label: "Veteran status", answer: "I am not a protected veteran" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0.replace("form-basic", "form-edge") + "#ds=" + encodeURIComponent("x:9"));
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => document.documentElement.hasAttribute("data-ds-left"), undefined, { timeout: 30000 });
    const w = await page.evaluate(() => ({
      yes: (document.getElementById("wa1") as HTMLInputElement).checked, no: (document.getElementById("wa2") as HTMLInputElement).checked,
      phone: (document.getElementById("ph") as HTMLInputElement).value, years: (document.getElementById("yr") as HTMLInputElement).value,
      city: (document.getElementById("ct") as HTMLInputElement).value,
      vet: [document.getElementById("v1")!.getAttribute("aria-checked"), document.getElementById("v2")!.getAttribute("aria-checked")],
      left: (JSON.parse(document.documentElement.getAttribute("data-ds-left")!) as { l: string }[]).map((x) => x.l),
    }));
    // "8+ years" is not a plain number: the box stays empty and is reported, never "8" from a longer answer
    expect(w).toEqual({ yes: true, no: false, phone: "9195550100", years: "", city: "Raleigh", vet: ["false", "true"], left: ["Years of experience"] });
    await page.close();
  }, 60000);

  it("a look-alike option is never taken, and a list's own first option is not her answer", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "x:8", company: "Acme", title: "QA", url: "https://example.com/p", auto: true, full: true, items: [
      { n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "Gender", answer: "Male" }, { n: 3, label: "Country", answer: "US" },
      { n: 4, label: "Notice period", answer: "2 weeks" }, { n: 5, label: "Years of QA experience", answer: "7" }, { n: 6, label: "Degree", answer: "Bachelor" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.addInitScript(() => { addEventListener("click", (e) => { if ((e.target as HTMLElement).matches?.("button[type=submit]")) { e.preventDefault(); (window as unknown as { __clicks: number }).__clicks = ((window as unknown as { __clicks?: number }).__clicks || 0) + 1; } }, true); });
    await page.goto(page0.replace("form-basic", "form-pick") + "#ds=" + encodeURIComponent("x:8") + "&send=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => document.documentElement.hasAttribute("data-ds-left"), undefined, { timeout: 30000 });
    await page.waitForTimeout(3000);
    const w = await page.evaluate(() => ({
      v: ["g", "c", "n", "y", "d"].map((id) => { const e = document.getElementById(id) as HTMLSelectElement; return e.options[e.selectedIndex]!.text; }),
      left: (JSON.parse(document.documentElement.getAttribute("data-ds-left")!) as { l: string }[]).map((x) => x.l).sort(),
      clicks: (window as unknown as { __clicks?: number }).__clicks || 0,
    }));
    expect(w).toEqual({ v: ["Select...", "Select...", "Select...", "0-1", "Bachelor's degree"], left: ["Country", "Gender", "Notice period", "Years of QA experience"], clicks: 0 });
    await page.close();
  }, 60000);

  it("a box that holds something else than her answer: no Submit, and automatic sending stops itself", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "x:7", company: "Acme", title: "QA", url: "https://example.com/p", auto: true, full: true, items: [
      { n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "Gender", answer: "Female" }, { n: 3, label: "Country", answer: "Canada" },
      { n: 4, label: "Notice period", answer: "Immediately" }, { n: 5, label: "Years of QA experience", answer: "2-4" }, { n: 6, label: "Degree", answer: "Bachelor" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.addInitScript(() => {
      try { sessionStorage.setItem("ds-auto", "1"); } catch { /* no storage */ }
      addEventListener("click", (e) => { if ((e.target as HTMLElement).matches?.("button[type=submit]")) { e.preventDefault(); (window as unknown as { __clicks: number }).__clicks = ((window as unknown as { __clicks?: number }).__clicks || 0) + 1; } }, true);
      // the page puts another choice into a list a moment after it was filled
      addEventListener("change", (e) => { const t = e.target as HTMLSelectElement; if (t.id === "g" && t.value === "Female") setTimeout(() => { t.value = "Non-binary"; }, 300); }, true);
    });
    await page.goto(page0.replace("form-basic", "form-pick") + "#ds=" + encodeURIComponent("x:7") + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => !!(window as unknown as { __store: Record<string, unknown> }).__store.halt, undefined, { timeout: 40000 });
    const w = await page.evaluate(() => ({ halt: (window as unknown as { __store: Record<string, { why: string }> }).__store.halt!.why, clicks: (window as unknown as { __clicks?: number }).__clicks || 0 }));
    expect(w.clicks).toBe(0);
    expect(w.halt).toContain("Gender");
    await page.close();
  }, 60000);

  it("review 2026-12-25: a choice the page set by itself, with no answer of hers, is not sent", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "x:6", company: "Acme", title: "QA", url: "https://example.com/p", auto: true, full: true, items: [
      { n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "Gender", answer: "Female" }, { n: 3, label: "Country", answer: "Canada" },
      { n: 4, label: "Notice period", answer: "Immediately" }, { n: 6, label: "Degree", answer: "Bachelor" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.addInitScript(() => { try { sessionStorage.setItem("ds-auto", "1"); } catch { /* none */ } addEventListener("click", (e) => { if ((e.target as HTMLElement).matches?.("button[type=submit]")) { e.preventDefault(); (window as unknown as { __clicks: number }).__clicks = ((window as unknown as { __clicks?: number }).__clicks || 0) + 1; } }, true); });
    await page.goto(page0.replace("form-basic", "form-pick") + "#ds=" + encodeURIComponent("x:6") + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as { __msgs: { type: string }[] }).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 40000 });
    const w = await page.evaluate(() => ({ done: (window as unknown as { __msgs: { type: string; sent?: boolean; why?: string }[] }).__msgs.find((m) => m.type === "auto:done"), clicks: (window as unknown as { __clicks?: number }).__clicks || 0, halt: (window as unknown as { __store: Record<string, unknown> }).__store.halt }));
    expect(w.clicks).toBe(0);
    expect(w.done).toMatchObject({ sent: false, why: expect.stringContaining("Years of QA experience") });
    expect(w.halt).toBeUndefined();
    await page.close();
  }, 60000);

  it("automatic sending finds JazzHR's link-styled Submit and never presses a cookie banner button (2026-12-13)", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "jazzhr:acme:3", company: "Acme", title: "QA", url: "https://example.com/z", resume: "r.pdf",
      items: [{ n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "Resume", type: "file", required: true, answer: "tailored resume (PDF below)" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0.replace("form-basic", "form-jazzhr") + "#ds=" + encodeURIComponent("jazzhr:acme:3") + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as { __msgs: { type: string }[] }).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 25000 });
    const w = await page.evaluate(() => ({ msgs: (window as unknown as { __msgs: { type: string; sent?: boolean; why?: string }[] }).__msgs, clicks: (window as unknown as { __clicks?: number }).__clicks ?? 0, consent: (window as unknown as { __consent?: number }).__consent ?? 0 }));
    expect(w.consent).toBe(0);
    expect(w.clicks).toBe(1);
    expect(w.msgs.at(-1)).toMatchObject({ type: "auto:done", sent: true });
    await page.close();
  }, 40000);

  it("the resume goes into Ashby's required Resume box, not the optional autofill box (2026-12-13)", async () => {
    const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "ashby:acme:4", company: "Acme", title: "QA", url: "https://example.com/w", resume: "r.pdf",
      items: [{ n: 1, label: "Full Name", answer: "Crystal Aymelek" }, { n: 2, label: "Resume", type: "file", required: true, answer: "tailored resume (PDF below)" }] }] };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0.replace("form-basic", "form-ashby-autofill") + "#ds=" + encodeURIComponent("ashby:acme:4") + "&send=1&auto=1");
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => (window as unknown as { __msgs: { type: string }[] }).__msgs.some((m) => m.type === "auto:done"), undefined, { timeout: 25000 });
    const w = await page.evaluate(() => ({ autofill: (window as unknown as { __autofill?: number }).__autofill ?? 0, msgs: (window as unknown as { __msgs: { type: string; sent?: boolean; why?: string }[] }).__msgs }));
    expect(w.autofill).toBe(0);
    expect(w.msgs.at(-1)).toMatchObject({ type: "auto:done", sent: true });
    await page.close();
  }, 40000);

  it("faults of the first live trial (2026-12-26): phone country, resume boxes, unnamed questions, preset lists", async () => {
    const queue = {
      resumeStem: "Ada_Test",
      ctx: { profile: { person: { state: "North Carolina", city: "Raleigh", country: "United States" } }, answers: { learned: {}, startDate: { text: "Within 2 weeks", daysFromToday: 14 }, facts: { heardFrom: "Company website" } } },
      jobs: [{ id: "x:live", company: "Acme", title: "QA", url: "https://example.com/x", resume: "profile/state/pdf/x/Ada_Test_Resume.pdf",
        items: [{ n: 1, label: "First Name", answer: "Ada" }, { n: 2, label: "Phone", answer: "9195550123" }, { n: 3, label: "Gender identity", answer: "Female" },
          { n: 4, label: "Are you authorized to work in the United States?", answer: "Yes" }, { n: 5, label: "Will you require visa sponsorship?", answer: "No" },
          { n: 6, label: "Expected salary", answer: "105000" }, { n: 7, label: "How did you hear about us?", answer: "Company website" },
          { n: 8, label: "Tell us why you are interested in this role.", answer: "A drafted text." }, { n: 9, label: "Street Address", answer: "Test Street 1" }, { n: 10, label: "Street Address (1)", answer: "Test Street 1" },
          { n: 11, label: "City", answer: "Raleigh" }, { n: 12, label: "Preferred shift", answer: "Day" }, { n: 13, label: "Available to Start", answer: "Within 2 weeks" }] }],
      bank: {},
    };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue));
    await page.goto(page0.replace("form-basic", "form-live1226") + "?takes#ds=" + encodeURIComponent("x:live"));
    await page.addScriptTag({ content: ext("read.js") });
    await page.addScriptTag({ content: ext("content.js") });
    await page.waitForFunction(() => document.documentElement.hasAttribute("data-ds-left") && !!(document.getElementById("fn") as HTMLInputElement).value, undefined, { timeout: 30000 });
    await page.waitForTimeout(9000);
    const w = await page.evaluate(() => {
      const v = (id: string) => (document.getElementById(id) as HTMLInputElement).value;
      const t = (id: string) => document.getElementById(id)!.textContent!.trim();
      const attr = (n: string) => JSON.parse(document.documentElement.getAttribute(n) || "[]");
      return { tel: v("tel"), flag: document.getElementById("flag")!.getAttribute("aria-label"), uploads: (window as unknown as { __uploads: number }).__uploads, why: v("why"), ci: [v("ci1"), v("ci2")], near: t("near"), kb: t("kb"), av: v("av"), check: attr("data-ds-check"), cl: (document.getElementById("cl") as HTMLInputElement).files!.length,
        gen: t("gen"), auth: document.getElementById("auth-y")!.getAttribute("aria-checked"), sp: (document.querySelector('input[name="sp"]:checked') as HTMLInputElement | null)?.value,
        st1: v("st1"), pay: v("pay"), cur: v("cur"), per: v("per"), heard: t("heard"),
        left: attr("data-ds-left").map((x: { l: string }) => x.l), wrong: attr("data-ds-wrong"), sent: !!(window as unknown as { __submitted?: boolean }).__submitted };
    });
    expect(w).toEqual({ tel: "+19195550123", flag: "Select country calling code: United States", uploads: 1, cl: 0, gen: "Female", why: "", ci: ["Raleigh", "Raleigh"], near: "Raleigh, NC", kb: "Day", av: expect.stringMatching(/^\d\d\/\d\d\/20\d\d$/) as string, check: ["own words: Tell us why you are interested in this role."], auth: "true", sp: "0",
      st1: "North Carolina", pay: "105000", cur: "US Dollar", per: "Yearly", heard: "Acme Career Site",
      left: ["Commuting distance", "Do you have references?"], wrong: [], sent: false });
    await page.close();
  }, 60000);

  // ClearCompany (2026-12-26): the posting is on apply.clearcompany.com, its Apply opens <company>.clearcompany.com in a
  // new tab without the tag, and the form there showed no resume
  const CC = "05cb3a93-0ccd-c774-20e0-d6c7e860b88f";
  const clear = async (from?: string, store: Record<string, unknown> = {}) => {
    const queue = {
      resumeStem: "Ada_Test",
      ctx: { profile: { person: { firstName: "Ada", legalFirstName: "Grace", lastName: "Test", state: "NC", city: "Raleigh", country: "United States" } }, answers: { learned: {}, facts: {} } },
      jobs: [{ id: "indeed:1", keepUrl: true, company: "Acme", title: "QA", url: `https://apply.clearcompany.com/acme?jobId=${CC}&source=JB`, resume: "profile/state/pdf/x/Ada_Test_Resume.pdf",
        items: [] }],
      bank: {},
    };
    const page = await browser.newPage();
    await page.addInitScript(stub(queue, { ...store, ...(from ? { __from: from } : {}) }));
    await page.addInitScript({ content: `addEventListener("DOMContentLoaded", () => { ${ext("read.js")}\n${ext("content.js")} });` });
    const form = `<!doctype html><h1>QA</h1><form><h4>Resume</h4><input type="file" id="cv" name="files[]"><label for="fn">Legal First Name *</label><input id="fn" required>
      <label for="st">State or Province *</label><select id="st" required></select><label for="co">Country *</label><select id="co" required><option></option><option>UNITED STATES</option><option>CANADA</option></select><button type="button">Continue</button></form>
      <script>const load = () => { st.innerHTML = "<option></option><option>Alabama</option><option>North Carolina</option>"; }; load(); co.addEventListener("change", () => setTimeout(load, 50));</script>`;
    await page.route("https://*/**", (r) => {
      const u = new URL(r.request().url());
      if (u.hostname === "apply.clearcompany.com") return r.fulfill({ contentType: "text/html", body: `<!doctype html><h1>QA</h1><a target="_blank" href="https://acme.clearcompany.com/careers/jobs/${CC}/apply?source=JB">APPLY</a>` });
      return r.fulfill({ contentType: "text/html", body: form });
    });
    const see = () => page.evaluate(() => ({ fn: (document.getElementById("fn") as HTMLInputElement).value, st: (document.getElementById("st") as HTMLSelectElement).value, cv: (document.getElementById("cv") as HTMLInputElement).files!.length,
      panel: [...document.querySelectorAll("*")].map((e) => e.shadowRoot?.textContent ?? "").join(" ") }));
    return { page, see };
  };

  it("Apply that opens another address in a new tab: the form opens in this tab with its posting, resume and answers", async () => {
    const { page, see } = await clear();
    await page.goto(`https://apply.clearcompany.com/acme?jobId=${CC}&source=JB#ds=${encodeURIComponent("indeed:1")}`);
    await page.waitForURL(/acme\.clearcompany\.com/, { timeout: 20000 });
    await page.waitForFunction(() => document.documentElement.hasAttribute("data-ds-left"), undefined, { timeout: 30000 });
    expect(await see()).toMatchObject({ fn: "Grace", st: "North Carolina", cv: 1, panel: expect.stringContaining("Press Continue") as string });
    await page.close();
  }, 60000);

  it("the form opened by hand, without the tag: the posting's own code in the address finds the resume; another posting's does not", async () => {
    const { page, see } = await clear();
    await page.goto(`https://acme.clearcompany.com/careers/jobs/${CC}/apply/5d1e1453-6f4f-5901-6b32-47a53715bfea?source=JB`);
    await page.waitForFunction(() => document.documentElement.hasAttribute("data-ds-left"), undefined, { timeout: 30000 });
    expect(await see()).toMatchObject({ fn: "Grace", cv: 1 });
    await page.close();
    const other = await clear();
    await other.page.goto("https://acme.clearcompany.com/careers/jobs/11111111-0ccd-c774-20e0-d6c7e860b88f/apply");
    await other.page.waitForTimeout(5000);
    expect(await other.see()).toMatchObject({ fn: "", cv: 0 });
    await other.page.close();
  }, 60000);

  it("a form reached from a posting whose code is not in the address: asks first, then fills on her press", async () => {
    const { page, see } = await clear("indeed:1");
    await page.goto("https://acme.clearcompany.com/form/9");
    await page.waitForTimeout(5000);
    expect(await see()).toMatchObject({ fn: "", cv: 0, panel: expect.stringContaining("its resume is ready") as string });
    await page.evaluate(() => (window as unknown as { __dsFillNow: () => void }).__dsFillNow());
    await page.waitForFunction(() => document.documentElement.hasAttribute("data-ds-left"), undefined, { timeout: 30000 });
    expect(await see()).toMatchObject({ fn: "Grace", cv: 1 });
    await page.close();
  }, 60000);

  // Crystal, 2026-12-26: a resume must never go out empty or broken
  it("never sends with a resume that is empty, cut off, blank or someone else's, nor with none at all", async () => {
    const blank = "%PDF-1.3\nstream\n0 0 m\nendstream\n%%EOF";
    const bad: [string, Record<string, unknown>, string][] = [
      ["", {}, "not a PDF"], [TEST_PDF.slice(0, 1500), {}, "cut off"], [blank, {}, "no text"], [TEST_PDF.replace(/Aymelek/g, "Other"), {}, "name is not in it"], [TEST_PDF, { resume: undefined }, "no checked resume"],
    ];
    await Promise.all(bad.map(async ([pdf, over, why]) => {
      const queue = { resumeStem: "Crystal_Aymelek", bank: {}, jobs: [{ id: "ashby:acme:2", company: "Acme", title: "QA", url: "https://example.com/y", resume: "profile/state/pdf/x/r.pdf",
        items: [{ n: 1, label: "First Name", answer: "Crystal" }, { n: 2, label: "Are you at least 18 years old?", answer: "Yes" }], ...over }] };
      const page = await browser.newPage();
      await page.addInitScript(stub(queue, { __pdf: pdf }));
      await page.goto(page0.replace("form-basic", "form-autosend") + "#ds=" + encodeURIComponent("ashby:acme:2") + "&send=1&auto=1");
      await page.addScriptTag({ content: ext("read.js") });
      await page.addScriptTag({ content: ext("content.js") });
      await page.waitForFunction(() => (window as unknown as { __msgs: { type: string }[] }).__msgs.length > 0, undefined, { timeout: 40000 });
      const w = await page.evaluate(() => ({ msg: (window as unknown as { __msgs: { sent?: boolean; why?: string }[] }).__msgs[0]!, clicks: (window as unknown as { __clicks?: number }).__clicks ?? 0, files: (document.getElementById("cv") as HTMLInputElement).files!.length, panel: [...document.querySelectorAll("*")].map((e) => e.shadowRoot?.textContent ?? "").join(" ") }));
      expect(w, why).toMatchObject({ msg: { sent: false }, clicks: 0, files: 0 });
      expect(w.msg.why + w.panel).toMatch(new RegExp(why + "|could not be attached|not attached"));
      await page.close();
    }));
  }, 60000);

  it("every waiting resume in the records passes the same check the browser makes", async () => {
    const dir = join(root, "profile/state");
    const jobs = (JSON.parse(readFileSync(join(dir, "queue.json"), "utf8")) as { jobs: { resume?: string }[] }).jobs.filter((j) => j.resume);
    const src = ext("content.js");
    const fn = src.slice(src.indexOf("async function pdfFault"), src.indexOf("async function attach("));
    const page = await browser.newPage();
    const pdfs = [...new Set(jobs.map((j) => j.resume!))].map((p) => [p, existsSync(join(root, p)) ? readFileSync(join(root, p)).toString("base64") : ""]);
    const faults = await page.evaluate(async ([code, list]) => {
      const state = { data: { resumeStem: "Crystal_Aymelek" } };
      const check = new Function("state", code + "; return pdfFault;")(state) as (b: Uint8Array) => Promise<string>;
      const out: string[] = [];
      for (const [p, b] of list as string[][]) { const f = await check(Uint8Array.from(atob(b!), (c) => c.charCodeAt(0))); if (f) out.push(p + ": " + f); }
      return out;
    }, [fn, pdfs] as [string, string[][]]);
    expect(faults).toEqual([]);
    await page.close();
  }, 60000);

  it("a form kept by the site: its old resume gets no second one beside it, a name it read from the resume makes way for the legal name, a later page keeps its state", async () => {
    const { page, see } = await clear();
    await page.goto(`https://acme.clearcompany.com/careers/jobs/${CC}/apply`);
    await page.evaluate(() => {
      document.querySelector("h4")!.insertAdjacentHTML("afterend", '<p id="old">Ada_Test_Resume.pdf</p>');
      (document.getElementById("fn") as HTMLInputElement).value = "Ada";
    });
    await page.waitForFunction(() => document.documentElement.hasAttribute("data-ds-left"), undefined, { timeout: 30000 });
    expect(await see()).toMatchObject({ fn: "Grace", cv: 0, panel: expect.stringContaining("An older resume is on this form") as string });
    await page.evaluate(() => {
      document.getElementById("old")!.remove();
      (window as unknown as { __dsFillNow: () => void }).__dsFillNow();
    });
    await page.waitForFunction(() => (document.getElementById("cv") as HTMLInputElement).files!.length === 1, undefined, { timeout: 30000 });
    await page.waitForTimeout(3000);
    await page.evaluate(() => {
      document.querySelector("form")!.innerHTML = '<label for="s2">State *</label><select id="s2" required></select><label for="c2">Country of residence *</label><select id="c2" required><option></option><option>UNITED STATES</option></select>';
      const s2 = document.getElementById("s2")!, c2 = document.getElementById("c2")!;
      const load = () => { s2.innerHTML = "<option></option><option>Alabama</option><option>North Carolina</option>"; };
      load(); c2.addEventListener("change", () => setTimeout(load, 50));
    });
    await page.waitForFunction(() => (document.getElementById("c2") as HTMLSelectElement).value !== "", undefined, { timeout: 15000 });
    await page.waitForTimeout(3000);
    expect(await page.inputValue("#s2")).toBe("North Carolina");
    await page.close();
  }, 90000);

  it("a site that reads the resume late: the legal name and an emptied list are put right, her own typing stays (Cisco 2026-12-28)", async () => {
    const queue = { resumeStem: "Ada_Test", bank: {}, jobs: [{ id: "phenom:1", company: "Acme", title: "QA", url: "https://example.com/p", resume: "profile/state/pdf/x/Ada_Test_Resume.pdf", items: [{ n: 1, label: "Email", answer: "a@example.com" }] }],
      ctx: { profile: { person: { firstName: "Ada", legalFirstName: "Grace", lastName: "Test", state: "NC", city: "Raleigh", country: "United States" } }, answers: { learned: {}, facts: {} } } };
    const open = async () => {
      const page = await browser.newPage();
      await page.addInitScript(stub(queue));
      await page.goto(page0.replace("form-basic", "form-resume-read") + "#ds=" + encodeURIComponent("phenom:1"));
      await page.addScriptTag({ content: ext("read.js") });
      await page.addScriptTag({ content: ext("content.js") });
      await page.waitForFunction(() => (document.getElementById("fn") as HTMLInputElement).value === "Grace", undefined, { timeout: 15000 });
      return page;
    };
    const [page, hers] = await Promise.all([open(), open()]);
    await hers.fill("#fn", "");
    await hers.click("#fn");
    await hers.keyboard.type("Hope");
    const read = (p: typeof page) => p.waitForFunction(() => (window as unknown as { __read?: boolean }).__read === true, undefined, { timeout: 30000 });
    await Promise.all([read(page), read(hers)]);
    await hers.fill("#fn", "Ada");
    await page.waitForTimeout(12000);
    expect(await page.evaluate(() => ({ fn: (document.getElementById("fn") as HTMLInputElement).value, st: (document.getElementById("st") as HTMLSelectElement).value, w: [(window as unknown as { __uploads: number }).__uploads, (window as unknown as { __clicks?: number }).__clicks ?? 0], left: document.documentElement.getAttribute("data-ds-left") })))
      .toEqual({ fn: "Grace", st: "North Carolina", w: [1, 0], left: "[]" });
    expect(await hers.inputValue("#fn")).toBe("Ada");
    await page.close(); await hers.close();
  }, 90000);
});
