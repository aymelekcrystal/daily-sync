/**
 * tailored -> prepared. Opens the form (no account is created here), reads every question, answers in code and
 * saves the field hash. Anything the system must not do (bot check, account site for now, required GitHub)
 * becomes a "do it yourself" note; the job is still posted so she has the resume and link ready.
 */
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";
import type { JobRecord, Question } from "../core/types.js";
import { adapterFor, formTarget, hasForm, isClosed, openForm } from "../forms/adapters.js";
import { answerFor } from "../forms/answers.js";
import { fillAll, readFields, type PageField } from "../forms/dom.js";
import { draftAnswers, isDraftable, loadExamples, type StyleExample } from "../forms/draft.js";
import { mapToFacts } from "../forms/factmap.js";
import type { Llm } from "../llm/llm.js";
import { coverPdf, draftCover, rulesSection10 } from "../tailor/cover.js";
import { extractText } from "../tailor/pdfcheck.js";
import { fieldsHash } from "../forms/hash.js";
import { twinOf, type ReviewItem } from "../slack/review.js";

const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";

/** A box for the letters of a picture (Zoho "Type below image text"): only she can type it. */
const CAPTCHA_FIELD = /captcha|(type|enter) (the )?(text|characters|code) (in|from|below|shown)|image text|security code/i;

/** Questions -> numbered review items (pure; tested). */
function reviewItems(fields: Question[], cfg: Config, rec: JobRecord, now: Date): { items: ReviewItem[]; manual?: string } {
  const items: ReviewItem[] = [];
  let manual: string | undefined;
  const seen: Record<string, number> = {};
  for (const f of fields) {
    const n = items.length + 1;
    const type = f.type;
    // the box the item stands for: a skipped twin above it (an optional "LinkedIn Profile" over a required one) must
    // not take its place when the item is looked up again
    const at = (seen[f.label + "\n" + f.type] = (seen[f.label + "\n" + f.type] ?? -1) + 1);
    if (f.type === "text" && CAPTCHA_FIELD.test(f.label)) {
      manual ??= "the form asks for the code in a picture";
      items.push({ n, type, ...(at ? { at } : {}), label: f.label, required: true, need: "the code in the picture" });
      continue;
    }
    const a = answerFor(f, { profile: cfg.profile, answers: cfg.answers, job: rec.job, now });
    if (a.kind === "skip") continue;
    if (a.kind === "value") items.push({ n, type, ...(at ? { at } : {}), label: f.label, required: f.required, answer: Array.isArray(a.value) ? a.value.join(", ") : a.value, standard: a.source === "eeo" || /salary|posting midpoint/.test(a.source) });
    else if (a.kind === "file") items.push({ n, type, ...(at ? { at } : {}), label: f.label, required: f.required, answer: a.file === "resume" ? "tailored resume (PDF below)" : undefined, need: a.file === "cover" ? "cover letter needed" : undefined });
    else if (a.kind === "manual") {
      manual ??= a.reason;
      items.push({ n, type, ...(at ? { at } : {}), label: f.label, required: f.required, need: a.reason });
    } else items.push({ n, type, ...(at ? { at } : {}), label: f.label, required: f.required, need: a.reason });
  }
  return { items, manual };
}

/**
 * Prepared answers again with today's rules: an item prepared before a rule was fixed keeps the old answer
 * otherwise (seen 2026-12-25: "authorized ... without sponsorship" still "No" on six waiting forms). Her own
 * replies and Claude's drafts are kept; an answer the rules no longer give goes back to her. Returns the count.
 */
/**
 * The form question an item stands for. Two boxes can carry the same words (a phone-code list and the country list
 * are both "Country"): the first item is the first such question, the second the second. Looking up by words alone
 * gave the second box the first one's answer ("United States +1" in the country list, 2026-12-25).
 */
export function questionFor(rec: JobRecord, i: ReviewItem): Question | undefined {
  return twinOf(rec.form?.items ?? [], i, rec.form?.questions ?? []);
}

/**
 * Every waiting record's prepared answers follow today's rules before anything reads them (a send, her browser's
 * queue). An approved record that lost a required answer goes back to her instead of being sent with a blank.
 */
