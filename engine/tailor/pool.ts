/**
 * Pool mode (her decision, 2026-12-23): the resume is fixed and honest. Per posting one model call picks and orders
 * bullets from the pool she approved (profile/bullet_pool.yaml) and writes the 3 sentence summary. Nothing else is
 * written by a model: bullets are never reworded, job titles and dates are her real ones, skills are her own lines
 * with the posting's terms moved to the front. A bullet whose "needs" tool the posting names goes first under
 * Teladoc (her rule: a required tool that is only in her Skills is shown at the top of the current job).
 */
import { parse } from "yaml";
import { json, RateLimited, type Llm } from "../llm/llm.js";
import { log } from "../core/log.js";
import { SUMRULE } from "./prompt-texts.js";
import { atsSafe, covers, LETTER_RE, norm } from "./text.js";
import type { Learned, FinalResume } from "./session.js";
import type { Resume } from "./resume.js";
import { buildFittedPdf, pdfBytes, type Header } from "./pdf.js";
import { checkPdf } from "./pdfcheck.js";

export interface PoolBullet {
  id: string;
  company: string;
  text: string;
  /** Used only when the posting names one of these; then first under Teladoc. */
  needs?: string[];
  /** false = written but not approved by her: never used. */
  approved?: boolean;
}

export interface Pool {
  /** The line under her name on every resume, never the posting's title (her rule, 2026-12-26). */
  headline: string;
  summary: string;
  skills: string[];
  extraSkills: Record<number, string[]>;
  counts: Record<string, [number, number]>;
  bullets: PoolBullet[];
}

export function parsePool(text: string): Pool {
  const y = parse(text) as Partial<Pool>;
  if (!y?.summary?.includes("{title}") || !Array.isArray(y.skills) || !Array.isArray(y.bullets) || !y.counts) throw new Error("bullet_pool.yaml is missing summary, skills, counts or bullets");
  const ids = new Set<string>();
  for (const b of y.bullets) {
    if (!b?.id || !b.company || !b.text) throw new Error("bullet_pool.yaml has a bullet without id, company or text");
    if (ids.has(b.id)) throw new Error(`bullet_pool.yaml repeats id ${b.id}`);
    ids.add(b.id);
  }
  return { headline: String(y.headline || "QA Automation Engineer").trim(), summary: y.summary, skills: y.skills.map(String), extraSkills: y.extraSkills ?? {}, counts: y.counts, bullets: y.bullets };
}

