/**
 * The bridge to her Chrome extension (2026-12-09):
 *   - queue.json: every job waiting for her (or for her browser), with the drafted answers per question and where
 *     its tailored resume / cover letter are, plus her answer bank; the extension reads it to fill a form at once;
 *   - inbox/: what the extension writes back when she presses Submit herself: the answers she typed (learned for
 *     next time) and that the job was sent. Processed at the start of every run.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pressedIds } from "./mailconfirm.js";
import { z } from "zod";
import { addExamples, isDraftable } from "../forms/draft.js";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";
import { questionKey } from "../forms/answers.js";
import { neverLearn } from "../forms/guards.js";
import { isFactTopic } from "../forms/facts.js";
import { SENSITIVE } from "./private-topics.js";
import { Ledger } from "../pick/ledger.js";
import type { Slack } from "../slack/client.js";
import { recordApplied } from "./applied.js";
import { learnAnswers, reviewJob } from "./review.js";
import { fixUrl, readyToSubmit } from "../slack/review.js";
import type { JobRecord } from "../core/types.js";
import { POOL_RULES } from "../tailor/pool.js";

/** May her browser send this application without her? Nothing drafted by the model, nothing left open, resume checked. */
export const AUTO_NOTE = "sent automatically (extension)";
const ACCOUNT_PAGE = /\b(register|registration|sign-?up|sign-?in|log-?in|account|authentication|create-?profile)\b/i;
const NAME_LABEL = /\b(first|full|legal|last|given|family)?\s*name\b/i;

const hostOf = (u: string): string => { try { return new URL(u).hostname; } catch { return ""; } };

/** sites that refuse an automatic Submit: never disguised, left for her */
const NO_AUTO_ATS = new Set(["workable"]);

/**
 * May go out by itself once every required box is filled: everything autoOk asks except a complete form. Her
 * browser knows answers the cloud does not (the fact sheet kept on her computer), so a form with blanks here can
 * still be complete there; the page code presses Submit only when nothing required is empty.
 */
export function autoBase(r: JobRecord, maxProblems: number): boolean {
  if (r.state !== "posted" || !r.form || r.form.manual || r.form.closed || !r.tailor) return false;
  if ((r.tailor.problems ?? []).length > maxProblems) return false;
  // never by itself unless the fit check said the posting fits her background (2026-12-14: AeroVect vehicle testing)
  if (r.fit?.ok !== true || r.fit.thin || r.fit.unsure) return false;
  if (r.form.items.some((i) => i.drafted)) return false;
  // never by itself on a sign-up / sign-in page or a form that does not ask her name (2026-12-13: a staffing site's
  // "register" page with only email + phone was marked for automatic sending)
  if (ACCOUNT_PAGE.test(new URL(r.form.url, "https://x/").pathname)) return false;
  if (!r.form.items.some((i) => NAME_LABEL.test(i.label))) return false;
  // Workable refuses a Submit it did not see a person press ("We couldn't process your request. Please access the
  // application from a different browser", 2026-12-24, three of three): those stay pre-filled for her own press
  // the form's own site counts, not where the posting was found (a job-board posting whose form is on Workable)
  if (NO_AUTO_ATS.has(r.job.ats) || NO_AUTO_ATS.has(r.form.ats) || /(^|\.)workable\.com$/i.test(hostOf(r.form.url))) return false;
  return fixUrl(r.form.url, r.id).includes("#ds=");
}

/**
 * Reasons that only say what the cloud's browser could not do: a sign-in it does not have, a form that did not open
 * for it, a robot check shown to a data-centre address. Her own Chrome often gets through (2026-12-24 round: CareerPlug
 * and Indeed postings "left to her" were filled completely there), so there the page code may press Submit once every
 * required box is filled and no robot check shows. A picture code, a required link or an automation question stays hers.
 */
const CLOUD_ONLY = /^(this site needs an account first|the form did not open by itself|the site shows a bot check)/;

