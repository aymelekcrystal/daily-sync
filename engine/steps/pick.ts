import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";
import { etDate } from "../core/time.js";
import type { FeedJob, JobRecord, LedgerEntry } from "../core/types.js";
import { experienceScore } from "../pick/years.js";
import { loadAppliedEnc, loadFeed } from "../pick/feed.js";
import { Ledger } from "../pick/ledger.js";
import { normCompany } from "../pick/normalize.js";
import { pick } from "../pick/pick.js";
import { Consulting, loadConsulting } from "../pick/consulting.js";
import { pressedOrSent } from "./mailconfirm.js";
import { backgroundOf, candidateOf, FIT_NOTE, judgeFit } from "../pick/fit.js";
import { tasteFrom } from "../pick/taste.js";
import type { Llm } from "../llm/llm.js";

/** Shorter than this is a title or an error page, not a posting text. */
export const MIN_DESC = 300;

export interface PickStepOptions {
  dryRun: boolean;
  /** Lower than the profile cap when the run's budget says so; never higher. */
  capOverride?: number;
  now?: Date;
  /** Model for the fit check (postings outside her background or like the ones she skipped are dropped before a resume is written). */
  llm?: Llm;
}

/** Applications and waiting reviews per company (normalized name) in the last `days` days. */
export function companyCountsFor(store: JobStore, applied: LedgerEntry[], days: number, now = new Date()): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (company: string) => counts.set(normCompany(company), (counts.get(normCompany(company)) ?? 0) + 1);
  const inWindow = (at: string) => !(now.getTime() - Date.parse(at) > days * 86_400_000); // no date: counted
  const mine = new Set<string>();
  for (const r of store.all()) {
    if (r.state === "skipped" || r.state === "failed" || !inWindow(r.history[0]?.at ?? "")) continue;
    add(r.job.company);
    mine.add(r.id);
  }
  for (const e of applied) if (!(e.id && mine.has(e.id)) && inWindow(e.appliedAt)) add(e.company);
  return counts;
}

function pickedToday(store: JobStore, now = new Date()): number {
  const today = etDate(now);
  // a posting the fit check dropped the moment it was taken has used none of the day's share
  const dropped = (r: JobRecord) => r.state === "skipped" && !r.slack && /does not fit|looks like jobs you skipped/.test(r.history[r.history.length - 1]?.note ?? "");
  return store.all().filter((r) => r.history[0] && etDate(new Date(r.history[0].at)) === today && !dropped(r)).length;
}

