/**
 * The tailoring flow (rules section 2), the same steps the Resume tailor page runs, without a browser:
 *   1. analysis (quick model) -> code filter
 *   2. fast path check (code only, her 80% rule) -> or bullets + summary (two writing calls, run together)
 *   3. skills in code
 *   4. repair rounds (at most 3) for whatever the code checks still flag; must haves, AI counts, Skills sync in code
 *   5. final gate: every code check + PDF read back (one page, words intact). Anything left -> "please check".
 * A rate limit error stops here and is thrown to the caller: the job stays "picked" for the next run.
 */
import { json, RateLimited, type Llm } from "../llm/llm.js";
import { log } from "../core/log.js";
import { analysisPrompt, bulletsPrompt, mergedPrompt, mustPrompt, polishPrompt, repairPrompt, summaryFixPrompt, summaryPrompt, WORDING_NOTE } from "./prompts.js";
import { Session, type Learned, type Pick, type RawAnalysis, type FinalResume } from "./session.js";
import type { BankBullet, Resume } from "./resume.js";
import { cleanTitle, fmtTitle } from "./text.js";
import { buildFittedPdf, pdfBytes, type Header } from "./pdf.js";
import { checkPdf } from "./pdfcheck.js";
import { fastPathWhy, type FixedSummaries } from "./fastpath.js";

export interface TailorInput {
  jd: string;
  company: string;
  title: string;
  base: Resume;
  learn: Learned;
  bank: BankBullet[];
  header: Omit<Header, "title">;
  /** Plan step on/off (rules 11.2); on since the 2026-12-08 side-by-side. */
  usePlan: boolean;
  /** Her two approved fixed summaries; fast path is off until she approves them. */
  fixedSummaries?: FixedSummaries;
  /** Per-run cap reached: use the fast path or stop with NeedsFull before any writing call. */
  onlyFast?: boolean;
  /** Bullets and summary in one writing call (method C, the default); off = two calls. */
  oneCall?: boolean;
  /** The posting analysis from an earlier run (saves the quick call); onAnalysis receives a fresh one to keep. */
  analysis?: unknown;
  onAnalysis?: (raw: RawAnalysis) => void;
}

/** The job needs full tailoring but this run has no writing calls left; it stays "picked". */
export class NeedsFull extends Error {
  constructor() {
    super("needs full tailoring");
    this.name = "NeedsFull";
  }
}

export interface TailorResult {
  session: Session;
  resume: FinalResume;
  pdf: Uint8Array;
  fastPath: boolean;
  /** Empty = every check passed. Otherwise the job goes to Slack as "please check", never sent silently. */
  problems: string[];
  modelCalls: number;
}

export async function tailor(llm: Llm, inp: TailorInput): Promise<TailorResult> {
  const calls0 = llm.usage.calls;
  const cached = inp.analysis as RawAnalysis | undefined;
  const raw = cached && Array.isArray(cached.must) ? structuredClone(cached) : await json<RawAnalysis>(llm, analysisPrompt(inp.jd, inp.company, inp.title), "quick");
  if (!raw || !Array.isArray(raw.must)) throw new Error("analysis came back without must-haves");
  if (raw !== cached) inp.onAnalysis?.(structuredClone(raw));
  // 2.3 the feed's title and company are known; the posting's own wording wins only when the feed has none
  // the role name only (3.12): the feed title carries locations, tags and second languages
  raw.title = cleanTitle(String(inp.title || raw.title || ""));
  raw.company = inp.company || raw.company;
  const A = Session.vetAnalysis(raw, inp.jd, inp.base, inp.learn);
  if (!A.title) throw new Error("posting has no job title");
  const s = new Session(inp.base, inp.jd, A, inp.learn, inp.bank);
  s.r.title = fmtTitle(A.title);
  s.r.company = A.company;

  let fast = false;
  if (inp.fixedSummaries) {
    const why = fastPathWhy(s, inp.fixedSummaries);
    fast = why.length === 0;
    if (!fast) log.info("fast path not used", { company: A.company, why: why.join("; ") });
  }
  if (!fast && inp.onlyFast) throw new NeedsFull();
  if (!fast) {
    const [sum, bullets] = inp.oneCall ? await oneCall(llm, s, inp.usePlan) : await Promise.all([composeSummary(llm, s), json<{ jobs?: unknown[][] }>(llm, bulletsPrompt(s, inp.usePlan), "write")]);
    if (!bullets || !Array.isArray(bullets.jobs)) throw new Error("bullets came back in the wrong shape");
    s.r.skills = s.buildSkills();
    s.setPicks(bullets.jobs);
    s.r.summary = sum || s.R.summary.replace(/^[^,.]*?with 7\+ years/i, s.r.title + " with 7+ years");
    s.r.skills = s.orderSkills(s.r.skills);
    await repair(llm, s, 1);
    await polish(llm, s);
  }

  const resume = s.finalResume();
  const header: Header = { ...inp.header, title: s.r.title };
  const fitted = buildFittedPdf(resume, header);
  const pdf = pdfBytes(fitted.doc, { title: [header.name, s.r.title, s.r.company].join(", "), subject: `Resume for ${s.r.title} at ${s.r.company}`, author: header.name });
  const problems = finalProblems(s, fitted.resume);
  const pc = await checkPdf(pdf, fitted.resume);
  if (pc.pages !== 1) problems.push(`PDF has ${pc.pages} pages`);
  if (pc.missing.length) problems.push(`PDF text check failed for ${pc.missing.length} line(s) (words merged or split)`);
  if (fitted.dropped) log.info("pdf fit dropped bullets", { dropped: fitted.dropped });
  return { session: s, resume: fitted.resume, pdf, fastPath: fast, problems, modelCalls: llm.usage.calls - calls0 };
}

