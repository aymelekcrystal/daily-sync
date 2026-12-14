/**
 * Her taste, learned from her own Atla presses (Crystal 2026-12-13: "does it learn from what I skip?"): the jobs she
 * skipped and the ones she sent are examples for the fit check (fit.ts) that runs before any resume is written.
 */
import type { JobRecord } from "../core/types.js";

const MAX_EXAMPLES = 40;

export interface TasteExample {
  title: string;
  company: string;
  gist: string;
}

export interface Taste {
  skipped: TasteExample[];
  sent: TasteExample[];
}

/** Her own skips: Atla, or her ❌ reaction. Closed postings, duplicates and automatic drops do not count. */
export function herSkip(r: JobRecord): boolean {
  if (r.state !== "skipped") return false;
  const note = r.history.at(-1)?.note ?? "";
  return note === "Atla" || note === "skipped by her";
}

function gist(text: string, n = 300): string {
  return text.replace(/\s+/g, " ").trim().slice(0, n);
}

const example = (r: JobRecord): TasteExample => ({ title: r.job.title, company: r.job.company, gist: gist(r.description) });

export function tasteFrom(records: JobRecord[]): Taste {
  const newest = (a: JobRecord, b: JobRecord) => (b.history.at(-1)?.at ?? "").localeCompare(a.history.at(-1)?.at ?? "");
  const skipped = records.filter(herSkip).sort(newest).slice(0, MAX_EXAMPLES).map(example);
  const sent = records.filter((r) => r.state === "submitted").sort(newest).slice(0, MAX_EXAMPLES).map(example);
  return { skipped, sent };
}