export async function pickStep(cfg: Config, store: JobStore, o: PickStepOptions): Promise<number> {
  const now = o.now ?? new Date();
  const { profile } = cfg;
  const feed = await loadFeed(profile.feed.jobsUrl, profile.feed.descUrl);
  let applied: LedgerEntry[] = [];
  try {
    applied = await loadAppliedEnc(profile.feed.appliedEncUrl, process.env.APPLIED_KEY);
  } catch (e) {
    if (!o.dryRun) throw e; // never pick blind for real
    log.warn("applied list not read (dry run continues)", { reason: (e as Error).message.slice(0, 80) });
  }
  // a posting that failed only because job-radar had no text for it yet gets its text and goes back in line
  if (!o.dryRun) {
    for (const r of store.inState("failed")) {
      const text = feed.desc[r.id] ?? "";
      if (/posting has no description/.test(r.history[r.history.length - 1]?.note ?? "") && text.trim().length >= 300) { r.description = text; store.move(r, "picked", "the posting's text is there now"); }
    }
  }
  const cap = Math.min(profile.limits.dailyCap, o.capOverride ?? Infinity);
  // never pick more than two runs can tailor: a long waiting list only means stale resumes for closed postings
  const backlog = store.inState("picked").length;
  const room = Math.max(0, Math.min(cap - pickedToday(store, now), profile.limits.tailorPerRun * 2 - backlog));
  const ledger = new Ledger(join(cfg.profileDir, "ledger.json"));
  const known = new Set(store.all().map((r) => r.id));
  // her rule (2026-12-13): one application per company. Counted in the window: what is sent or waiting for her in
  // Slack (not skipped or failed ones), and every application in her lists (ledger, Telegram "Applied")
  const companyCounts = companyCountsFor(store, [...ledger.entries, ...applied], profile.limits.perCompanyDays, now);
  // what the engine already took (waiting, skipped, sent): the same posting or role is never taken twice, even
  // when it comes back under another id (found by the company scan and again in a dataset, or one role per state)
  // (a posting that was dropped only because it had closed does not block the role if the company posts it again)
  const pressedOnes = pressedOrSent(join(cfg.profileDir, "state")); // Submit was pressed: maybe applied, whatever became of the review
  const taken: LedgerEntry[] = store.all().filter((r) => !(r.state === "skipped" && r.form?.closed) || pressedOnes.has(r.id)).map((r) => ({ id: r.id, company: r.job.company, title: r.job.title, url: r.job.url, appliedAt: r.history[0]?.at ?? "", source: "autoapply" as const }));
  const titleExclude = profile.feed.titleExclude.map((p) => new RegExp(p, "i"));
  const titleExcludeAlways = profile.feed.titleExcludeAlways.map((p) => new RegExp(p, "i"));
  // fit check (2026-12-14): three times as many candidates are taken (about half of a real sample did not fit), the model reads each posting's requirements against
  // her resume and her own skips/sends, and the ones that do not fit are dropped. A failed call keeps the posting.
  const taste = tasteFrom(store.all());
  const judging = !!o.llm;
  const score = (j: FeedJob) => experienceScore(j.title, feed.desc[j.id] ?? "");
  // a posting job-radar could not read (no description) can neither be judged for fit nor get a resume: it is left
  // for a later run, when the text may be there (2026-12-23: 14 such postings were taken and all failed)
  // consulting / staffing firms (her wish 2026-12-28): never taken, also when the feed still lists one
  const consulting = await loadConsulting(profile.feed.jobsUrl).catch((e: Error) => {
    log.warn("consulting list not read: name and text rules only", { reason: e.message.slice(0, 80) });
    return new Consulting({});
  });
  const readable = feed.jobs.filter((j) => (feed.desc[j.id] ?? "").trim().length >= MIN_DESC && !consulting.why(j.company, feed.desc[j.id] ?? ""));
  const r = pick(readable, { kinds: profile.feed.kinds, maxAgeDays: profile.limits.maxAgeDays, room: judging ? room * 3 : room, known, ledger, extraApplied: [...applied, ...taken], titleExclude, titleExcludeAlways, perCompany: profile.limits.perCompany, companyCounts, score, now });
  const background = backgroundOf(readFileSync(join(cfg.profileDir, "base_resume.txt"), "utf8"));
  const fit = judging ? await judgeFit(o.llm, background, taste, r.picked.map((j) => candidateOf(j, feed.desc[j.id] ?? "")), "write", now, { twice: true }) : { verdicts: new Map(), errors: [] as string[] };
  for (const e of fit.errors) log.warn("fit check failed for a batch: its postings are kept", { error: e });
  const dropped = r.picked.filter((j) => fit.verdicts.get(j.id)?.ok === false);
  const kept = r.picked.filter((j) => fit.verdicts.get(j.id)?.ok !== false).slice(0, room);
  for (const j of dropped) log.info("fit: dropped", { id: j.id, title: j.title.slice(0, 70), why: fit.verdicts.get(j.id)?.why ?? "" });
  log.info("pick", { feed: feed.jobs.length, noDescription: feed.jobs.length - readable.length, picked: kept.length, room, backlog, herSkips: taste.skipped.length, fitDropped: dropped.length, ...r.reasons });
  if (!o.dryRun) {
    for (const j of kept) {
      const rec = store.create(j, feed.desc[j.id] ?? "", now);
      const v = fit.verdicts.get(j.id);
      if (v) { rec.fit = v; store.save(rec); }
    }
    // kept as skipped (never posted): not judged again, and the report can list them
    for (const j of dropped) {
      if (store.has(j.id)) continue;
      const rec = store.create(j, feed.desc[j.id] ?? "", now);
      rec.fit = fit.verdicts.get(j.id);
      store.move(rec, "skipped", `${FIT_NOTE}: ${rec.fit?.why ?? ""}`.slice(0, 120), now);
    }
  }
  else for (const j of kept) log.info("would pick", { id: j.id, posted: j.posted.slice(0, 10) });
  return kept.length;
}