export function refreshWaiting(cfg: Config, store: { inState: (...s: JobRecord["state"][]) => JobRecord[]; save: (r: JobRecord) => void; move: (r: JobRecord, s: JobRecord["state"], note: string) => void }, now = new Date()): number {
  let n = 0;
  for (const rec of store.inState("posted", "manual", "approved")) {
    if (!rec.form?.items.length || !refreshItems(cfg, rec, now)) continue;
    n++;
    if (rec.state === "approved" && rec.form.items.some((i) => i.required && i.type !== "file" && (i.answer === undefined || i.answer === ""))) {
      try { store.move(rec, "posted", "an answer changed with today's rules: back to her before sending"); continue; } catch { /* kept as it is and saved below */ }
    }
    store.save(rec);
  }
  return n;
}

export function refreshItems(cfg: Config, rec: JobRecord, now: Date): number {
  let changed = 0;
  for (const i of rec.form?.items ?? []) {
    // a box the preview could not fill is answered again too: its old answer still goes to her browser
    if (i.byHer || i.drafted || i.type === "file") continue;
    const q = questionFor(rec, i) ?? { key: `n${i.n}`, label: i.label, type: (i.type ?? "text") as Question["type"], required: i.required };
    const a = answerFor(q, { profile: cfg.profile, answers: cfg.answers, job: rec.job, now });
    if (a.kind === "file") continue;
    if (a.kind === "value") {
      const v = Array.isArray(a.value) ? a.value.join(", ") : a.value;
      if (v === i.answer) continue;
      // a date worked out from today moves every day: replaced only once it is a week behind
      if (i.answer !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(v) && /^\d{4}-\d{2}-\d{2}$/.test(i.answer) && Date.parse(v) - Date.parse(i.answer) < 7 * 864e5) continue;
      Object.assign(i, { answer: v, need: undefined, standard: a.source === "eeo" || /salary|posting midpoint/.test(a.source) });
      changed++;
    } else if (i.answer !== undefined) {
      // the rules no longer answer it (a question they used to get wrong): hers to answer, or left empty
      Object.assign(i, { answer: undefined, need: a.kind === "skip" ? undefined : a.reason });
      changed++;
    }
  }
  return changed;
}

/** Questions still open that the model matches to one of her facts (factmap.ts): answered in place. */
async function answerFromFacts(llm: Llm, cfg: Config, rec: JobRecord, items: ReviewItem[], now: Date): Promise<number> {
  if (!cfg.answers.facts) return 0;
  const open = items.filter((i) => i.answer === undefined && i.type !== "file" && !i.drafted);
  const qs = open.map((i) => questionFor(rec, i) ?? ({ key: `n${i.n}`, label: i.label, type: (i.type ?? "text") as Question["type"], required: i.required } as Question));
  if (!qs.length) return 0;
  await mapToFacts(llm, cfg, qs);
  let n = 0;
  open.forEach((i, k) => {
    const a = answerFor(qs[k]!, { profile: cfg.profile, answers: cfg.answers, job: rec.job, now });
    if (a.kind !== "value") return;
    Object.assign(i, { answer: Array.isArray(a.value) ? a.value.join(", ") : a.value, need: undefined });
    n++;
  });
  return n;
}

/** Open-ended questions still empty: drafted by Claude from the posting and her resume, marked as drafts. */
async function draftOpen(llm: Llm, items: ReviewItem[], rec: JobRecord, resumeText: string, examples: StyleExample[]): Promise<number> {
  const open = items.filter((i) => i.answer === undefined && isDraftable({ label: i.label, type: (i.type ?? "text") as Question["type"] }));
  if (!open.length || !resumeText || !rec.description.trim()) return 0;
  const drafts = await draftAnswers(llm, open.map((i) => i.label), rec.job.company, rec.job.title, rec.description, resumeText, examples).catch((e: unknown) => {
    log.warn("draft failed", { id: rec.id, error: (e as Error).message.slice(0, 120) });
    return [] as (string | undefined)[];
  });
  let n = 0;
  open.forEach((i, k) => {
    if (!drafts[k]) return;
    Object.assign(i, { answer: drafts[k], drafted: true, need: undefined });
    n++;
  });
  return n;
}

/** Where the filled-form screenshot of a job goes (not committed: .tmp is ignored; posted in the same run). */
export const shotPath = (root: string, id: string) => join(root, ".tmp", "shots", `${id}.png`);

