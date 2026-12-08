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

export function overallCoverage(s: Session): number {
  const terms = s.allTerms();
  if (!terms.length) return 1;
  const txt = s.resumeText();
  return terms.filter((x) => covers(txt, x.t)).length / terms.length;
}

/** Greedy bank pick per job: each next bullet adds the most posting terms not yet shown. */
export function bankPicks(s: Session): Pick[] {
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

/** Tries the fast path on the session. Returns true and leaves the session filled, or false and leaves it empty. */
export function fastPath(s: Session, fixed: FixedSummaries): boolean {
  if (!s.bank.length) return false;
  const picks = bankPicks(s);
  if (s.R.jobs.some((_, ji) => picks.filter((p) => p.ji === ji).length !== (COUNTS[ji] ?? 3))) return false;
  s.picks = picks.map((p) => ({ ...p, text: s.naturalCase(p.text) }));
  s.r.skills = s.orderSkills(s.buildSkills());
  s.syncBulletTools();
  const tpl = jdWantsAI(s.jd) ? fixed.ai : fixed.noAi;
  s.r.summary = tpl.replace("{title}", s.r.title);
  const first = s.picks.find((p) => p.ji === 0);
  const ok =
    overallCoverage(s) >= 0.8 &&
    s.coverageNeed().length === 0 && // every "high" item and 75%+ of the rest (6.34)
    s.mustMissingInBullets().length === 0 && // 6.35
    s.pendoToolGap().length === 0 && // 6.36
    s.findProblems().size === 0 && // counts, tense, words, repetition, AI count, HIPAA, infra, copying
    s.summaryAllIssues(s.r.summary).length === 0 &&
    s.missingTerms().length === 0 &&
    !!first &&
    HANDS_ON.test(first.text) &&
    !/\bmentor/i.test(first.text);
  if (!ok) {
    s.picks = [];
    s.r.skills = [];
    s.r.summary = "";
  }
  return ok;
}