/** 5.24 one call: analysis, 3 drafts, critique, final; code picks the cleanest; one targeted fix if needed. */
type SummaryReply = { job?: string; duties?: string[]; drafts?: string[]; final?: string };

async function oneCall(llm: Llm, s: Session, usePlan: boolean): Promise<[string, { jobs?: unknown[][] }]> {
  const res = await json<{ jobs?: unknown[][]; summary?: SummaryReply }>(llm, mergedPrompt(s, usePlan), "write");
  return [await composeSummary(llm, s, res?.summary ?? {}), res];
}

async function composeSummary(llm: Llm, s: Session, given?: SummaryReply): Promise<string> {
  const title = s.r.title;
  const res = given ?? (await json<SummaryReply>(llm, summaryPrompt(s, title), "write"));
  const score = (v: string) => s.summaryAllIssues(v).length;
  const cands = [...new Set([res?.final, ...(res?.drafts ?? [])].filter((x): x is string => typeof x === "string").map((x) => s.cleanSummary(x)).filter(Boolean))];
  let best = cands.slice().sort((x, y) => score(x) - score(y))[0];
  if (best && score(best)) {
    const fix = s.cleanSummary(await llm.text(summaryFixPrompt(s, title, best, res?.job ?? "", res?.duties ?? []), "write"));
    if (fix && score(fix) < score(best)) best = fix;
  }
  return best ?? "";
}

/** Count of every open bullet issue, used to keep only repairs that help. */
function issueCount(s: Session): number {
  let n = 0;
  for (const v of s.findProblems().values()) n += v.length;
  return n + s.missingTerms().length + s.mustMissingInBullets().length + s.pendoToolGap().length + s.coverageNeed().length;
}

/**
 * fixRepetition + ensureMustInBullets + forceMissingIntoSkills from the page, at most 3 rounds.
 * Round 1 uses the quick model, later rounds the writing model (the side-by-side showed the quick model often
 * leaves repeats). A round that makes things worse is undone; rounds stop when nothing improves.
 */
export async function repair(llm: Llm, s: Session, round: number, maxRounds = 3): Promise<void> {
  s.enforceAiInCode();
  s.syncBulletTools();
  const before = issueCount(s);
  if (!before) return;
  const probs = s.findProblems();
  const live = s.picks.slice();
  const saved = live.map((p) => p.text);
  const res = await json<{ fixes?: { i: number; text: string }[] }>(llm, repairPrompt(s, probs), round === 1 ? "quick" : "write");
  // keep each rewrite only if it does not add problems: one bad rewrite no longer throws away the good ones
  let cur = issueCount(s);
  for (const f of res?.fixes ?? []) {
    const p = live[Number(f.i)];
    if (!p || !f.text) continue;
    const old = { ...p };
    if (!s.setText(p, String(f.text))) continue;
    const n = issueCount(s);
    if (n > cur) Object.assign(p, old);
    else cur = n;
  }
  const kept = live.map((p) => ({ ...p }));
  await ensureMust(llm, s);
  s.forceMissingIntoSkills();
  s.enforceAiInCode();
  s.syncBulletTools();
  let after = issueCount(s);
  if (after > cur && cur <= before) {
    // the must-have pass made it worse: keep the good rewrites from above, drop its changes
    live.forEach((p, i) => Object.assign(p, kept[i]!));
    s.syncBulletTools();
    after = issueCount(s);
  }
  if (after > before) {
    live.forEach((p, i) => s.setText(p, saved[i]!)); // this round made it worse: keep the earlier text
    s.syncBulletTools();
    log.info("repair round undone", { round, before, after });
    if (round === 1 && round < maxRounds) return repair(llm, s, round + 1, maxRounds); // still give the writing model a try
    return;
  }
  if (after && after < before && round < maxRounds) return repair(llm, s, round + 1, maxRounds);
  if (after && round === 1 && round < maxRounds) return repair(llm, s, round + 1, maxRounds);
}