/** Whole-word, case-insensitive: "Java" does not match "JavaScript", "AWS" does not match "laws". */
export function names(jd: string, term: string): boolean {
  const esc = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Za-z0-9])${esc}(?![A-Za-z0-9])`, "i").test(jd);
}

const REQ_HEAD = /\b(requirements?|qualifications?|what you('| wi)?ll (bring|need)|what you (bring|need|have)|you have|you bring|must haves?|skills|preferred|nice to have|bonus points|about you|who you are)\b/i;
const END_HEAD = /\b(benefits|perks|compensation|salary|pay range|what we offer|why join|about (us|the company)|equal (employment )?opportunity|eeo|privacy|accommodation)\b/i;
const HIRING_LINE = /\b(candidates?|applicants?|hiring process|recruit\w*|interview\w*)\b/i;

/**
 * The part of the posting that says what the job needs: from the first requirements heading to the benefits or
 * legal text. Lines about the hiring process ("we use AI features to screen candidates") never count.
 * Without such a heading, the whole posting minus those lines.
 */
export function requirementsText(jd: string): string {
  const lines = String(jd || "").split(/\r?\n/);
  // a heading, not a requirement that happens to say "preferred" ("Experience using AI tools is preferred." as the
  // last bullet made everything above it, the real requirements, fall away): short, no bullet mark, no full stop
  const head = (l: string) => { const t = l.trim(); return t.length < 90 && !/^[-*•·–▪◦‣●○]|^\d+[.)]\s/.test(t) && !/[.;!]$/.test(t) && t.split(/\s+/).length <= 8; };
  const start = lines.findIndex((l) => head(l) && REQ_HEAD.test(l));
  const from = start >= 0 ? lines.slice(start) : lines;
  const end = from.findIndex((l, i) => i > 0 && l.trim().length < 90 && END_HEAD.test(l));
  // sentence by sentence: a posting written as one long line lost everything to one "candidates" in it
  return (end > 0 ? from.slice(0, end) : from).map((l) => l.split(/(?<=[.!?;])\s+/).filter((x) => !HIRING_LINE.test(x)).join(" ")).filter((l) => l.trim()).join("\n");
}

/** Bullets that may be used for this posting, per job of the base resume (same order as base.jobs). */
export function eligible(pool: Pool, base: Resume, jd: string): PoolBullet[][] {
  const req = requirementsText(jd);
  return base.jobs.map((j) => pool.bullets.filter((b) => norm(b.company) === norm(j.company) && b.approved !== false && (!b.needs?.length || b.needs.some((t) => names(req, t)))));
}

/** Code-only relevance: how many of her skill terms that the posting names a bullet shows. Ties keep pool order. */
function scoreOrder(list: PoolBullet[], jdTerms: string[]): PoolBullet[] {
  const sc = (b: PoolBullet) => jdTerms.filter((t) => covers(" " + norm(b.text) + " ", t)).length;
  return list
    .map((b, i) => ({ b, i, s: sc(b) }))
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .map((x) => x.b);
}

/** Skill lines with the posting's terms first; confirmed extra tools only when the posting names them. */
export function poolSkills(pool: Pool, jd: string): string[] {
  return pool.skills.map((line, i) => {
    const items = line
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    for (const x of pool.extraSkills[i] ?? []) if (names(jd, x) && !items.some((y) => norm(y) === norm(x))) items.push(x);
    const hit = items.filter((x) => names(jd, x));
    return [...hit, ...items.filter((x) => !hit.includes(x))].join(", ");
  });
}

/** Every term of her skills (and confirmed extras) that the posting names. */
function postingTerms(pool: Pool, jd: string): string[] {
  const all = [...pool.skills.flatMap((l) => l.split(",")), ...Object.values(pool.extraSkills).flat()].map((x) => x.trim()).filter(Boolean);
  return [...new Set(all.filter((x) => names(jd, x)))];
}

export function poolPrompt(pool: Pool, base: Resume, el: PoolBullet[][], title: string, jd: string, learn: Learned): string {
  const jobs = base.jobs
    .map((j, ji) => {
      const [lo, hi] = pool.counts[j.company] ?? [3, 4];
      return `JOB "${j.company}" (${j.title}): pick ${lo} to ${hi}.\n` + el[ji]!.map((b) => `${b.id}: ${b.text}`).join("\n");
    })
    .join("\n\n");
  const rules = learn.rules.length ? `\nHER PERSONAL RULES (override other style guidance):\n${learn.rules.map((r) => "- " + r).join("\n")}\n` : "";
  return `You prepare one resume for one job posting. The bullets below are her real, approved experience: you never change, merge or invent a bullet, you only choose and order them by id. Reply with JSON only.

TASK 1, REQUIREMENTS. List the posting's requirements: every required qualification and main responsibility, 6 to 14 short items in the posting's own words (no degrees, years, soft skills, benefits or location).

TASK 2, BULLETS. For each job pick the bullets that best show what this posting asks for: its required tools first, then its main responsibilities, then solid QA basics. Within a job put the most relevant bullet first. Prefer bullets that name tools or kinds of testing the posting names. Avoid two bullets in one job that say nearly the same thing. Choose so that at least 80% of the requirements are shown somewhere in the resume (a picked bullet, her skills lines below, or the summary). A requirement she has no bullet or skill for stays uncovered: never pretend.

HER SKILLS LINES (already on the resume): ${poolSkills(pool, jd).join(" | ")}

TASK 3, SUMMARY. ${SUMRULE}
Her experience for the summary is ONLY what the bullets above show. Never claim anything they do not show.
Title to use, exactly: "${title}".
${rules}
BULLETS BY JOB:
${jobs}

POSTING:
${jd.slice(0, 7000)}

