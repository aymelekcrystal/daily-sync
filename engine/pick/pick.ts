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
  /** Max jobs per company (normalized name) counting `companyCounts`; 0 / undefined = no limit. */
  perCompany?: number;
  /** Jobs per company the engine already took in the last 30 days. */
  companyCounts?: ReadonlyMap<string, number>;
  now?: Date;
}

/** Titles that are plainly software testing: the "other profession" list never drops these. */
const QA_TITLE = /\b(qa|sdet|qe|quality (assurance|engineer\w*)|test(er|ing)?|in test|automation)\b/i;

/** "QA Engineer, Tax Platform" is her job; "Tax Specialist - AI Evaluator" is not. */
export function otherProfession(title: string, exclude: readonly RegExp[] | undefined): boolean {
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

/**
 * Order: postings up to 30 days old first (remote, then Raleigh area), then 31-45 days (remote, then Raleigh),
 * and offices in other states (relocation) after all of those; newest first inside each tier.
 */
export function rank(jobs: FeedJob[], now = new Date()): FeedJob[] {
  const tier = (j: FeedJob) => (isMove(j) ? 4 : 0) + (ageDays(j.posted, now) > 30 ? 2 : 0) + (isRaleigh(j) ? 1 : 0);
  return [...jobs].sort((a, b) => tier(a) - tier(b) || Date.parse(b.posted) - Date.parse(a.posted));
}

export function eligible(j: FeedJob, o: PickOptions): string | null {
  const now = o.now ?? new Date();
  if (o.known.has(j.id)) return "known";
  if (otherProfession(j.title, o.titleExclude)) return "other profession";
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
  for (const j of rank(jobs, o.now)) {
    const why = eligible(j, { ...o, extraApplied: [...o.extraApplied, ...seen], companyCounts: counts });
    if (why) {
      reasons[why] = (reasons[why] ?? 0) + 1;
      continue;
    }
    if (picked.length >= o.room) {
      reasons["daily cap"] = (reasons["daily cap"] ?? 0) + 1;
      continue;
    }
    picked.push(j);
    counts.set(normCompany(j.company), (counts.get(normCompany(j.company)) ?? 0) + 1);
    // the same role posted twice in one feed (two boards) must not be picked twice
    seen.push({ id: j.id, company: j.company, title: j.title, url: j.url, appliedAt: "", source: "autoapply" });
  }
  return { picked, reasons };
}
