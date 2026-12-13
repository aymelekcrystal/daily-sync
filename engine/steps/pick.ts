import { join } from "node:path";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";
import { etDate } from "../core/time.js";
import type { FeedJob, LedgerEntry } from "../core/types.js";
import { experienceScore } from "../pick/years.js";
import { loadAppliedEnc, loadFeed } from "../pick/feed.js";
import { Ledger } from "../pick/ledger.js";
import { normCompany } from "../pick/normalize.js";
import { pick } from "../pick/pick.js";
import { judgeTaste, MIN_SKIPS, tasteFrom } from "../pick/taste.js";
import type { Llm } from "../llm/llm.js";

export interface PickStepOptions {
  dryRun: boolean;
  /** Lower than the profile cap when the run's budget says so; never higher. */
  capOverride?: number;
  now?: Date;
  /** Quick model for her taste (jobs like the ones she skipped are dropped before a resume is written). */
  llm?: Llm;
}

/** Note on a job dropped because it looks like the ones she skipped (not one of her own skips). */
export const TASTE_NOTE = "looks like jobs you skipped";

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
  return store.all().filter((r) => r.history[0] && etDate(new Date(r.history[0].at)) === today).length;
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
  const taken: LedgerEntry[] = store.all().filter((r) => !(r.state === "skipped" && r.form?.closed)).map((r) => ({ id: r.id, company: r.job.company, title: r.job.title, url: r.job.url, appliedAt: r.history[0]?.at ?? "", source: "autoapply" as const }));
  const titleExclude = profile.feed.titleExclude.map((p) => new RegExp(p, "i"));
  const titleExcludeAlways = profile.feed.titleExcludeAlways.map((p) => new RegExp(p, "i"));
  // her taste: once she has skipped a few jobs, twice as many candidates are taken and the ones like her skips dropped
  const taste = tasteFrom(store.all());
  const learning = !!o.llm && taste.skipped.length >= MIN_SKIPS;
  const score = (j: FeedJob) => experienceScore(j.title, feed.desc[j.id] ?? "");
  const r = pick(feed.jobs, { kinds: profile.feed.kinds, maxAgeDays: profile.limits.maxAgeDays, room: learning ? room * 2 : room, known, ledger, extraApplied: [...applied, ...taken], titleExclude, titleExcludeAlways, perCompany: profile.limits.perCompany, companyCounts, score, now });
  const verdict = learning ? await judgeTaste(o.llm, taste, r.picked, feed.desc) : { drop: new Map<string, string>(), asked: false };
  if ("error" in verdict && verdict.error) log.warn("taste check failed: nothing dropped", { error: verdict.error });
  const dropped = r.picked.filter((j) => verdict.drop.has(j.id));
  const kept = r.picked.filter((j) => !verdict.drop.has(j.id)).slice(0, room);
  for (const j of dropped) log.info("taste: dropped", { id: j.id, title: j.title.slice(0, 70), why: verdict.drop.get(j.id) ?? "" });
  log.info("pick", { feed: feed.jobs.length, picked: kept.length, room, backlog, herSkips: taste.skipped.length, tasteDropped: dropped.length, ...r.reasons });
  if (!o.dryRun) {
    for (const j of kept) store.create(j, feed.desc[j.id] ?? "", now);
    // kept as skipped (never posted): not judged again, and the report can list them
    for (const j of dropped) if (!store.has(j.id)) store.move(store.create(j, feed.desc[j.id] ?? "", now), "skipped", `${TASTE_NOTE}: ${verdict.drop.get(j.id)}`.slice(0, 120), now);
  }
  else for (const j of kept) log.info("would pick", { id: j.id, posted: j.posted.slice(0, 10) });
  return kept.length;
}
