import { join } from "node:path";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";
import { etDate } from "../core/time.js";
import type { LedgerEntry } from "../core/types.js";
import { loadAppliedEnc, loadFeed } from "../pick/feed.js";
import { Ledger } from "../pick/ledger.js";
import { pick } from "../pick/pick.js";

export interface PickStepOptions {
  dryRun: boolean;
  /** Lower than the profile cap when the run's budget says so; never higher. */
  capOverride?: number;
  now?: Date;
}

export function pickedToday(store: JobStore, now = new Date()): number {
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
  const r = pick(feed.jobs, { kinds: profile.feed.kinds, maxAgeDays: profile.limits.maxAgeDays, room, known, ledger, extraApplied: applied, now });
  log.info("pick", { feed: feed.jobs.length, picked: r.picked.length, room, backlog, ...r.reasons });
  if (!o.dryRun) for (const j of r.picked) store.create(j, feed.desc[j.id] ?? "", now);
  else for (const j of r.picked) log.info("would pick", { id: j.id, posted: j.posted.slice(0, 10) });
  return r.picked.length;
}