/** Fill the form like it would be sent (never submits) and take a full-page screenshot for her review. */
async function fillAndShoot(page: Page, fields: PageField[], items: ReviewItem[], resume: string | undefined, out: string, cover?: string): Promise<number> {
  // the n-th box with these words gets the n-th item with these words (two "Country" boxes are two questions)
  const byField = new Map<string, ReviewItem>();
  for (const it of items) {
    const f = twinOf(items, it, fields);
    if (f && !byField.has(f.key)) byField.set(f.key, it);
  }
  const r = await fillAll(page, fields, (f) => {
    const it = byField.get(f.key);
    if (!it) return undefined;
    if (f.type === "file") return resume && it.answer?.startsWith("tailored resume") ? { file: resume } : cover && it.answer?.startsWith("cover letter") ? { file: cover } : undefined;
    return it.answer !== undefined ? { value: it.answer } : undefined;
  });
  // the page itself decides: a required box that is still empty is never "ready", whatever we meant to type
  let n = items.reduce((m, i) => Math.max(m, i.n), 0);
  for (const f of r.empty) {
    const it = byField.get(f.key);
    if (it && it.answer !== undefined) Object.assign(it, { fillFailed: true });
    else if (!it) {
      const added: ReviewItem = { n: ++n, type: f.type, label: f.label, required: true, need: "required, not filled" };
      items.push(added);
      byField.set(f.key, added);
    }
  }
  mkdirSync(join(out, ".."), { recursive: true });
  await page.screenshot({ path: out, fullPage: true, timeout: 20000 });
  return r.errors;
}

/** For do-it-yourself jobs: press the Apply / Application button once and give her that page's address. */
async function applyLink(browser: Browser, url: string): Promise<{ url: string; closed: boolean }> {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    const o = await openForm(page, url);
    return { url: page.url() && !/^about:/.test(page.url()) ? page.url() : url, closed: o.closed };
  } catch {
    return { url, closed: false };
  } finally {
    await ctx.close();
  }
}

export interface PrepareOptions {
  /** Claude, for drafting open-ended answers; without it those questions go to her. */
  llm?: Llm;
  now?: Date;
  /** Forms opened at the same time (default 3). */
  parallel?: number;
}