/** Her Chrome may send this one when the page is complete, although the cloud left it to her (see CLOUD_ONLY). */
export function chromeOk(r: JobRecord, maxProblems: number): boolean {
  if (!r.form?.manual || !CLOUD_ONLY.test(r.form.manual)) return false;
  // the cloud never saw the form, so it cannot know whether it asks her name: her Chrome checks that before Submit
  // (content.js sawName), so a talent-community or newsletter page is never sent as an application
  return autoBase({ ...r, form: { ...r.form, manual: undefined, items: [{ n: 0, label: "Name", required: true }, ...r.form.items] } } as JobRecord, maxProblems);
}

export function autoOk(r: JobRecord, maxProblems: number): boolean {
  return autoBase(r, maxProblems) && !r.form!.items.some((i) => i.need) && readyToSubmit(reviewJob(r), new Map());
}

// where the cloud browser ended up is not always the posting: a sign-in page, "job not found", a job search, a
// talent-community form. Such an address is never handed to her browser as the posting, and never sent by itself there.
const STRAY = /\/introduceYourself\b|JobNotFound|\/(login|signin|sign-in|authenticate|authsvc|account)(\/|$|\?)|\/u\/login|\/jobs\/search\/?$|^https?:\/\/(login|signin|atoz-login|signin-us)\./i;
export const strayUrl = (u: string | undefined): boolean => !!u && STRAY.test(u);
const formUrl = (r: JobRecord): string => (r.form?.url && !strayUrl(r.form.url) ? r.form.url : r.job.url);

export function writeQueue(cfg: Config, store: JobStore): number {
  const p = cfg.profile;
  // a trial cap: automatic sends so far count against limits.autoTotal
  let autoLeft = p.limits.autoTotal ? Math.max(0, p.limits.autoTotal - store.all().filter((r) => r.history.some((h) => h.note === AUTO_NOTE)).length) : Infinity;
  // freshest posting first (remote and Raleigh before offices in other states): her browser sends in this order,
  // so a new posting never waits behind one that has been open for weeks
  const fresh = (r: JobRecord) => Date.parse(r.job.posted || r.job.first_seen || "") || 0;
  const order = (a: JobRecord, b: JobRecord) => Number(a.job.kind === "move") - Number(b.job.kind === "move") || fresh(b) - fresh(a);
  // Submit was pressed for these (her browser's press notes, or a "sent" file not yet recorded): never offered for
  // another press, in whichever Chrome reads this file
  const stateDir = join(cfg.profileDir, "state");
  const pressed = pressedIds(stateDir);
  for (const sub of ["inbox", join("inbox", "answers"), join("inbox", "failed")]) {
    const d = join(stateDir, sub);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d).filter((x) => x.endsWith(".json"))) {
      try { const m = JSON.parse(readFileSync(join(d, f), "utf8")) as { job?: string; sent?: boolean }; if (m.sent && m.job) pressed.add(m.job); } catch { /* not ours */ }
    }
  }
  // held: nothing is offered for a send by itself, whatever switch or round asks for it
  const held = existsSync(join(cfg.profileDir, "state", "hold.json"));
  // a resume built under older rules (a tool or a number from the posting's title as her headline) is not sent by
  // itself: the next run rebuilds it first
  const stale = (r: JobRecord) => !!r.tailor && (r.tailor.mode !== "pool" || (r.tailor.rules ?? 1) < POOL_RULES);
  const jobs = store.inState("posted", "approved", "manual").sort(order).map((r) => ({
    id: r.id,
    state: r.state,
    company: r.job.company,
    title: r.job.title,
    url: formUrl(r),
    salary: r.job.salary ?? "",
    resume: r.tailor?.pdfPath,
    cover: r.form?.coverPath,
    // the extension may send this one by itself (only when she switched that on): the form is complete without any
    // drafted text, nothing is left for her, and the resume passed its checks
    pressed: pressed.has(r.id) || undefined,
    auto: !held && !stale(r) && !pressed.has(r.id) && autoLeft > 0 && autoOk(r, p.limits.autoMaxProblems) && autoLeft-- > 0,
    // "try every waiting one" in her browser: this one may be sent there when her own answers fill every required box
    full: !held && !stale(r) && !pressed.has(r.id) && autoBase(r, p.limits.autoMaxProblems),
    // left to her only because the cloud could not get in: her Chrome may send it when every required box is filled
    chrome: !held && !stale(r) && !pressed.has(r.id) && !strayUrl(r.form?.url) && chromeOk(r, p.limits.autoMaxProblems),
    // why it needs her (account, picture code, robot check...), shown in the extension's "needs you" list
    manual: r.form?.manual,
    go: fixUrl(formUrl(r), r.id),
    items: (r.form?.items ?? []).map((i) => ({ n: i.n, label: i.label, type: i.type, required: i.required, answer: i.answer, drafted: i.drafted })),
  }));
  const bank: Record<string, string> = {
    "first name": p.person.firstName,
    "last name": p.person.lastName,
    "full name": `${p.person.firstName} ${p.person.lastName}`,
    name: `${p.person.firstName} ${p.person.lastName}`,
    email: p.person.email,
    "email address": p.person.email,
    phone: p.person.phone.display,
    "phone number": p.person.phone.display,
    city: p.person.city,
    state: p.person.state,
    country: p.person.country ?? "United States",
    location: `${p.person.city}, ${p.person.state}`,
    linkedin: p.person.linkedin ?? "",
    "linkedin profile": p.person.linkedin ?? "",
    // a saved answer the rules refuse to learn today (pay, citizenship, sponsorship, address, private topics) is not
    // handed to her browser either: the file still holds some from before
    ...Object.fromEntries(Object.entries(cfg.answers.learned ?? {}).filter(([k]) => !neverLearn(k))),
  };
  const out = join(cfg.profileDir, "state", "queue.json");
  writeFileSync(out, JSON.stringify({ updated: new Date().toISOString(), autoOn: p.limits.autoSend && !held, held, resumeStem: p.pdf.fileStem, jobs, bank, ctx: { profile: { person: p.person }, answers: { ...cfg.answers, facts: undefined } } }, null, 1) + "\n");
  return jobs.length;
}

