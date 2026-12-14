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

export const BATCH = 8;
/** Raised whenever the rules below change: waiting reviews judged by older rules are judged again (once). */
export const FIT_VERSION = 2;
/** Below this much posting text there is nothing to judge: the posting is kept but never sent by itself. */
export const THIN_CHARS = 300;
const HEAD_CHARS = 900;
const REQ_CHARS = 2600;
const SIGNAL_CHARS = 900;
const WHOLE_CHARS = HEAD_CHARS + REQ_CHARS + SIGNAL_CHARS;

export interface FitVerdict {
  ok: boolean;
  why: string;
  at: string;
  /** Rules version that gave this verdict. */
  v?: number;
  /** The posting had too little text to judge: kept for her to look at, never sent by itself. */
  thin?: boolean;
  /** Two readings disagreed (a borderline posting): kept for her to look at, never deleted and never sent by itself. */
  unsure?: boolean;
}

export interface FitCandidate {
  id: string;
  title: string;
  company: string;
  location: string;
  text: string;
}

// Where the requirements start. Postings often arrive as one long line, so this is searched in running text, not
// only in headings; a strong phrase wins over the first loose one.
const REQ_STRONG = /\b(?:minimum|required|basic|essential)\s+(?:qualifications?|requirements?|skills|experience)\b|\b(?:qualifications?|requirements?)\s*:|\bwhat (?:you.?ll|you will|you) (?:need|bring)\b|\bmust.?haves?\b|\bwhat we.?re looking for\b|\bwho you are\b|\babout you\b|\byou have\b/i;
const REQ_LOOSE = /\b(?:qualifications?|requirements?|ideal candidate|skills (?:and|&) experience|experience (?:and|&) skills)\b/i;
// Sentences that decide a verdict wherever they stand: years, clearance, citizenship, language, place of work, management.
const SIGNAL = /\b\d{1,2}\s*\+?\s*(?:(?:-|–|to)\s*\d{1,2}\s*\+?\s*)?(?:or more\s+)?(?:years?|yrs)\b|clearance|ts\/sci|top secret|public trust|citizen|sponsor|bilingual|fluen|proficien\w* in (?!the\b)|\blanguages?\s*:|on-?site|hybrid|in[- ]office|relocat|time ?zone|\bCET\b|must (?:reside|live|be (?:located|based))|based in|\blocation\s*:|direct reports|people manage|managing (?:a )?teams?|certification (?:is )?required|must (?:have|possess|hold)/i;

function at(d: string, re: RegExp, from: number): number {
  const m = re.exec(d.slice(from));
  return m ? from + m.index : -1;
}

/**
 * What the model reads of a posting. A short posting is read whole. Of a long one: its opening (what the job is),
 * the requirements part, and every other sentence that states years, clearance, citizenship, language, place of work
 * or management, wherever it stands. (Review 2026-12-14: the first version read 1,400 characters from the first line
 * that held a word like "experience"; minimum qualifications, "Location: Hannover - Germany", "Languages: Russian"
 * and "5+ years of management experience" were outside it in 180 of 189 postings.)
 */