export async function prepareStep(cfg: Config, store: JobStore, opts: PrepareOptions = {}): Promise<number> {
  const now = opts.now ?? new Date();
  let resumeText = "";
  try {
    resumeText = readFileSync(join(cfg.profileDir, "base_resume.txt"), "utf8");
  } catch {
    /* no drafting without her resume */
  }
  const jobs = store.inState("tailored");
  if (!jobs.length) return 0;
  const examples = loadExamples(join(cfg.profileDir, "essay_examples.json"));
  let browser: Browser | undefined;
  let done = 0;
  try {
    browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
    const b = browser;
    // a few pages at once: page loads are mostly waiting, and Actions minutes are billed per run
    const one = async (rec: JobRecord): Promise<void> => {
      const t = formTarget(rec.job);
      const a = t && adapterFor(t.ats);
      const base = { ats: t?.ats ?? rec.job.ats, url: t?.url ?? rec.job.url, fieldsHash: "", questions: [] as Question[], items: [] as ReviewItem[] };
      if (!t || !a || a.needsAccount) {
        const manual = !t || !a ? "the posting is on a job board, not on the company's own site" : "this site needs an account first";
        rec.form = { ...base, url: a && t ? a.applyUrl(t.url) : base.url, manual };
        const l = await applyLink(b, rec.form.url); // her link opens the application, not the posting
        rec.form.url = l.url;
        if (l.closed) rec.form.closed = true;
      } else {
        const ctx = await b.newContext();
        const page = await ctx.newPage();
        try {
          let o = await openForm(page, a.applyUrl(t.url));
          // a page that loaded half-way (slow single page apps): one more try before giving the job to her
          if (!o.reached && !o.closed && !o.captcha) o = await openForm(page, a.applyUrl(t.url));
          if (o.closed) rec.form = { ...base, closed: true };
          else if (!o.reached) rec.form = { ...base, url: page.url() && !/^about:/.test(page.url()) ? page.url() : base.url, manual: o.captcha ? "the site shows a bot check" : "the form did not open by itself (it may want a sign-in or an extra click)" };
          else {
            const fields: PageField[] = await readFields(page);
            const qs: Question[] = fields.map(({ key, label, type, required, options }) => ({ key, label, type, required, options }));
            const r = reviewItems(qs, cfg, rec, now);
            // a real application asks at least who she is: without a name or email box we are looking at
            // something else (a search box, a newsletter form, a first step), never "ready to send"
            if (!r.manual && !qs.some((q) => q.type === "email" || /\b(e-?mail|name)\b/i.test(q.label))) r.manual = "the form looked incomplete";
            if (opts.llm && !r.manual) {
              rec.form = { ...base, questions: qs, items: r.items };
              await answerFromFacts(opts.llm, cfg, rec, r.items, now);
              await draftOpen(opts.llm, r.items, rec, resumeText, examples);
            }
            // required cover letter: written by Claude from the tailored resume (rules section 10), shown in Slack
            let coverPath: string | undefined;
            const cl = r.items.find((i) => i.answer === undefined && /cover letter/i.test(i.need ?? ""));
            if (cl && !r.manual && opts.llm && rec.tailor?.pdfPath && rec.description.trim()) {
              try {
                const resumeNow = (await extractText(new Uint8Array(readFileSync(join(cfg.root, rec.tailor.pdfPath))))).text;
                const body = await draftCover(opts.llm, rulesSection10(readFileSync(join(cfg.profileDir, "rules.md"), "utf8")), resumeNow, rec.description, rec.job.company, rec.job.title);
                if (body && cl.type !== "file") Object.assign(cl, { answer: body, drafted: true, need: undefined });
                else if (body) {
                  const p = cfg.profile;
                  const file = join(cfg.root, dirname(rec.tailor.pdfPath), `${p.pdf.fileStem}_${rec.job.company.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40)}_Cover_Letter.pdf`);
                  const doc = coverPdf(body, { name: `${p.person.firstName} ${p.person.lastName}`, location: `${p.person.city}, ${p.person.state}`, phone: p.pdf.phone, email: p.person.email }, now);
                  writeFileSync(file, Buffer.from(doc.output("arraybuffer")));
                  coverPath = relative(cfg.root, file);
                  Object.assign(cl, { answer: `cover letter written for this job (PDF in the thread): ${body.split(/\n\n/)[0]!.slice(0, 160)}...`, drafted: true, need: undefined });
                }
              } catch (e) {
                log.warn("cover letter failed", { id: rec.id, error: (e as Error).message.slice(0, 120) });
              }
            }
            rec.form = { ...base, url: page.url() || a.applyUrl(t.url), fieldsHash: fieldsHash(qs), questions: qs, items: r.items, manual: r.manual, ...(coverPath ? { coverPath } : {}) };
            if (!r.manual) {
              const errs = await fillAndShoot(page, fields, r.items, rec.tailor?.pdfPath ? join(cfg.root, rec.tailor.pdfPath) : undefined, shotPath(cfg.root, rec.id), coverPath ? join(cfg.root, coverPath) : undefined).catch((e: unknown) => {
                log.warn("screenshot failed", { id: rec.id, error: (e as Error).message.slice(0, 120) });
                return -1;
              });
              if (errs > 0) log.warn("some fields could not be filled in the preview", { id: rec.id, errs });
            }
          }
        } catch (e) {
          rec.form = { ...base, manual: "the form could not be read" };
          log.warn("prepare failed", { id: rec.id, error: (e as Error).message.split("\n")[0]!.slice(0, 120) });
        } finally {
          await ctx.close();
        }
      }
      if (rec.form?.closed) store.move(rec, "skipped", "the posting is closed", now);
      else store.move(rec, "prepared", rec.form?.manual ? `manual: ${rec.form.manual}` : `${rec.form?.items.length ?? 0} questions`, now);
      done++;
    };
    const queue = jobs.slice();
    const worker = async () => {
      for (let rec = queue.shift(); rec; rec = queue.shift()) await one(rec);
    };
    await Promise.all(Array.from({ length: Math.min(opts.parallel ?? 3, jobs.length) }, worker));
  } finally {
    await browser?.close();
  }
  log.info("prepare step", { done });
  return done;
}

/**
 * Write drafts for written questions that are still empty on waiting reviews (no browser, no new message):
 * the review message is rewritten in place and the extension fills the drafts the next time the page opens.
 */