/**
 * Wording polish after the repair rounds (rule 6.28): a bullet whose open notes are all about repeated words is
 * reworded with as few changes as possible. Each rewording is kept only when the resume then has fewer open notes,
 * so it can never make a resume worse. Two tries: the second one is told what its first try collided with.
 */
export async function polish(llm: Llm, s: Session, tries = 2): Promise<number> {
  let fixed = 0;
  const rejected = new Map<number, string[]>();
  for (let t = 0; t < tries; t++) {
    const probs = s.findProblems();
    const live = s.picks.slice();
    const todo = [...probs]
      .filter(([, notes]) => notes.length > 0 && notes.every((n) => WORDING_NOTE.test(n)))
      .map(([p, notes]) => ({ i: live.indexOf(p), text: p.text, notes, avoid: rejected.get(live.indexOf(p)) ?? [] }))
      .filter((x) => x.i >= 0);
    if (!todo.length) break;
    let res: { fixes?: { i: number; text: string }[] } | undefined;
    try {
      res = await json<{ fixes?: { i: number; text: string }[] }>(llm, polishPrompt(s, todo), t === 0 ? "quick" : "write");
    } catch (e) {
      if (e instanceof RateLimited) throw e;
      log.warn("wording polish skipped", { reason: (e as Error).message.slice(0, 80) });
      break;
    }
    let cur = issueCount(s);
    let kept = 0;
    for (const f of res?.fixes ?? []) {
      const p = live[Number(f.i)];
      if (!p || !f.text || !todo.some((x) => x.i === Number(f.i))) continue;
      const old = { ...p };
      const mine = new Set(s.findProblems().get(p) ?? []);
      if (!s.setText(p, String(f.text))) continue;
      s.syncBulletTools();
      const n = issueCount(s);
      if (n < cur) {
        cur = n;
        kept++;
      } else {
        // what the new wording ran into, for the second try
        const now = s.findProblems().get(p) ?? [];
        const added = now.filter((w) => !mine.has(w)).slice(0, 3);
        rejected.set(Number(f.i), added.length ? added : now.length ? ["nothing new, but the note above was still true for it"] : ["a problem in another bullet"]);
        Object.assign(p, old);
        s.syncBulletTools();
      }
    }
    fixed += kept;
    log.info("wording polish", { try: t + 1, asked: todo.length, kept, left: issueCount(s) });
    if (!kept && !rejected.size) break;
  }
  return fixed;
}

/** Every must have tool in a Teladoc or Allstate bullet, and also in a Pendo bullet (6.35, 6.36). */
async function ensureMust(llm: Llm, s: Session): Promise<number> {
  const free = (jis: number[]) => s.picks.filter((p) => jis.includes(p.ji));
  const groups = () => [
    { slots: [...free([0]), ...free([1])], miss: s.mustMissingIn([0, 1]) },
    { slots: free([2]), miss: s.mustMissingIn([2]).filter((t) => s.toolMust().includes(t)) },
  ];
  const plan = new Map<Pick, string[]>();
  groups().forEach((g) => {
    if (!g.slots.length) return;
    g.miss.forEach((t, i) => {
      const p = g.slots[Math.min(Math.floor(i / 2), g.slots.length - 1)]!;
      if (!plan.has(p)) plan.set(p, []);
      plan.get(p)!.push(t);
    });
  });
  if (!plan.size) return 0;
  const list = [...plan.keys()];
  const res = await json<{ bullets?: { i: number; text: string }[] }>(llm, mustPrompt(s, list, plan), "quick");
  let fixed = 0;
  for (const b of res?.bullets ?? []) {
    const p = list[Number(b.i)];
    if (p && b.text && s.setText(p, String(b.text))) fixed++;
  }
  return fixed;
}

/** What still fails after repair, in plain words for the Slack "please check" note. */
function finalProblems(s: Session, R: FinalResume): string[] {
  const out: string[] = [];
  const counts = R.jobs.map((j) => j.bullets.length);
  [6, 5, 6, 4].forEach((n, i) => {
    if ((counts[i] ?? 0) < Math.min(n, 2)) out.push(`${R.jobs[i]?.company ?? "job " + (i + 1)} has ${counts[i] ?? 0} bullets`);
  });
  for (const [p, why] of s.findProblems()) out.push(`${s.R.jobs[p.ji]!.company}: "${p.text.slice(0, 60)}..." ${why.join("; ")}`);
  s.summaryAllIssues(s.r.summary).forEach((w) => out.push(`summary ${w}`));
  if (s.mustMissingInBullets().length) out.push(`must haves not in Teladoc/Allstate bullets: ${s.mustMissingInBullets().join(", ")}`);
  if (s.pendoToolGap().length) out.push(`must have tools not in a Pendo bullet: ${s.pendoToolGap().join(", ")}`);
  if (s.coverageNeed().length) out.push(`posting items not shown: ${s.coverageNeed().map((c) => c.item).join(", ")}`);
  return out;
}