export function requirementsOf(desc: string): string {
  const d = desc.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim();
  if (d.length <= WHOLE_CHARS) return d;
  const head = d.slice(0, HEAD_CHARS);
  let from = at(d, REQ_STRONG, 300);
  if (from < 0) from = at(d, REQ_LOOSE, 300);
  if (from < 0) from = Math.floor(d.length / 3);
  from = Math.max(from, HEAD_CHARS);
  const req = d.slice(from, from + REQ_CHARS);
  const rest = `${d.slice(HEAD_CHARS, from)}\n${d.slice(from + REQ_CHARS)}`;
  const seen = new Set<string>();
  let signals = "";
  for (const s of rest.split(/\n|(?<=[.;!?•·])\s+/)) {
    const t = s.trim().slice(0, 220);
    if (t.length < 12 || !SIGNAL.test(t) || seen.has(t)) continue;
    seen.add(t);
    if (signals.length + t.length > SIGNAL_CHARS) break;
    signals += `${t}\n`;
  }
  return [head, "…", req, ...(signals ? ["… (other lines of the posting)", signals.trim()] : [])].join("\n");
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
    "Postings she chose to apply to herself:",
    ex(t.sent),
    "",
    "Say FIT only when a hiring manager would see her as a realistic candidate AND the work is the kind she wants:",
    "software QA / test automation / SDET / manual or functional testing of software, web, mobile, API or data, and AI evaluation or AI testing work.",
    "She lives in North Carolina, USA (Eastern time) and works in English: a remote job open to the US, an office anywhere in the US, and any US working hours are fine.",
    "Say NO when any of these holds:",
    "- the core work is testing physical things: vehicles, autonomous vehicles, aircraft, robots, embedded/firmware, electronics, hardware, chips, medical devices, manufacturing, construction/MEP, labs;",
    "- the posting REQUIRES hands-on experience in a domain or tool she does not have (e.g. '5+ years of vehicle testing', 'HIL/SIL', 'GxP/CSV validation', 'PLC', '7 years of LoadRunner', games QA, healthcare claims processing), not just 'nice to have';",
    "- the job is testing or configuring one enterprise platform and asks for experience with it: SAP, Salesforce, ServiceNow, Workday, Epic, Guidewire, Pega, Appian, Microsoft Dynamics, Medidata and the like;",
    "- the job is mainly something else: people manager / head / director, business or data analyst, product or project manager, developer or platform/infrastructure engineer with a little testing, sysadmin, IT support, sales, quality auditor (ISO, manufacturing QA), call-center QA, penetration testing / red team, content review, data labeling, broadcast or operations monitoring;",
    "- it REQUIRES years of people-management experience (e.g. '5+ years of management experience'). Mentoring, or leading a small QA team hands-on, is fine;",
    "- it requires an ACTIVE security clearance now (Secret, Top Secret, TS/SCI). She is a US citizen without a clearance: citizenship, Public Trust or 'able to obtain a clearance' are fine;",
    "- the required minimum is 10 or more years (she has 7+; 8 or 9 years is fine);",
    "- the job is outside the United States: an office in another country, or remote but tied to another country or to European/Asian working hours. 'Remote worldwide' and US + Canada are fine;",
    "- the posting's text says applicants must live in named US states and North Carolina is not among them (e.g. 'work from home from Florida'). A location label alone ('Remote, Wisconsin', 'GA - Remote') is not such a rule, and a hybrid or on-site office in another US state is fine: she can relocate;",
    "- it requires a language other than English (e.g. 'Languages: Russian and English', bilingual French);",
    "- it clearly matches the kind of postings she skipped.",
    "Decide only from what the posting says, and read all of it: a requirement counts wherever it stands, also under '(other lines of the posting)'.",
    "Something listed under preferred / nice to have / bonus / a plus never makes a NO, and neither does 'familiarity with', 'knowledge of' or 'interest in' an industry (Web3, healthcare, insurance, fintech): only required hands-on experience does.",
    "Never guess ('likely', 'probably'): when the posting does not say, it is FIT. Every NO must rest on words of the posting, given in \"quote\".",
    "A plain software QA/test posting is FIT even if it shares a word with a skipped one. Senior, lead and staff titles are fine when the work is hands-on software testing.",
    "Mobile, web, desktop, API, data/ETL, accessibility, performance and manual testing of software are all her kind of work. A general-purpose test tool or language she can pick up (C#, Cypress, UFT, k6, JMeter, Quality Center/ALM, TestRail) is not a missing domain.",
    "Her resume shows web, mobile (iOS/Android), API and database testing. Judge the job itself, not the company's product: software QA at a hardware or medical company is FIT unless the job tests the physical product.",
    "",
    "POSTINGS:",
    ...cs.map((c) => `=== [${c.id}] ${c.title} · ${c.company} · ${c.location}\n${c.text}`),
    "",
    'Answer with JSON only: {"verdicts":[{"id":"<posting id>","quote":"<for a NO: the words of the posting that rule it out, at most 15 words; for a FIT: empty>","fit":true|false,"why":"<at most 14 words>"}]} with one entry per posting.',
  ].join("\n");
}

