/**
 * Does the posting fit her background? (Crystal 2026-12-14: "it still finds jobs that don't fit my background and
 * fills applications for nothing", e.g. "Senior Systems Test Engineer" at AeroVect: a self-driving vehicle test role
 * asking for 5+ years of vehicle / embedded / robotics testing. Title rules cannot see that; the posting's
 * requirements can.)
 *
 * One model call per batch of postings reads her resume summary, the requirements part of each posting, and her own
 * skips and sends, and says fit or not. Picking keeps a posting when the call fails (a good posting is never lost to
 * an error); automatic sending needs a "fit" verdict (fail-closed).
 */
import type { JobRecord } from "../core/types.js";
import { json, type Llm, type Tier } from "../llm/llm.js";
import type { Taste, TasteExample } from "./taste.js";

export const BATCH = 10;
const REQ_CHARS = 1400;

export interface FitVerdict {
  ok: boolean;
  why: string;
  at: string;
}

export interface FitCandidate {
  id: string;
  title: string;
  company: string;
  location: string;
  text: string;
}

const HEAD = /^(?:#+\s*)?[^\n]{0,60}\b(requirements?|qualifications?|you have|you bring|what you.?ll need|what we.?re looking for|must.?haves?|skills|experience|about you|who you are|ideal candidate)\b[^\n]{0,40}$/im;

/** The requirements part of a posting (where the years and domain are), else what follows the company intro. */
export function requirementsOf(desc: string, n = REQ_CHARS): string {
  const d = desc.replace(/\r/g, "");
  const m = HEAD.exec(d);
  const from = m ? m.index : Math.min(d.length, Math.floor(d.length / 3));
  const req = d.slice(from, from + n);
  // the role summary (first lines after the intro) says what the job IS; keep a little of it too
  const intro = d.slice(0, 500);
  return `${intro}\n…\n${req}`.replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim();
}

export function candidateOf(j: { id: string; title: string; company: string; location?: string }, desc: string): FitCandidate {
  return { id: j.id, title: j.title, company: j.company, location: j.location ?? "", text: requirementsOf(desc) };
}

const ex = (xs: TasteExample[]) => xs.slice(0, 25).map((x) => `- ${x.title} · ${x.company}`).join("\n") || "(none yet)";

export function fitPrompt(background: string, t: Taste, cs: FitCandidate[]): string {
  return [
    "You screen job postings for one job seeker before a tailored resume is written and the application is sent.",
    "",
    "HER BACKGROUND (resume summary and skills):",
    background.trim(),
    "",
    "Postings she SKIPPED herself (not interested):",
    ex(t.skipped),
    "",
    "Postings she APPLIED to herself:",
    ex(t.sent),
    "",
    "Say FIT only when a hiring manager would see her as a realistic candidate AND the work is the kind she wants:",
    "software QA / test automation / SDET / manual or functional testing of software, web, mobile, API or data, and AI evaluation or AI testing work.",
    "Say NO when any of these holds:",
    "- the core work is testing physical things: vehicles, autonomous vehicles, aircraft, robots, embedded/firmware, electronics, hardware, chips, medical devices, manufacturing, construction/MEP, labs;",
    "- the posting REQUIRES hands-on experience in a domain or tool she does not have (e.g. '5+ years of vehicle testing', 'HIL/SIL', 'GxP/CSV validation', 'SAP/Salesforce/Guidewire testing expert', 'PLC'), not just 'nice to have';",
    "- the job is mainly something else: people manager / head / director, business or data analyst, product or project manager, developer with a little testing, sysadmin, IT support, sales, quality auditor (ISO, manufacturing QA), call-center QA;",
    "- it requires an ACTIVE security clearance now (Secret, Top Secret, TS/SCI). She is a US citizen without a clearance: citizenship, Public Trust or 'able to obtain a clearance' are fine;",
    "- the required minimum is 10 or more years (she has 7+; 8 or 9 years is fine);",
    "- it clearly matches the kind of postings she skipped.",
    "Decide only from what the posting says. Never guess ('likely', 'probably'): when the posting does not say, it is FIT.",
    "A plain software QA/test posting is FIT even if it shares a word with a skipped one. Senior titles are fine when the work is software testing.",
    "Mobile, web, desktop, API, data/ETL, accessibility, performance and manual testing of software are all her kind of work; a domain or tool listed as preferred / nice to have is fine.",
    "Her resume shows web, mobile (iOS/Android), API and database testing. Judge the job itself, not the company's product: software QA at a hardware or medical company is FIT unless the job tests the physical product.",
    "",
    "POSTINGS:",
    ...cs.map((c) => `=== [${c.id}] ${c.title} · ${c.company} · ${c.location}\n${c.text}`),
    "",
    'Answer with JSON only: {"verdicts":[{"id":"<posting id>","fit":true|false,"why":"<at most 14 words>"}]} with one entry per posting.',
  ].join("\n");
}

/** Resume summary + skills: the part of her base resume before the first job. */
export function backgroundOf(baseResume: string): string {
  const cut = baseResume.search(/\n[^\n]+,\s*[^\n]+,\s*[A-Z][a-z]{2} \d{4} to /);
  return (cut > 0 ? baseResume.slice(0, cut) : baseResume.slice(0, 1500)).slice(0, 1800);
}

/**
 * Judge postings in batches. Returns a verdict per id the model answered; ids it skipped or batches that failed are
 * missing (the caller decides: picking keeps them, automatic sending does not send them).
 */
export async function judgeFit(llm: Llm | undefined, background: string, t: Taste, cs: FitCandidate[], tier: Tier = "write", now = new Date()): Promise<{ verdicts: Map<string, FitVerdict>; errors: string[] }> {
  const verdicts = new Map<string, FitVerdict>();
  const errors: string[] = [];
  if (!llm || !cs.length) return { verdicts, errors };
  for (let i = 0; i < cs.length; i += BATCH) {
    const batch = cs.slice(i, i + BATCH);
    const ids = new Set(batch.map((c) => c.id));
    try {
      const a = await json<{ verdicts?: { id?: unknown; fit?: unknown; why?: unknown }[] }>(llm, fitPrompt(background, t, batch), tier);
      for (const v of a.verdicts ?? []) {
        if (typeof v.id !== "string" || !ids.has(v.id) || typeof v.fit !== "boolean") continue;
        verdicts.set(v.id, { ok: v.fit, why: String(v.why ?? "").slice(0, 120), at: now.toISOString() });
      }
    } catch (e) {
      errors.push((e as Error).message.slice(0, 120));
    }
  }
  return { verdicts, errors };
}

export const FIT_NOTE = "does not fit your background";

/** Waiting reviews and picked jobs that were never judged (posted before the check existed). */
export function unjudged(records: JobRecord[]): JobRecord[] {
  return records.filter((r) => !r.fit);
}

