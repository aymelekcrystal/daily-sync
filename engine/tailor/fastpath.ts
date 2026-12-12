/**
 * Fast path, no writing model (design 5, her rule): when her bullet bank already covers the posting, bullets come
 * from the bank (already tailored and checked once), skills and title from code, and the summary is one of her two
 * approved fixed versions. Used only when code proves every condition below; otherwise full tailoring runs.
 */
import { COUNTS, covers, fixTense, jdWantsAI, norm } from "./text.js";
import type { Pick, Session } from "./session.js";

export interface FixedSummaries {
  /** "{title} with 7+ years of experience ..." with the AI sentence. */
  ai: string;
  /** Same, without any AI mention. */
  noAi: string;
}

const HANDS_ON = /\b(build|design|develop|implement|automate|write|maintain|create|test)\b.*\b(test|tests|framework|suite|suites|automation|automated)\b/i;

function overallCoverage(s: Session): number {
  const terms = s.allTerms();
  if (!terms.length) return 1;
  const txt = s.resumeText();
  return terms.filter((x) => covers(txt, x.t)).length / terms.length;
}

/** Greedy bank pick per job: each next bullet adds the most posting terms not yet shown. */
function bankPicks(s: Session): Pick[] {
  const want = [...new Set([...s.A.coverage.flatMap((c) => c.terms), ...s.toolMust(), ...s.allTerms().map((x) => x.t)])];
  const picks: Pick[] = [];
  const used = new Set<string>();
  s.R.jobs.forEach((j, ji) => {
    const pool = s.bank.filter((b) => norm(b.company) === norm(j.company));
    const n = COUNTS[ji] ?? 3;
    const shown = new Set<string>();
    const verbs = new Set<string>();
    for (let k = 0; k < n; k++) {
      let best: { text: string; sc: number } | null = null;
      for (const b of pool) {
        const text = fixTense(b.text, ji);
        const key = norm(text);
        if (used.has(key)) continue;
        const verb = key.split(" ")[0] ?? "";
        if (verbs.has(verb)) continue;
        const hay = " " + key + " ";
        const sc = want.filter((t) => !shown.has(norm(t)) && covers(hay, t)).length + (b.edited ? 0.5 : 0);
        if (!best || sc > best.sc) best = { text, sc };
      }
      if (!best) break;
      used.add(norm(best.text));
      verbs.add(norm(best.text).split(" ")[0] ?? "");
      want.filter((t) => covers(" " + norm(best!.text) + " ", t)).forEach((t) => shown.add(norm(t)));
      picks.push({ ji, kind: "bank", text: best.text });
    }
  });
  return picks;
}

/**
 * Tries the fast path on the session. Returns [] and leaves the session filled, or the conditions that failed
 * (for the log: this is how we see why the fast path is or is not used) and leaves the session empty.
 */
export function fastPathWhy(s: Session, fixed: FixedSummaries): string[] {
  if (!s.bank.length) return ["no bullet bank"];
  const picks = bankPicks(s);
  if (s.R.jobs.some((_, ji) => picks.filter((p) => p.ji === ji).length !== (COUNTS[ji] ?? 3))) return ["bank has too few bullets for a job"];
  s.picks = picks.map((p) => ({ ...p, text: s.naturalCase(p.text) }));
  s.r.skills = s.orderSkills(s.buildSkills());
  s.syncBulletTools();
  const tpl = jdWantsAI(s.jd) ? fixed.ai : fixed.noAi;
  s.r.summary = tpl.replace("{title}", s.r.title);
  const first = s.picks.find((p) => p.ji === 0);
  const why: string[] = [];
  const no = (n: number, what: string) => {
    if (n) why.push(`${what} ${n}`);
  };
  const cov = overallCoverage(s);
  if (cov < 0.8) why.push(`coverage ${Math.round(cov * 100)}%`);
  no(s.coverageNeed().length, "uncovered posting items"); // every "high" item and 75%+ of the rest (6.34)
  no(s.mustMissingInBullets().length, "must-haves missing in bullets"); // 6.35
  no(s.pendoToolGap().length, "tool gaps"); // 6.36
  no(s.findProblems().size, "rule problems"); // counts, tense, words, repetition, AI count, HIPAA, infra, copying
  no(s.summaryAllIssues(s.r.summary).length, "summary issues");
  no(s.missingTerms().length, "missing terms");
  if (!first || !HANDS_ON.test(first.text) || /\bmentor/i.test(first.text)) why.push("first bullet is not hands-on testing");
  if (why.length) {
    s.picks = [];
    s.r.skills = [];
    s.r.summary = "";
  }
  return why;
}

export function fastPath(s: Session, fixed: FixedSummaries): boolean {
  return fastPathWhy(s, fixed).length === 0;
}