/** Resume summary + skills: the part of her base resume before the first job. */
export function backgroundOf(baseResume: string): string {
  const cut = baseResume.search(/\n[^\n]+,\s*[^\n]+,\s*[A-Z][a-z]{2} \d{4} to /);
  return (cut > 0 ? baseResume.slice(0, cut) : baseResume.slice(0, 1500)).slice(0, 1800);
}

/**
 * Judge postings in batches. Returns a verdict per id the model answered. Ids it left out and batches that failed
 * are asked once more; what is still missing has no verdict (the caller decides: picking keeps those postings,
 * automatic sending does not send them). A posting with almost no text is not asked about: it is kept, marked thin.
 * With `twice`, every posting is read a second time and a disagreement makes it "unsure".
 */
export async function judgeFit(llm: Llm | undefined, background: string, t: Taste, cs: FitCandidate[], tier: Tier = "write", now = new Date(), o: { twice?: boolean } = {}): Promise<{ verdicts: Map<string, FitVerdict>; errors: string[] }> {
  const verdicts = new Map<string, FitVerdict>();
  let errors: string[] = [];
  if (!llm || !cs.length) return { verdicts, errors };
  const at = now.toISOString();
  for (const c of cs) if (c.text.length < THIN_CHARS) verdicts.set(c.id, { ok: true, why: "posting text too short to judge", at, v: FIT_VERSION, thin: true });
  const ask = async (todo: FitCandidate[], verdicts: Map<string, FitVerdict>) => {
    for (let i = 0; i < todo.length; i += BATCH) {
      const batch = todo.slice(i, i + BATCH);
      const ids = new Set(batch.map((c) => c.id));
      try {
        const a = await json<{ verdicts?: { id?: unknown; fit?: unknown; why?: unknown; quote?: unknown }[] }>(llm, fitPrompt(background, t, batch), tier);
        for (const v of a.verdicts ?? []) {
          if (typeof v.id !== "string" || !ids.has(v.id) || typeof v.fit !== "boolean") continue;
          // the posting's own words behind a NO are kept with the reason, so every rejection can be checked later
          const quote = !v.fit && typeof v.quote === "string" && v.quote.trim() ? ` ("${v.quote.trim().slice(0, 110)}")` : "";
          verdicts.set(v.id, { ok: v.fit, why: `${String(v.why ?? "").slice(0, 120)}${quote}`, at, v: FIT_VERSION });
        }
      } catch (e) {
        errors.push((e as Error).message.slice(0, 120));
      }
    }
  };
  const missing = () => cs.filter((c) => !verdicts.has(c.id));
  await ask(missing(), verdicts);
  if (missing().length) {
    errors = [];
    await ask(missing(), verdicts);
  }
  // Second reading (review 2026-12-14: about 1 posting in 20 is borderline and got a different verdict from one
  // rehearsal to the next). The same postings are read again in another order; where the two readings disagree the
  // posting is "unsure": she sees it, and it is neither deleted nor sent by itself. A failed second reading changes nothing.
  if (o.twice) {
    const again = new Map<string, FitVerdict>();
    const kept = errors;
    await ask(cs.filter((c) => verdicts.has(c.id) && !verdicts.get(c.id)!.thin).reverse(), again);
    errors = kept;
    for (const [id, b] of again) {
      const a = verdicts.get(id)!;
      if (a.ok === b.ok) continue;
      const no = a.ok ? b : a;
      verdicts.set(id, { ok: true, why: `borderline: ${no.why}`.slice(0, 240), at, v: FIT_VERSION, unsure: true });
    }
  }
  return { verdicts, errors };
}

export const FIT_NOTE = "does not fit your background";

/** Was this job judged by the current rules? (Older verdicts are judged again.) */
export function judged(r: JobRecord): boolean {
  return !!r.fit && r.fit.v === FIT_VERSION;
}