export async function redraftStep(cfg: Config, store: JobStore, llm: Llm, onChange: (id: string) => Promise<void>): Promise<number> {
  let resumeText = "";
  try {
    resumeText = readFileSync(join(cfg.profileDir, "base_resume.txt"), "utf8");
  } catch {
    return 0;
  }
  const examples = loadExamples(join(cfg.profileDir, "essay_examples.json"));
  let n = 0;
  for (const rec of store.inState("posted", "manual")) {
    const items = rec.form?.items ?? [];
    // answers added or corrected in the rules since the job was prepared (e.g. "over the age of 18")
    let answered = refreshItems(cfg, rec, new Date()) > 0;
    if (await answerFromFacts(llm, cfg, rec, items, new Date())) answered = true;
    if (answered) {
      store.save(rec);
      await onChange(rec.id);
    }
    if (!(await draftOpen(llm, items, rec, resumeText, examples))) continue;
    store.save(rec);
    await onChange(rec.id);
    n++;
  }
  log.info("redraft step", { jobs: n });
  return n;
}

/**
 * Draft requests from her Chrome (profile/state/inbox/drafts/*.json: {job, labels[]}): written questions the
 * cloud preview could not see. Drafts are added to the job's items, so the extension fills them on its next look.
 */
export async function draftRequestsStep(cfg: Config, store: JobStore, llm: Llm, onChange: (id: string, added: { label: string; answer: string }[]) => Promise<void>): Promise<number> {
  const dir = join(cfg.profileDir, "state", "inbox", "drafts");
  let files: string[] = [];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch {
    return 0;
  }
  let resumeText = "";
  try {
    resumeText = readFileSync(join(cfg.profileDir, "base_resume.txt"), "utf8");
  } catch {
    /* drafts need her resume */
  }
  const examples = loadExamples(join(cfg.profileDir, "essay_examples.json"));
  const done = join(dir, "done");
  mkdirSync(done, { recursive: true });
  let n = 0;
  for (const f of files) {
    try {
      const req = JSON.parse(readFileSync(join(dir, f), "utf8")) as { job?: string; labels?: string[] };
      const rec = store.all().find((r) => r.id === req.job);
      const labels = [...new Set((req.labels ?? []).map((l) => String(l).slice(0, 600)))].filter((l) => isDraftable({ label: l, type: "textarea" })).slice(0, 8);
      if (rec?.form && labels.length && resumeText && rec.description.trim()) {
        const have = new Set(rec.form.items.filter((i) => i.answer !== undefined).map((i) => i.label));
        const todo = labels.filter((l) => !have.has(l));
        const drafts = todo.length ? await draftAnswers(llm, todo, rec.job.company, rec.job.title, rec.description, resumeText, examples) : [];
        const added: { label: string; answer: string }[] = [];
        let next = Math.max(0, ...rec.form.items.map((i) => i.n)) + 1;
        todo.forEach((label, k) => {
          const answer = drafts[k];
          if (!answer) return;
          const old = rec.form!.items.find((i) => i.label === label);
          if (old) Object.assign(old, { answer, drafted: true, need: undefined });
          else rec.form!.items.push({ n: next++, label, type: "textarea", required: false, answer, drafted: true } as ReviewItem);
          added.push({ label, answer });
        });
        if (added.length) {
          store.save(rec);
          await onChange(rec.id, added);
          n++;
        }
      }
    } catch (e) {
      log.warn("draft request skipped", { file: f, error: (e as Error).message.slice(0, 120) });
    }
    renameSync(join(dir, f), join(done, f));
  }
  log.info("draft requests", { files: files.length, jobs: n });
  return n;
}

/** "Is this posting closed?" with one browser for many pages (recheck step). Open = a form or no closed notice. */
export function closedChecker(): { check: (url: string) => Promise<boolean>; close: () => Promise<void> } {
  // one launch even when several resumes ask at the same moment (a second browser would never be closed and keep
  // the run alive after its last step)
  let launching: Promise<Browser> | undefined;
  return {
    async check(url: string) {
      launching ??= chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
      const browser = await launching;
      const ctx = await browser.newContext();
      try {
        const page = await ctx.newPage();
        const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
        if (res && (res.status() === 404 || res.status() === 410)) return true;
        await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
        return !(await hasForm(page)) && (await isClosed(page, url));
      } finally {
        await ctx.close();
      }
    },
    async close() {
      await (await launching?.catch(() => undefined))?.close();
    },
  };
}
