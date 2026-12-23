import type { FeedJob, LedgerEntry } from "../core/types.js";
import { ageDays } from "../core/time.js";
import type { Ledger } from "./ledger.js";
import { normCompany } from "./normalize.js";

export interface PickOptions {
  kinds: readonly string[];
  maxAgeDays: number;
  /** How many more jobs may be picked today. */
  room: number;
  /** Ids already known to the engine (any state). */
  known: ReadonlySet<string>;
  ledger: Ledger;
  extraApplied: LedgerEntry[];
  /** Titles never picked (another profession sharing a word with hers). */
  titleExclude?: readonly RegExp[];
  /** Titles never picked even when they say QA/test. */
  titleExcludeAlways?: readonly RegExp[];
  /** Max jobs per company (normalized name) counting `companyCounts`; 0 / undefined = no limit. */
  perCompany?: number;
  /** Jobs per company already taken or applied to in the company window (profile limits.perCompanyDays). */
  companyCounts?: ReadonlyMap<string, number>;
  /** Lower = asks for less experience: of one company's fitting openings the lowest is taken (her rule 2026-12-13). */
  score?: (j: FeedJob) => number;
  now?: Date;
}

/** Titles that are plainly software testing: the "other profession" list never drops these. */
const QA_TITLE = /\b(qa|sdet|qe|quality (assurance|engineer\w*)|test(er|ing)?|in test|automation)\b/i;

/** "QA Engineer, Tax Platform" is her job; "Tax Specialist - AI Evaluator" is not. */
export function otherProfession(title: string, exclude: readonly RegExp[] | undefined, always?: readonly RegExp[]): boolean {
  if (always?.some((re) => re.test(title))) return true;
  return !QA_TITLE.test(title) && !!exclude?.some((re) => re.test(title));
}

export interface PickResult {
  picked: FeedJob[];
  reasons: Record<string, number>;
}

/** Remote / Raleigh tier: job-radar marks Raleigh-area postings with why "Raleigh area". */
function isRaleigh(j: FeedJob): boolean {
  return /raleigh/i.test(j.why);
}

/** Office in another state: she would have to relocate, so these come last (job-radar kind "move"). */
function isMove(j: FeedJob): boolean {
  return j.kind === "move";
}

/** Remote is not certain (job-radar kind "check"): taken, but after every posting that is surely remote or in the
 *  Raleigh area (Crystal 2026-12-23: apply anyway, remote stays the priority). */
function isUnsure(j: FeedJob): boolean {
  return j.kind === "check";
}

/**
 * Order: postings up to 30 days old first (remote, then Raleigh area), then 31-45 days (remote, then Raleigh),
 * then postings whose remote status is not certain, and offices in other states (relocation) after all of those;
 * newest first inside each tier.
 */
export function rank(jobs: FeedJob[], now = new Date()): FeedJob[] {
  const tier = (j: FeedJob) => (isMove(j) ? 8 : 0) + (isUnsure(j) ? 4 : 0) + (ageDays(j.posted, now) > 30 ? 2 : 0) + (isRaleigh(j) ? 1 : 0);
  return [...jobs].sort((a, b) => tier(a) - tier(b) || Date.parse(b.posted) - Date.parse(a.posted));
}

export function eligible(j: FeedJob, o: PickOptions): string | null {
  const now = o.now ?? new Date();
  if (o.known.has(j.id)) return "known";
  if (otherProfession(j.title, o.titleExclude, o.titleExcludeAlways)) return "other profession";
  if (o.perCompany && (o.companyCounts?.get(normCompany(j.company)) ?? 0) >= o.perCompany) return "company limit";
  if (j.kind === "platform") {
    if (!j.direct_link || !j.link_ats) return "platform without company link";
    if (j.loc !== "ok") return "platform location unsure";
  } else if (!o.kinds.includes(j.kind)) return `kind ${j.kind}`;
  if (j.stale) return "unknown age";
  if (ageDays(j.posted, now) > o.maxAgeDays) return "too old";
  if (/linkedin\.com|indeed\.com/i.test(j.url)) return "platform apply link";
  const d = o.ledger.check(j, o.extraApplied);
  if (d === "duplicate") return "already applied";
  if (d === "uncertain") return "maybe applied";
  return null;
}

export function pick(jobs: FeedJob[], o: PickOptions): PickResult {
  const reasons: Record<string, number> = {};
  const picked: FeedJob[] = [];
  const seen: LedgerEntry[] = [];
  const counts = new Map(o.companyCounts ?? []);
  const ranked = rank(jobs, o.now);
  const byCompany = new Map<string, FeedJob[]>();
  for (const j of ranked) byCompany.set(normCompany(j.company), [...(byCompany.get(normCompany(j.company)) ?? []), j]);
  const ids = new Set<string>();
  for (const j0 of ranked) {
    if (ids.has(j0.id)) continue;
    const opts = { ...o, extraApplied: [...o.extraApplied, ...seen], companyCounts: counts };
    const why = eligible(j0, opts);
    if (why) {
      reasons[why] = (reasons[why] ?? 0) + 1;
      continue;
    }
    if (picked.length >= o.room) {
      reasons["daily cap"] = (reasons["daily cap"] ?? 0) + 1;
      continue;
    }
    // the company's opening that asks for the fewest years (never one that would mean relocating instead of not)
    let j = j0;
    if (o.score) {
      const others = (byCompany.get(normCompany(j0.company)) ?? []).filter((x) => x !== j0 && !ids.has(x.id) && (!isMove(x) || isMove(j0)) && !eligible(x, opts));
      for (const x of others) if (o.score(x) < o.score(j)) j = x;
      if (j !== j0) reasons["fewer years at the same company"] = (reasons["fewer years at the same company"] ?? 0) + 1;
    }
    ids.add(j.id);
    picked.push(j);
    counts.set(normCompany(j.company), (counts.get(normCompany(j.company)) ?? 0) + 1);
    // the same role posted twice in one feed (two boards) must not be picked twice
    seen.push({ id: j.id, company: j.company, title: j.title, url: j.url, appliedAt: "", source: "autoapply" });
  }
  return { picked, reasons };
}
