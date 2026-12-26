/**
 * approved -> submitting -> submitted / unsure / failed / manual (design 6).
 *   - The form is opened again and read; if its questions changed since she approved, nothing is sent and the
 *     job goes back to her (approved -> posted).
 *   - "submitting" is saved AND pushed (persist callback) before the submit click, so a crash can never lead
 *     to a second application: a job found in "submitting" later is "unsure" and is never retried.
 *   - Done only with a confirmation page; otherwise "unsure" and she is told.
 */
import { existsSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright-core";
import { join } from "node:path";
import { pressedOrSent } from "./mailconfirm.js";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";
import type { JobRecord } from "../core/types.js";
import { openForm } from "../forms/adapters.js";
import { emptyFields, fillField, readFields, type PageField } from "../forms/dom.js";
import { fieldsHash } from "../forms/hash.js";
import { Ledger } from "../pick/ledger.js";
import { recordApplied } from "./applied.js";
import { showOutcome } from "./review.js";
import type { Slack } from "../slack/client.js";
import { twinOf } from "../slack/review.js";

const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const SUBMIT_RE = /^\s*(submit( application| my application)?|send application|apply( now)?|complete application)\s*$/i;
// "thank you for your interest" is left out: postings say it too
const CONFIRM_RE = /thank(s| you) for (applying|your (application|submission)|submitting)|application (has been |was |is )?(received|submitted|complete)|we('ve| have) received your (application|submission)|successfully (submitted|applied|sent)/i;

export interface SubmitDeps {
  slack?: Slack;
  /** Commit and push the state; must throw if the push fails (then nothing is submitted). */
  persist: (why: string) => Promise<void>;
  now?: Date;
}

/** Match the approved items to the freshly read fields by label and type. */
function matchFields(rec: JobRecord, fields: PageField[]): Map<number, PageField> {
  const out = new Map<number, PageField>();
  const used = new Set<string>();
  for (const it of rec.form?.items ?? []) {
    const t = twinOf(rec.form?.items ?? [], it, fields);
    const f = t && !used.has(t.key) ? t : undefined;
    if (f) {
      out.set(it.n, f);
      used.add(f.key);
    }
  }
  return out;
}

/** After the click: "sent" (confirmation text that was not on the page before), "robot" (an image/robot check
 *  popped up: it did not go) or "none". */
async function confirmed(page: Page, before: string): Promise<"sent" | "robot" | "none"> {
  const said = CONFIRM_RE.test(before);
  for (let i = 0; i < 10; i++) {
    const text = await page.locator("body").innerText().catch(() => "");
    if (!said && CONFIRM_RE.test(text)) return "sent";
    if (await robotCheck(page)) return "robot";
    await page.waitForTimeout(1500);
  }
  return "none";
}

/** A visible reCAPTCHA / hCaptcha / Turnstile challenge. We never solve these. */
export async function robotCheck(page: Page): Promise<boolean> {
  return page
    .evaluate(() =>
      Array.from(document.querySelectorAll("iframe")).some((f) => {
        const src = f.src || "";
        if (!/recaptcha\/api2\/bframe|recaptcha\/enterprise\/bframe|hcaptcha\.com.*(challenge|frame=challenge)|challenges\.cloudflare\.com/.test(src)) return false;
        const r = f.getBoundingClientRect();
        const st = getComputedStyle(f);
        return r.width > 100 && r.height > 100 && st.visibility !== "hidden" && st.display !== "none";
      }),
    )
    .catch(() => false);
}

async function tell(d: SubmitDeps, rec: JobRecord, text: string): Promise<void> {
  if (d.slack && rec.slack) await d.slack.post(rec.slack.channel, text, rec.slack.ts).catch(() => {});
}

/** A robot check drawn on the page (a box of some size, not the invisible badge) whose answer is still empty. */
export function robotBox(page: Page): Promise<boolean> {
  // (as text: a function compiled by tsx carries helper names the page does not know)
  return page.evaluate<boolean>(`(() => {
    const big = (e) => { const r = e.getBoundingClientRect(); return r.width >= 200 && r.height >= 50; };
    const solved = (name) => [...document.querySelectorAll('[name="' + name + '"]')].some((x) => !!x.value);
    const frames = [...document.querySelectorAll("iframe")].filter((f) => big(f) && !f.closest(".grecaptcha-badge"));
    const src = (re) => frames.some((f) => re.test(f.src || ""));
    const box = (sel) => [...document.querySelectorAll(sel)].some((e) => e.getAttribute("data-size") !== "invisible" && big(e));
    if ((src(/recaptcha\\/(api2|enterprise)\\/anchor/) || box(".g-recaptcha")) && !solved("g-recaptcha-response")) return true;
    if ((src(/hcaptcha\\.com/) || box(".h-captcha")) && !solved("h-captcha-response")) return true;
    if ((src(/challenges\\.cloudflare\\.com/) || box(".cf-turnstile")) && !solved("cf-turnstile-response")) return true;
    return box(".frc-captcha") && !solved("frc-captcha-solution") && !solved("frc-captcha-response");
  })()`);
}

export async function submitStep(cfg: Config, store: JobStore, d: SubmitDeps): Promise<{ submitted: number; unsure: number }> {
  const out = { submitted: 0, unsure: 0 };
  const ledger = new Ledger(join(cfg.profileDir, "ledger.json"));
  // "maybe sent" counts as applied for the duplicate check: never applied to twice
  const unsure = (rec: JobRecord) => ledger.add({ id: rec.id, company: rec.job.company, title: rec.job.title, url: rec.job.url, appliedAt: (d.now ?? new Date()).toISOString(), source: "autoapply" });
  // a crash between the click and the result: never retried, she checks by hand
  for (const rec of store.inState("submitting")) {
    store.move(rec, "unsure", "found in submitting at start");
    unsure(rec);
    ledger.save();
    out.unsure++;
    await tell(d, rec, ":warning: I am not sure this application went through (the run stopped while sending). Please check your email or the site; I will not send it again.");
  }
  // held (profile/state/hold.json): nothing is sent from here either, her own approval waits until the hold is lifted
  if (existsSync(join(cfg.profileDir, "state", "hold.json"))) return out;
  // never a second press where her browser already pressed (its press notes are in the state files)
  const pressedBefore = pressedOrSent(join(cfg.profileDir, "state"));
  // (it ends as "maybe sent", with no Düzelt offered: a card saying "not sent yet, press Submit" invited a second send)
  const pressedOut = async (rec: JobRecord) => {
    if (rec.state === "approved") store.move(rec, "submitting", "Submit was already pressed in her browser");
    store.move(rec, "unsure", "Submit was already pressed in her browser: not sent again");
    unsure(rec);
    ledger.save();
    out.unsure++;
    await tell(d, rec, ":warning: Submit was already pressed for this one in your browser. I did not send it again: please check your email for a confirmation.");
  };
  for (const rec of store.inState("approved").filter((r) => pressedBefore.has(r.id))) await pressedOut(rec);
  const jobs = store.inState("approved");
  if (!jobs.length) return out;
  let browser: Browser | undefined;
  try {
    browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
    for (const rec of jobs) {
      const form = rec.form!;
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      let clicked = false;
      try {
        const o = await openForm(page, form.url);
        if (!o.reached) {
          store.move(rec, "manual", "form not reached at submit");
          await tell(d, rec, ":raised_hand: Not sent: the form did not open for me this time. Press *Düzelt* on the message above to open it filled in your Chrome.");
          continue;
        }
        const fields = await readFields(page);
        const qs = fields.map(({ key, label, type, required, options }) => ({ key, label, type, required, options }));
        if (fieldsHash(qs) !== form.fieldsHash) {
          store.move(rec, "posted", "form changed since approval");
          store.move(rec, "tailored", "the form is read again"); // the prepare step reads the new questions; her old yes does not count for them
          rec.form = { ...form, fieldsHash: "" };
          rec.repliesAfter = (Date.now() / 1000).toFixed(6);
          store.save(rec);
          await tell(d, rec, ":arrows_counterclockwise: The form changed since you approved it, so I did not send it. I will prepare it again with the new questions.");
          continue;
        }
        const match = matchFields(rec, fields);
        // only required boxes can stop a send: an optional box that will not take its answer is left empty
        const stuck: string[] = [];
        const skippedOptional: string[] = [];
        const fail = (it: { n: number; label: string; required: boolean }, why: string) => {
          if (it.required) stuck.push(it.label);
          else skippedOptional.push(`${it.n} ${it.label}: ${why}`);
        };
        for (const it of form.items) {
          const f = match.get(it.n);
          if (!f) {
            if (it.required) stuck.push(it.label);
            continue;
          }
          if (f.type === "file") {
            if (/resume|cv/i.test(f.label) && rec.tailor?.pdfPath) {
              const e = await fillField(page, { field: f, file: join(cfg.root, rec.tailor.pdfPath) });
              if (e) fail(it, e);
            } else if (/cover/i.test(f.label) && rec.form?.coverPath) {
              const e = await fillField(page, { field: f, file: join(cfg.root, rec.form.coverPath) });
              if (e) fail(it, e);
            } else if (it.required) stuck.push(it.label);
            continue;
          }
          if (it.answer === undefined) {
            if (it.required) stuck.push(it.label);
            continue;
          }
          const e = await fillField(page, { field: f, value: it.answer });
          if (e) fail(it, e);
        }
        if (skippedOptional.length) log.warn("optional boxes left empty", { id: rec.id, count: skippedOptional.length, items: skippedOptional.map((x) => x.split(" ")[0]).join(",") }); // item numbers only: the log can be public, a reason can quote her answer
        // what the page really shows: a required box that looks filled in our notes but is empty on the page stops it too
        const required = fields.filter((f) => f.required);
        for (const key of await emptyFields(page, required).catch(() => [] as string[])) {
          const f = required.find((x) => x.key === key);
          if (f && !stuck.includes(f.label)) stuck.push(f.label);
        }
        if (stuck.length) {
          const names = [...new Set(stuck)].slice(0, 6).join(", ");
          rec.result = { confirmation: "none", note: `I could not fill *${names}* on the page.` };
          store.move(rec, "manual", `required boxes not filled: ${names}`);
          await tell(d, rec, `:raised_hand: Not sent: I could not fill *${names}* on the page. Press *Düzelt* on the message above: the page opens with everything else filled; finish the yellow boxes and press Submit there.`);
          continue;
        }
        const btn = page.getByRole("button", { name: SUBMIT_RE }).filter({ visible: true }).first();
        if (!(await btn.count())) {
          store.move(rec, "manual", "no submit button found");
          await tell(d, rec, ":raised_hand: Not sent: I could not find the submit button. Press *Düzelt* on the message above: everything is filled there, you only press Submit.");
          continue;
        }
        // a robot check that is drawn on the form and not solved: the site refuses the press, and a press with no
        // confirmation ends as "maybe sent", never offered again. Nothing is pressed; it goes to her.
        if (await robotBox(page).catch((e: unknown) => { log.warn("robot check look failed", { error: String(e).slice(0, 200) }); return true; })) {
          rec.result = { confirmation: "none", note: "The form shows a robot check." };
          store.move(rec, "manual", "the form shows a robot check");
          await tell(d, rec, ":raised_hand: Not sent: the form shows an \"I am not a robot\" check. Press *Düzelt* on the message above: everything is filled there, you tick the check and press Submit.");
          continue;
        }
        store.move(rec, "submitting");
        try {
          await d.persist(`submitting ${rec.id}`); // throws if the state cannot be pushed: nothing is clicked
        } catch (e) {
          // nothing was clicked: the record must not stay "submitting" (the next run would call it "maybe sent")
          store.move(rec, "manual", "the records could not be saved before the click: nothing was sent, send it from your browser");
          throw e;
        }
        // the push pulled in what her browser did meanwhile: a send or a press for this posting ends it here
        if (pressedOrSent(join(cfg.profileDir, "state")).has(rec.id)) {
          await pressedOut(rec);
          continue;
        }
        const before = await page.locator("body").innerText().catch(() => "");
        clicked = true;
        await btn.click({ timeout: 10000 });
        const res = await confirmed(page, before);
        if (res === "robot") {
          rec.result = { confirmation: "none", note: "The site showed a robot check (pick the pictures) when I pressed Submit, so it did not go." };
          store.move(rec, "manual", "robot check after submit");
          await page.screenshot({ path: join(cfg.root, ".tmp", "shots", `${rec.id.replace(/[^\w.-]+/g, "_")}.after-submit.png`), fullPage: true }).catch(() => {});
          await tell(d, rec, ":raised_hand: Not sent: the site showed a robot check when I pressed Submit. Press *Düzelt* on the message above: it opens filled in your Chrome; press Submit there.");
          continue;
        }
        if (res === "sent") {
          store.move(rec, "submitted");
          ledger.add({ id: rec.id, company: rec.job.company, title: rec.job.title, url: rec.job.url, appliedAt: (d.now ?? new Date()).toISOString(), source: "autoapply" });
          ledger.save();
          out.submitted++;
          await tell(d, rec, ":white_check_mark: Sent. The confirmation page appeared.");
          if (d.slack) {
            await recordApplied(cfg, d.slack, rec, "sent automatically");
            store.save(rec);
          }
        } else {
          store.move(rec, "unsure", "no confirmation page");
          unsure(rec);
          ledger.save();
          out.unsure++;
          await page.screenshot({ path: join(cfg.root, ".tmp", "shots", `${rec.id.replace(/[^\w.-]+/g, "_")}.after-submit.png`), fullPage: true }).catch(() => {});
          await tell(d, rec, ":warning: I clicked submit but no confirmation appeared. It may have gone through; please check your email. I will not send it again.");
        }
      } catch (e) {
        // one posting's page failing must not stop the others (it used to end the whole step, in every run)
        log.error("submit failed for one record", { id: rec.id, error: String(e).slice(0, 200) });
        // (a state push that failed before the click is the whole run's fault and keeps its own handling)
        if (!clicked && rec.state !== "approved") throw e;
        try {
          if (rec.state === "submitting") { store.move(rec, "unsure", "the run failed while sending"); unsure(rec); ledger.save(); out.unsure++; await tell(d, rec, ":warning: I am not sure this application went through (something failed while sending). Please check your email or the site; I will not send it again."); }
          else if (rec.state === "approved") { store.move(rec, "manual", "the page failed at submit"); await tell(d, rec, ":raised_hand: Not sent: the page failed for me this time. Press *Düzelt* on the message above to open it filled in your Chrome."); }
        } catch { /* the record stays as it is */ }
      } finally {
        await ctx.close();
        // the review message shows what happened (and loses Gönder when it did not go)
        if (d.slack) await showOutcome(store, d.slack, rec.id).catch(() => {});
      }
    }
  } finally {
    await browser?.close();
  }
  log.info("submit step", out);
  return out;
}