Reply exactly: {"requirements":[{"item":string,"by":[bullet ids that show it, and/or "skills", "summary"; [] when nothing honestly shows it]}],"jobs":{${base.jobs.map((j) => `"${j.company}":[ids]`).join(",")}},"summary":string}`;
}

/** The model's picks made safe: only ids of that job, no repeats, within the counts, needs bullets first under Teladoc. */
export function settlePicks(pool: Pool, base: Resume, el: PoolBullet[][], jd: string, reply: unknown): PoolBullet[][] {
  const got = (reply && typeof reply === "object" ? (reply as { jobs?: Record<string, unknown> }).jobs : undefined) ?? {};
  const terms = postingTerms(pool, jd);
  return base.jobs.map((j, ji) => {
    const [lo, hi] = pool.counts[j.company] ?? [3, 4];
    const mine = el[ji]!;
    const byId = new Map(mine.map((b) => [b.id.toUpperCase(), b]));
    const raw = Object.entries(got).find(([k]) => norm(k) === norm(j.company))?.[1];
    const out: PoolBullet[] = [];
    for (const id of Array.isArray(raw) ? raw : []) {
      const b = byId.get(String(id).trim().toUpperCase());
      if (b && !out.includes(b)) out.push(b);
    }
    // fill up from the code ranking when the model picked too few (or gave nothing)
    for (const b of scoreOrder(
      mine.filter((b) => !b.needs?.length),
      terms,
    )) {
      if (out.length >= lo) break;
      if (!out.includes(b)) out.push(b);
    }
    // her rule: a tool the posting names that only her Skills show goes to the top of the current job
    if (ji === 0) {
      const need = mine.filter((b) => b.needs?.length);
      const rest = out.filter((b) => !need.includes(b));
      const top = need.slice(0, Math.min(3, hi - 1));
      return [...top, ...rest].slice(0, hi);
    }
    return out.slice(0, hi);
  });
}

const TOOLISH = (pool: Pool) =>
  [...pool.skills.slice(0, 3).flatMap((l) => l.split(",")), ...Object.values(pool.extraSkills).flat()].map((x) => x.trim()).filter((x) => x && !/^(CI\/CD|REST API|BDD|SQL)$/i.test(x));

// things a summary must never add by itself: a clearance, a certificate, a degree, a language, leading or training people
export const CLAIM_RE = /\b(clearance|certified|certifications?|credentials?|istqb|pmp|csm|\b(led|leads?|leading|headed|supervis\w+|mentor\w*) (a |the |an? )?(\w+ ){0,3}(testers?|engineers?|teams?|groups?|staff)|fluent|bilingual|native speaker|degree|bachelor'?s?|master'?s|phd|manag(ed|es|ing) (a |the )?(qa |test )?teams?|trains? (teams?|staff|engineers)|award(s|ed)?|patents?)\b/i;

// plain words any summary may use; every other word of four letters or more must stand in her own approved text
// (the pool's summary, bullets and skills) or in the title, so a field or a duty she never had cannot be added
const GLUE = new Set(("with years experience experienced across through including include includes focus focused focusing strong proven skilled adept background " +
  "track record building build builds built delivering deliver delivers delivered ensuring ensure ensures driving drive drives improving improve improves improved " +
  "designing design designs designed developing develop develops developed maintaining maintain maintains maintained creating create creates created executing execute " +
  "executes executed writing write writes written working work works worked using uses used applying apply applies applied bringing bring brings brought " +
  "supporting support supports supported collaborating collaborate collaborates collaborated partnering partner partners closely team teams cross functional " +
  "quality software testing test tests tested tester automation automated manual engineer engineering engineers analyst specialist developer product products " +
  "release releases reliable reliability scalable robust complex modern fast paced environment environments application applications system systems platform platforms " +
  "feature features coverage process processes practice practices best approach approaches hands that this these those their them they which while where when " +
  "from into over under both each also well able high highly early every within between before after than then have has having been being were will would " +
  "user users customer customers business stakeholders requirements standards goals needs delivery cycle lifecycle pipeline pipelines framework frameworks suite suites " +
  "functional regression integration performance exploratory mobile backend frontend front back data driven detail oriented comfortable known passionate committed " +
  "effective effectively efficient efficiently consistently successfully end ends solid deep broad wide range variety level levels critical thinking problem solving " +
  "communication skills ownership mindset results outcomes impact value plus more most " +
  "catch catches catching caught ship ships shipping shipped layer layers clear clearly plan plans planning careful carefully close collaboration collaborative " +
  "service services owner owners keep keeps keeping kept steady defect defects analysis early agile issue issues bugs find finds finding found identify " +
  "identifies identifying identified reduce reduces reducing reduced risk risks stable stability smooth confident confidence daily clean maintainable reusable " +
  "thorough thoroughly attention expertise knowledge understanding helping help helps helped making make makes made keeping turn turns turning into " +
  "code coverage stories story acceptance criteria sprint sprints scrum cycles " +
  // plain words of the trade that state no tool, field of business or rank (measured on 210 stored model summaries:
  // these alone sent most of them back to the fixed summary)
  "define defines defining evaluate evaluates evaluating evaluation assess assesses assessing assessment assurance case cases cause causes root contribute contributes " +
  "debug debugs debugging diagnose diagnoses document documents documenting documentation expand expands fix fixes handling handle handles investigate investigates " +
  "prepare prepares preparing procedure procedures project projects readiness reproducible required resolution solution solutions structured testability tied time " +
  "tool tools traceable translate translates triage triages troubleshoot troubleshoots unit verification verify verifies varied files logs configuration configurations " +
  "interface interfaces modular login database databases").split(/\s+/));
// small words of plain English (never a tool, a language or a count)
const SHORT = new Set(("a an the and or of to in on for with as at by is are was be it its this that from who she her has have had not no all any via per up out so than then " +
  "but can may will how what when where which while also both each such new own key well able high low top full part use used uses run runs ran set sets get gets day end " +
  "ui api apis qa ci cd sql bdd e2e web app apps bug fix fast lead team work works way ways").split(/\s+/));
// a count in words is a number too ("ten years of API testing")
export const NUMBER_WORD = /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|hundreds?|thousands?|millions?|dozens?|double|triple|twice|half)\b/i;
const stem = (w: string) => w.toLowerCase().replace(/(ing|ed|es|s|ion|ions|ly)$/i, "");
export function unknownWord(pool: Pool, title: string, v: string): string | undefined {
  const own = [pool.summary, ...pool.skills, ...Object.values(pool.extraSkills).flat(), ...pool.bullets.filter((b) => b.approved !== false).map((b) => b.text), title].join(" ");
  const known = new Set(own.split(/[^A-Za-z+#]+/).filter(Boolean).flatMap((w) => [w.toLowerCase(), stem(w)]));
  // every word, short ones too ("iOS", "sap", "dbt", "go", "php" came through as three-letter words)
  return v.split(/[^A-Za-z+#]+/).filter((w) => w.length >= 2).find((w) => !SHORT.has(w.toLowerCase()) && !GLUE.has(w.toLowerCase()) && !GLUE.has(stem(w)) && !known.has(w.toLowerCase()) && !known.has(stem(w)));
}

/** Summary from the model if it keeps the hard rules, else her fixed one. Returns [summary, why fixed was used]. */
export function settleSummary(pool: Pool, title: string, raw: unknown): [string, string] {
  const fixed = pool.summary.replace("{title}", title);
  let v = atsSafe(String(raw ?? "").replace(/\s*\n+\s*/g, " ")).replace(/^["']+|["']+$/g, "");
  if (!v) return [fixed, "no summary"];
  v = v.replace(/^.*?\bwith 7\+ years/i, `${title} with 7+ years`);
  const sentences = v.split(/(?<=\.)\s+/).filter(Boolean).length;
  const words = v.split(/\s+/).length;
  // any proper name inside a sentence is a tool, product or company the summary added by itself (her own tools are
  // named in the skills lines, never here): only the title's own words and a few plain abbreviations may stand
  const plain = new Set([...title.split(/[^A-Za-z0-9+#]+/), "QA", "API", "APIs", "UI", "UX", "CI", "CD", "SDLC", "STLC", "Agile", "I", "SQL", "REST", "BDD", "E2E", "AI", "AIs", ...pool.skills.slice(3).join(" ").split(/[^A-Za-z0-9+#]+/).filter((w) => /^[A-Z]{2,5}s?$/.test(w))].map((x) => x.toLowerCase()));
  const proper = v.replace(`${title} with 7+ years`, "").split(/(?<=\.)\s+/).flatMap((sn) => sn.split(/\s+/).slice(1)).flatMap((w) => w.split(/[/,()]+/)).map((w) => w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9+#]+$/g, "")).find((w) => /^[A-Z]/.test(w) && !plain.has(w.toLowerCase()));
  const tool = TOOLISH(pool).find((t) => names(v, t)) ?? proper;
  const why = !v.startsWith(`${title} with 7+ years`)
    ? "does not open with the title"
    : sentences < 2 || sentences > 4
      ? `${sentences} sentences`
      : words < 35 || words > 75
        ? `${words} words`
        : tool
          ? `names ${tool}`
          : LETTER_RE.test(v)
            ? "reads like a letter"
            : /\d/.test(v.replace("7+ years", "")) || NUMBER_WORD.test(v)
              ? "has a number"
              : CLAIM_RE.test(v)
                ? "claims something her resume does not state"
                : unknownWord(pool, title, v)
                  ? `uses a word her approved text does not have: ${unknownWord(pool, title, v)}`
                : "";
  return why ? [fixed, why] : [v, ""];
}

export interface Coverage {
  /** Share of the posting's requirements the resume shows, 0..100. */
  pct: number;
  missing: string[];
}

/** Coverage as the reply claims it, counting only bullets that really made it onto the page. */
export function settleCoverage(reply: unknown, used: Set<string>): Coverage | undefined {
  const reqs = reply && typeof reply === "object" ? (reply as { requirements?: unknown }).requirements : undefined;
  if (!Array.isArray(reqs) || !reqs.length) return undefined;
  const missing: string[] = [];
  let n = 0;
  for (const r of reqs as { item?: unknown; by?: unknown }[]) {
    const item = String(r?.item ?? "").trim();
    if (!item) continue;
    n++;
    const by = Array.isArray(r.by) ? r.by.map((x) => String(x).trim().toUpperCase()) : [];
    if (!by.some((x) => x === "SKILLS" || x === "SUMMARY" || used.has(x))) missing.push(item);
  }
  return n ? { pct: Math.round((100 * (n - missing.length)) / n), missing } : undefined;
}

export interface PoolInput {
  jd: string;
  title: string;
  company: string;
  base: Resume;
  pool: Pool;
  learn: Learned;
  header: Omit<Header, "title">;
  /** No model call: code order and her fixed summary (used while no model can be reached). */
  noModel?: boolean;
}

export interface PoolResult {
  resume: FinalResume;
  pdf: Uint8Array;
  problems: string[];
  modelCalls: number;
  picks: string[];
  summaryFallback: string;
  coverage?: Coverage;
}

/**
 * The version of the rules a pool resume was built under (headline words, summary gate). A waiting resume from an
 * older version is rebuilt before it can be sent: 2 = the headline holds plain role words only (2026-12-26),
 * 3 = the headline is her own fixed title, never the posting's (2026-12-26).
 */
export const POOL_RULES = 3;

export async function poolTailor(llm: Llm, inp: PoolInput): Promise<PoolResult> {
  const calls0 = llm.usage.calls;
  // her own title on every resume: the posting's title under her name reads as copied (her rule, 2026-12-26)
  const title = inp.pool.headline;
  const el = eligible(inp.pool, inp.base, inp.jd);
  let reply: { jobs?: unknown; summary?: unknown } | undefined;
  if (!inp.noModel)
    try {
      reply = await json<{ jobs?: unknown; summary?: unknown }>(llm, poolPrompt(inp.pool, inp.base, el, title, inp.jd, inp.learn), "write");
    } catch (e) {
      if (e instanceof RateLimited) throw e;
      log.warn("pool pick reply unreadable, code order used", { company: inp.company, reason: (e as Error).message.slice(0, 80) });
    }
  const picks = settlePicks(inp.pool, inp.base, el, inp.jd, reply);
  const [summary, why] = settleSummary(inp.pool, title, reply?.summary);
  if (why) log.info("fixed summary used", { company: inp.company, why });
  const resume: FinalResume = {
    summary,
    skills: poolSkills(inp.pool, inp.jd).map((s) => atsSafe(s)),
    jobs: inp.base.jobs.map((j, ji) => ({ company: j.company, title: atsSafe(j.title), dates: j.dates.replace(/\s+to\s+/i, " - "), bullets: picks[ji]!.map((b) => atsSafe(b.text)) })),
    bold: [],
    // bullets the posting's tools sit in are kept when the page has to shrink
    must: postingTerms(inp.pool, inp.jd),
  };
  const header: Header = { ...inp.header, title };
  const fitted = buildFittedPdf(resume, header);
  const pdf = pdfBytes(fitted.doc, { title: [header.name, title, inp.company].join(", "), subject: `Resume for ${title} at ${inp.company}`, author: header.name });
  const problems: string[] = [];
  const pc = await checkPdf(pdf, fitted.resume);
  if (pc.pages !== 1) problems.push(`PDF has ${pc.pages} pages`);
  if (pc.missing.length) problems.push(`PDF text check failed for ${pc.missing.length} line(s) (words merged or split)`);
  const onPage = new Set(picks.flatMap((list, ji) => list.filter((b) => fitted.resume.jobs[ji]?.bullets.includes(atsSafe(b.text))).map((b) => b.id.toUpperCase())));
  const coverage = settleCoverage(reply, onPage);
  return { resume: fitted.resume, pdf, problems, modelCalls: llm.usage.calls - calls0, picks: [...onPage], summaryFallback: why, coverage };
}