const Inbox = z.object({
  job: z.string().default(""),
  url: z.string().default(""),
  submittedAt: z.string(),
  /** true only when the site showed its confirmation after she pressed Submit */
  sent: z.boolean().default(false),
  /** sent by the extension's automatic sending, not by her press */
  auto: z.boolean().default(false),
  answers: z.array(z.object({ label: z.string(), value: z.string(), drafted: z.boolean().optional() })).default([]),
});


export async function processInbox(cfg: Config, store: JobStore, slack?: Slack): Promise<number> {
  const dir = join(cfg.profileDir, "state", "inbox");
  // an "Applied" post that failed earlier (Slack error) is made now: nothing else would try it again
  if (slack && cfg.profile.slack?.applied) {
    for (const r of store.all().filter((x) => x.state === "submitted" && x.slack && !x.slack.applied && !x.slack.removed)) {
      const auto = r.history.some((h) => h.note === AUTO_NOTE);
      await recordApplied(cfg, slack, r, auto ? "sent automatically (browser)" : "sent by you (browser)");
      if (r.slack?.applied) store.save(r);
    }
  }
  if (!existsSync(dir)) return 0;
  const done = join(dir, "done");
  mkdirSync(done, { recursive: true });
  const learned: Record<string, string> = {};
  const ledger = new Ledger(join(cfg.profileDir, "ledger.json"));
  let n = 0;
  // inbox/*.json = she sent it (starts the quick workflow); inbox/answers/*.json = answers saved while typing (no run of its own)
  const ans = join(dir, "answers");
  const files = [
    ...readdirSync(dir).filter((x) => x.endsWith(".json")).map((x) => ({ f: x, path: join(dir, x) })),
    ...(existsSync(ans) ? readdirSync(ans).filter((x) => x.endsWith(".json")).map((x) => ({ f: x, path: join(ans, x) })) : []),
  ].sort((a, b) => a.f.localeCompare(b.f));
  for (const { f, path } of files) {
    let bad = false;
    try {
      const raw = JSON.parse(readFileSync(path, "utf8")) as { answers?: unknown };
      // one odd answer (a number, a missing label) must not cost the record of a send: such answers are dropped
      if (Array.isArray(raw.answers)) raw.answers = raw.answers.filter((a) => a && typeof (a as { label?: unknown }).label === "string" && typeof (a as { value?: unknown }).value === "string");
      const m = Inbox.parse(raw);
      const times: Record<string, number> = {};
      for (const a of m.answers) times[questionKey(a.label)] = (times[questionKey(a.label)] ?? 0) + 1;
      // written questions (her rewrite of a draft, or her own essay): kept as voice examples for future drafts
      const rec = store.all().find((r) => r.id === m.job);
      // a question that names the company ("Do you have relatives working at Acme?") is about that company only
      const company = (rec?.job.company ?? "").trim().toLowerCase();
      const perCompany = (label: string) => company.length >= 4 && label.toLowerCase().includes(company);
      const essays = m.answers.filter((a) => a.drafted || (a.value.trim().length > 150 && isDraftable({ label: a.label, type: "textarea" })));
      addExamples(join(cfg.profileDir, "essay_examples.json"), essays.map((a) => ({ question: a.label, answer: a.value.trim() })));
      for (const a of m.answers) {
        if (essays.includes(a)) continue;
        if ((times[questionKey(a.label)] ?? 0) > 1) continue; // one question text for several boxes: ambiguous
        const v = a.value.trim();
        if (!v || v.length > 500 || neverLearn(a.label) || perCompany(a.label) || /^(true|false|on)$/i.test(v)) continue;
        // a fact-sheet question: her answer stays on her PC (facts.json), never in this repository
        if (isFactTopic(a.label, cfg) || SENSITIVE.test(a.label)) continue;
        learned[questionKey(a.label)] = v;
      }
      // a send counts in whatever state the record is: one that arrives while the posting is being re-read or
      // re-tailored must not be dropped (the review would come back and could be sent a second time)
      if (m.sent && rec && rec.state !== "submitted") {
        if (rec.state === "failed") store.move(rec, "picked", "sent from the browser after all");
        if (!["manual", "skipped", "unsure"].includes(rec.state)) store.move(rec, "manual", "she finished it in her browser");
        store.move(rec, "submitted", m.auto ? AUTO_NOTE : "sent by her (extension)");
        ledger.add({ id: rec.id, company: rec.job.company, title: rec.job.title, url: rec.job.url, appliedAt: m.submittedAt, source: "manual" });
        if (slack) {
          await recordApplied(cfg, slack, rec, m.auto ? "sent automatically (browser)" : "sent by you (browser)");
          store.save(rec);
        }
      } else if (m.sent && !rec) {
        // sent from a page that is not one of the prepared jobs: the ledger still learns of it by its address, so the
        // same posting is not picked and sent again later
        const url = m.url.replace(/#.*$/, "");
        if (/^https?:\/\//.test(url) && !ledger.entries.some((e) => e.url === url)) ledger.add({ company: "", title: "", url, appliedAt: m.submittedAt, source: "manual" });
        log.warn("sent from a page that is not one of the prepared jobs: kept in the ledger by its address", { url: url.replace(/\?.*$/, "").slice(0, 120) });
      }
      n++;
    } catch (e) {
      bad = true;
      log.warn("inbox file skipped", { file: f, error: (e as Error).message.slice(0, 100) });
    }
    // a file that could not be read stays out of "done" (which is cleaned up): it can be looked at and handled again
    if (bad) { mkdirSync(join(dir, "failed"), { recursive: true }); renameSync(path, join(dir, "failed", f)); } else renameSync(path, join(done, f));
  }
  if (n) {
    ledger.save();
    learnAnswers(join(cfg.profileDir, "answers.yaml"), learned);
    log.info("inbox", { files: n, learned: Object.keys(learned).length });
  }
  return n;
}
