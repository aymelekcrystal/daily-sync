/**
 * tailored -> prepared. Opens the form (no account is created here), reads every question, answers in code and
 * saves the field hash. Anything the system must not do (bot check, account site for now, required GitHub)
 * becomes a "do it yourself" note; the job is still posted so she has the resume and link ready.
 */
import { chromium, type Browser } from "playwright-core";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";
import type { JobRecord, Question } from "../core/types.js";
import { ADAPTERS, formTarget, openForm } from "../forms/adapters.js";
import { answerFor } from "../forms/answers.js";
import { readFields, type PageField } from "../forms/dom.js";
import { fieldsHash } from "../forms/hash.js";
import type { ReviewItem } from "../slack/review.js";

const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";

/** Questions -> numbered review items (pure; tested). */
export function reviewItems(fields: Question[], cfg: Config, rec: JobRecord, now: Date): { items: ReviewItem[]; manual?: string } {
  const items: ReviewItem[] = [];
  let manual: string | undefined;
  for (const f of fields) {
    const a = answerFor(f, { profile: cfg.profile, answers: cfg.answers, job: rec.job, now });
    if (a.kind === "skip") continue;
    const n = items.length + 1;
    const type = f.type;
    if (a.kind === "value") items.push({ n, type, label: f.label, required: f.required, answer: Array.isArray(a.value) ? a.value.join(", ") : a.value, standard: a.source === "eeo" || /salary|posting midpoint/.test(a.source) });
    else if (a.kind === "file") items.push({ n, type, label: f.label, required: f.required, answer: a.file === "resume" ? "tailored resume (PDF below)" : undefined, need: a.file === "cover" ? "cover letter needed" : undefined });
    else if (a.kind === "manual") {
      manual ??= a.reason;
      items.push({ n, type, label: f.label, required: f.required, need: a.reason });
    } else items.push({ n, type, label: f.label, required: f.required, need: a.reason });
  }
  return { items, manual };
}

export async function prepareStep(cfg: Config, store: JobStore, now = new Date()): Promise<number> {
  const jobs = store.inState("tailored");
  if (!jobs.length) return 0;
  let browser: Browser | undefined;
  let done = 0;
  try {
    browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
    for (const rec of jobs) {
      const t = formTarget(rec.job);
      const a = t && ADAPTERS[t.ats];
      const base = { ats: t?.ats ?? rec.job.ats, url: t?.url ?? rec.job.url, fieldsHash: "", questions: [] as Question[], items: [] as ReviewItem[] };
      if (!t || !a) {
        rec.form = { ...base, manual: "this site is not automated yet" };
      } else if (a.needsAccount) {
        rec.form = { ...base, url: a.applyUrl(t.url), manual: "this site needs an account (not automated yet)" };
      } else {
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        try {
          const o = await openForm(page, a.applyUrl(t.url));
          if (!o.reached) rec.form = { ...base, manual: o.captcha ? "the site shows a bot check" : "the form could not be opened" };
          else {
            const fields: PageField[] = await readFields(page);
            const qs: Question[] = fields.map(({ key, label, type, required, options }) => ({ key, label, type, required, options }));
            const r = reviewItems(qs, cfg, rec, now);
            rec.form = { ...base, url: a.applyUrl(t.url), fieldsHash: fieldsHash(qs), questions: qs, items: r.items, manual: r.manual };
          }
        } catch (e) {
          rec.form = { ...base, manual: "the form could not be read" };
          log.warn("prepare failed", { id: rec.id, error: (e as Error).message.split("\n")[0]!.slice(0, 120) });
        } finally {
          await ctx.close();
        }
      }
      store.move(rec, "prepared", rec.form?.manual ? `manual: ${rec.form.manual}` : `${rec.form?.items.length ?? 0} questions`, now);
      done++;
    }
  } finally {
    await browser?.close();
  }
  log.info("prepare step", { done });
  return done;
}
