/**
 * Her taste, learned from her own Atla presses (Crystal 2026-12-13: "does it learn from what I skip?").
 * Before any resume is written, new candidates are compared with the jobs she skipped and the ones she sent; a
 * candidate is dropped only when the model is sure she would skip it. Nothing is dropped until she has skipped a
 * few jobs, and any error keeps every candidate (a good posting is never lost to a failed call).
 */
import type { JobRecord, FeedJob } from "../core/types.js";
import { json, type Llm } from "../llm/llm.js";

/** Below this many of her own skips there is not enough to learn from. */
export const MIN_SKIPS = 3;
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

export interface TasteVerdict {
  /** Candidate ids she would skip, with the model's short reason. */
  drop: Map<string, string>;
}

export function tastePrompt(t: Taste, candidates: { id: string; title: string; company: string; gist: string }[]): string {
  const list = (xs: TasteExample[]) => xs.map((x) => `- ${x.title} · ${x.company} · ${x.gist}`).join("\n") || "(none yet)";
  return [
    "A QA engineer reviews job postings a system picked for her. She pressed SKIP on postings outside her interests and sent applications to others.",
    "",
    "Postings she SKIPPED:",
    list(t.skipped),
    "",
    "Postings she APPLIED to:",
    list(t.sent),
    "",
    "New candidates:",
    ...candidates.map((c) => `[${c.id}] ${c.title} · ${c.company} · ${c.gist}`),
    "",
    "For each candidate, decide whether she would skip it for the SAME kind of reason as her skipped postings (field, domain, type of work).",
    "Mark a candidate only when you are sure: it clearly matches a pattern in her skips and does not look like the postings she applied to.",
    "A plain QA/test/SDET posting that only shares a word with a skipped one is NOT sure. When in doubt, do not mark it.",
    'Answer with JSON only: {"skip":[{"id":"<candidate id>","why":"<at most 12 words>"}]} (an empty list is fine).',
  ].join("\n");
}

/** One quick-model call for all candidates. Fewer than MIN_SKIPS skips, or any error: nothing is dropped. */
export async function judgeTaste(llm: Llm | undefined, t: Taste, jobs: FeedJob[], desc: Record<string, string>): Promise<TasteVerdict & { asked: boolean; error?: string }> {
  const drop = new Map<string, string>();
  if (!llm || t.skipped.length < MIN_SKIPS || !jobs.length) return { drop, asked: false };
  const candidates = jobs.map((j) => ({ id: j.id, title: j.title, company: j.company, gist: gist(desc[j.id] ?? "") }));
  try {
    const a = await json<{ skip?: { id?: unknown; why?: unknown }[] }>(llm, tastePrompt(t, candidates), "quick");
    const ids = new Set(jobs.map((j) => j.id));
    for (const s of a.skip ?? []) if (typeof s.id === "string" && ids.has(s.id)) drop.set(s.id, String(s.why ?? "").slice(0, 100));
    return { drop, asked: true };
  } catch (e) {
    return { drop: new Map(), asked: true, error: (e as Error).message.slice(0, 120) };
  }
}
