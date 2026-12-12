/**
 * One tailoring: the posting analysis, the resume being written, and every code check from the Resume tailor
 * page (findProblems, coverage, AI counts, summary checks, skills). Ported from index.html; the page kept this in
 * a global `state`, here it is one object per job so runs never share data.
 * Nothing here calls a model.
 */
import {
  AI_RE, CONTAINER_RE, COUNTS, INFRA_RE, KNOWN_METHODS, LETTER_RE, LIFT_RE, METHOD_RE, PIPELINE_BUILD, PAST_IRREG, PROTECTED, SOFT_RE, STOP, TOOL_WORDS, VAGUE_RE, WEAK_VERBS, YEARS_RE,
  aiTargets, bannedHits, caseGeneric, cleanBullet, cleanPunct, cleanTerms, contentWords, covers, esc, fixTense, fmtSkill, fmtTitle, has, isGenericTerm, isToolName, jaccard, jdHas, norm, splitSlash, stripYears, summaryAllowed, summaryToolNames,
  CASE, atsSafe,
} from "./text.js";
import type { BankBullet, Resume } from "./resume.js";

export interface Coverage {
  item: string;
  terms: string[];
  importance: "high" | "medium";
}
export interface Analysis {
  company: string;
  title: string;
  domain: string;
  tools: string[];
  must: string[];
  nice: string[];
  requirements: string[];
  alternatives: string[][];
  coverage: Coverage[];
  responsibilities: string[];
  dropped: string[];
  found: string[];
  keywords: string[];
}
export interface Learned {
  rules: string[];
  coverRules: string[];
  blockedSkills: string[];
  phrases: string[];
}
export interface Pick {
  ji: number;
  kind: "keep" | "edit" | "new" | "bank";
  text: string;
  before?: string | null;
}
export interface Draft {
  summary: string;
  skills: string[];
  title: string;
  company: string;
}
export interface FinalResume {
  summary: string;
  skills: string[];
  jobs: { company: string; title: string; dates: string; bullets: string[] }[];
  bold: string[];
  must: string[];
}

/** Raw model output for the analysis step, before the code filter. */
export type RawAnalysis = Partial<Record<keyof Analysis, unknown>>;

/** Words of a bullet as a reader counts them: "CI/CD", "end-to-end" and "C#" are one word each. */
export function phraseWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\bend to end\b/g, "end-to-end")
    .split(/\s+/)
    .map((w) => w.replace(/^[^a-z0-9]+|[^a-z0-9#+]+$/g, "").replace(/[^a-z0-9#+]+/g, ""))
    .filter(Boolean);
}
const TOOL_PHRASES = new Set(TOOL_WORDS.filter((t) => t.split(" ").length >= 3));

export class Session {
  A: Analysis;
  r: Draft;
  picks: Pick[] = [];

  constructor(
    readonly R: Resume,
    readonly jd: string,
    A: Analysis,
    readonly learn: Learned,
    readonly bank: BankBullet[] = [],
  ) {
    this.A = A;
    this.r = { summary: "", skills: [], title: A.title, company: A.company };
  }

  // ---------- analysis filter (8.9) ----------
  herSkillSet(): Set<string> {
    return new Set(this.R.skills.join(",").split(",").map(norm).filter(Boolean));
  }

  static vetAnalysis(raw: RawAnalysis, jd: string, R: Resume, learn: Learned): Analysis {
    const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
    const A: Analysis = {
      company: String(raw.company ?? "").trim(),
      title: fmtTitle(String(raw.title ?? "")),
      domain: String(raw.domain ?? "").trim(),
      tools: splitSlash(arr(raw.tools)),
      must: splitSlash(arr(raw.must)),
      nice: splitSlash(arr(raw.nice)),
      requirements: arr(raw.requirements).map(String),
      alternatives: arr(raw.alternatives).map((g) => arr(g).map(String)),
      coverage: [],
      responsibilities: arr(raw.responsibilities).map(String),
      dropped: [],
      found: [],
      keywords: [],
    };
    const tmp = new Session(R, jd, A, learn);
    const mine = tmp.herSkillSet(),
      drop = new Set<string>();
    // 6.37 "X or Y": keep the one she knows (else the first), drop the others everywhere.
    // Examples after "like" / "such as" are not alternatives (her decision 2026-12-08: write both).
    A.alternatives.forEach((g) => {
      const grp = g.map((x) => x.trim()).filter((x) => x && jdHas(jd, x));
      if (grp.length < 2) return;
      const keep = grp.find((x) => mine.has(norm(x))) ?? grp[0]!;
      grp.filter((x) => x !== keep && !mine.has(norm(x))).forEach((x) => drop.add(norm(x)));
    });
    const nd = (list: string[]) => list.filter((x) => !drop.has(norm(x)));
    A.tools = nd(A.tools);
    A.must = nd(A.must);
    A.nice = nd(A.nice);
    A.dropped = [...drop];
    A.coverage = arr(raw.coverage)
      .map((c0) => {
        const c = (c0 ?? {}) as { item?: unknown; importance?: unknown; terms?: unknown };
        return {
          item: String(c.item ?? "").trim(),
          importance: (c.importance === "high" ? "high" : "medium") as Coverage["importance"],
          terms: arr(c.terms)
            .map((t) => String(t).trim())
            .filter((t) => t && jdHas(jd, t) && !drop.has(norm(t)) && !SOFT_RE.test(t) && norm(t).split(" ").length <= 4 && !CONTAINER_RE.test(norm(t)) && !LIFT_RE.test(t) && !/^(document|track|execution|tools?|reports?|defects?|insights?|quality)$/i.test(norm(t)))
            .slice(0, 3),
        };
      })
      .filter((c) => c.item && c.terms.length)
      .slice(0, 12);
    A.found = KNOWN_METHODS.filter((m) => jdHas(jd, m))
      .filter((m) => !(/^(LLM as a judge|retrieval augmented generation)$/.test(m) && KNOWN_METHODS.some((o) => o !== m && norm(o) === norm(m) && jdHas(jd, o))))
      .filter((m, _i, a) => !a.some((o) => o !== m && norm(o).includes(norm(m)) && norm(o) !== norm(m)));
    A.tools = [...new Set(A.tools.map((x) => x.trim()).filter((x) => x && jdHas(jd, x) && !SOFT_RE.test(x) && norm(x).split(" ").length <= 4))];
    const keep = (list: string[]) => {
      const seen = new Set<string>();
      return cleanTerms(list).filter((t) => {
        const n = norm(t);
        if (seen.has(n) || !tmp.vetTerm(t)) return false;
        seen.add(n);
        return true;
      });
    };
    const must = keep(A.must);
    A.must = must;
    A.nice = keep(A.nice).filter((t) => !must.some((m) => norm(m) === norm(t)));
    A.keywords = [];
    return A;
  }

  vetTerm(t0: string): boolean {
    const t = String(t0 || "").trim(),
      n = norm(t),
      jd = this.jd;
    if (!n || n.split(" ").length > 4 || SOFT_RE.test(t) || VAGUE_RE.test(n) || bannedHits(t).length) return false;
    const ciOk = /^ci cd( pipelines?)?$/.test(n);
    const tool = this.isTool(t);
    if (CONTAINER_RE.test(n) && !tool && !ciOk) return false;
    if (n.split(" ").length === 1 && !tool && !/^(agile|scrum|kanban|bdd|tdd|hipaa|hitrust|gdpr|wcag|rag|iac|accessibility|microservices|html|css|sql|etl|elt|sdlc|stlc)$/.test(n)) return false;
    if (/\bpipelines?$/.test(n) && !ciOk && !tool) return false;
    if (!jdHas(jd, t)) return false;
    return tool || METHOD_RE.test(t);
  }

  isTool(t: string): boolean {
    return isToolName(t, this.A.tools);
  }

  skillBlocked(t: string): boolean {
    const n = norm(t);
    return this.learn.blockedSkills.some((b) => norm(b) === n);
  }

  // ---------- casing (naturalCase) ----------
  naturalCase(text: string): string {
    let v = String(text || "");
    if (!v) return v;
    const title = fmtTitle(this.r.title || this.A.title || "");
    let titleHit: string | null = null;
    if (title) {
      const k = v.toLowerCase().indexOf(title.toLowerCase());
      if (k >= 0) {
        titleHit = title;
        v = v.slice(0, k) + "\u0003" + v.slice(k + title.length);
      }
    }
    const terms = [...this.A.must, ...this.A.nice, ...this.A.keywords, ...this.r.skills.join(",").split(",")]
      .map((t) => String(t).trim())
      .filter((t) => t && isGenericTerm(t))
      .sort((a, b) => b.length - a.length);
    for (const t of terms) {
      const re = new RegExp("(^|[^A-Za-z0-9])(" + esc(t) + ")(?=$|[^A-Za-z0-9])", "gi");
      v = v.replace(re, (_m, pre: string, hit: string, off: number) => {
        const low = caseGeneric(hit);
        const atStart = off + pre.length === 0 || /[.!?]\s*$/.test(v.slice(0, off + pre.length));
        return pre + (atStart ? low.charAt(0).toUpperCase() + low.slice(1) : low);
      });
    }
    v = v.replace(/\bCI CD\b/g, "CI/CD").replace(/\bci\/cd\b/g, "CI/CD");
    return titleHit ? v.replace("\u0003", titleHit) : v;
  }

  // ---------- skills (section 7) ----------
  noHyphen(t: string): string {
    if (/^llm[- ]as[- ]a[- ]judge$/i.test(String(t).trim())) return "LLM-as-a-judge";
    return this.isTool(t) ? t : String(t).replace(/-/g, " ");
  }

  skillLine(t: string): number {
    const n = norm(t);
    if (/^shell( scripting)?$|^bash scripting$/.test(n)) return 0;
    if (/^(iac|infrastructure as code)$/.test(n)) return 2;
    if (/^(hipaa|hitrust|soc 2|gdpr|wcag|phi|pci|pci dss)$/.test(n)) return 3;
    if (/^(java|python|typescript|javascript|bash|powershell|go|golang|c#|c sharp|kotlin|swift|ruby|scala|sql|pl sql|t sql|groovy|php|rust|elixir|r|c|shell|yaml|html|css)$/.test(n)) return 0;
    if (/\b(test|testing|qa|quality|validation|defect|regression|agile|scrum|kanban|sdlc|bdd|tdd|review|reviews|traceability|debugging|root cause|accessibility|compliance|hipaa|hitrust|phi|soc|gdpr|pci|wcag|strategy|evaluation|evals|prompt|injection|judge|rag|retrieval|tool calling|red teaming|human|embeddings|semantic|authentication|authorization)\b/.test(n) && !this.isTool(t)) return 3;
    if (/\b(api|apis|rest|graphql|grpc|soap|sql|oracle|snowflake|postgres|postgresql|mysql|mongodb|database|ci|cd|pipeline|pipelines|jenkins|github|gitlab|git|bitbucket|docker|kubernetes|aws|azure|gcp|cloud|kafka|jira|maven|gradle|terraform|etl|elt|datadog|splunk|grafana|postman|jdbc|karate|rest assured|testrail|confluence|linux)\b/.test(n)) return 2;
    return this.isTool(t) ? 1 : 3;
  }

  buildSkills(): string[] {
    const R = this.R,
      A = this.A;
    const lines = [0, 1, 2, 3].map((i) =>
      String(R.skills[i] ?? "")
        .split(",")
        .map((x) => this.noHyphen(x.trim()))
        .filter(Boolean),
    );
    R.skills.slice(4).forEach((l) => lines[3]!.push(...String(l).split(",").map((x) => this.noHyphen(x.trim())).filter(Boolean)));
    const have = () => lines.flat().map(norm);
    const EXT = new Set(["pipeline", "pipelines", "testing", "tools", "framework", "frameworks", "integration"]);
    const add = (t0: string) => {
      const t = this.noHyphen(t0),
        n = norm(t);
      if (!n || this.skillBlocked(t)) return;
      if (!this.vetTerm(t) && !A.tools.some((x) => norm(x) === n)) return;
      if (have().some((h) => h === n || h === n + "s" || h + "s" === n || (n.split(" ").length > 1 && (" " + h + " ").includes(" " + n + " ")))) return;
      for (const l of lines) {
        const k = l.findIndex((h) => {
          const hn = norm(h);
          return (" " + n + " ").includes(" " + hn + " ") && n.replace(hn, "").trim().split(" ").every((w) => EXT.has(w));
        });
        if (k >= 0) {
          l[k] = t;
          return;
        }
      }
      lines[this.skillLine(t)]!.push(t);
    };
    let extra = 0;
    for (const t of [...A.must, ...A.tools, ...A.found, ...A.nice]) {
      if (extra < 18) {
        const before = lines.flat().length;
        add(t);
        if (lines.flat().length > before) extra++;
      }
    }
    const all = lines.flat().map(norm);
    return lines.map((l) =>
      l
        .filter((t) => {
          const n = norm(t);
          return !this.skillBlocked(t) && !all.some((o) => o !== n && o.startsWith(n + " ") && !this.isTool(t));
        })
        .join(", "),
    );
  }

  orderSkills(lines0: string[]): string[] {
    const seen = new Set<string>();
    const lines = lines0.map((line) =>
      String(line)
        .split(",")
        .map((x) => fmtSkill(x, this.A.tools))
        .filter((t) => {
          const n = norm(t);
          if (!n || seen.has(n)) return false;
          seen.add(n);
          return true;
        })
        .join(", "),
    );
    const rank = (t: string) => {
      const n = norm(t);
      const i = this.A.must.findIndex((m) => norm(m) === n);
      if (i >= 0) return i;
      const j = this.A.nice.findIndex((m) => norm(m) === n);
      if (j >= 0) return 100 + j;
      return 1000;
    };
    return lines.map((line) =>
      line
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean)
        .map((t, k) => ({ t, k, r: rank(t) }))
        .sort((a, b) => a.r - b.r || a.k - b.k)
        .map((x) => x.t)
        .join(", "),
    );
  }

  setSkills(lines: string[]): void {
    this.r.skills = this.orderSkills(lines.map((x) => String(x).trim()).filter(Boolean));
  }

  // ---------- bullets ----------
  safeBullet(next: string, prev: string): string {
    let v = this.naturalCase(cleanPunct(cleanBullet(next)));
    if (YEARS_RE.test(v)) v = stripYears(v);
    if (v) v = v.charAt(0).toUpperCase() + v.slice(1);
    return YEARS_RE.test(v) && !YEARS_RE.test(prev || "") ? prev : v;
  }

  /** Model item -> bullet: "1-4" (unchanged original), {id,text} (adapted), {new} (new). */
  resolveItem(ji: number, it: unknown): Pick | null {
    const orig = (id: unknown) => {
      const m = String(id).match(/^(\d+)-(\d+)$/);
      if (!m) return null;
      const j = this.R.jobs[+m[1]! - 1];
      return j ? j.bullets[+m[2]! - 1] ?? null : null;
    };
    let x: Pick | null = null;
    if (typeof it === "string") {
      const t = orig(it);
      x = t ? { ji, kind: "keep", text: t } : null;
    } else if (it && typeof it === "object") {
      const o = it as { new?: unknown; id?: unknown; text?: unknown };
      if (o.new) x = { ji, kind: "new", text: String(o.new) };
      else if (o.id && o.text) x = { ji, kind: "edit", text: String(o.text), before: orig(o.id) };
    }
    if (x?.text) x.text = fixTense(this.naturalCase(cleanPunct(cleanBullet(x.text))), ji);
    return x;
  }

  /** Every model rewrite of a bullet goes through here (pick.setText on the page). */
  setText(p: Pick, v: string): boolean {
    const t = fixTense(this.safeBullet(v, p.text), p.ji);
    if (!t) return false;
    if (p.kind === "keep") {
      p.kind = "edit";
      p.before = p.text;
    }
    p.text = t;
    return true;
  }

  setPicks(jobs: unknown[][]): void {
    const seen = new Set<string>();
    this.picks = [];
    this.R.jobs.forEach((j, ji) => {
      const items = jobs[ji] ?? j.bullets.slice(0, COUNTS[ji] ?? 3).map((_, k) => `${ji + 1}-${k + 1}`);
      for (const it of items) {
        const x = this.resolveItem(ji, it);
        if (x && x.text && !seen.has(norm(x.text))) {
          seen.add(norm(x.text));
          this.picks.push(x);
        }
      }
    });
  }

  copiedPhrases(text: string): string[] {
    const words = (t: string) => norm(t).split(" ").filter(Boolean);
    const jdSet = new Set<string>();
    const jw = words(this.jd);
    for (let i = 0; i + 5 <= jw.length; i++) jdSet.add(jw.slice(i, i + 5).join(" "));
    const sw = words(text);
    const hits: string[] = [];
    let i = 0;
    const terms = this.allTerms().map((x) => norm(x.t));
    while (i + 5 <= sw.length) {
      if (jdSet.has(sw.slice(i, i + 5).join(" "))) {
        let j = i + 5;
        while (j < sw.length && jdSet.has(sw.slice(j - 4, j + 1).join(" "))) j++;
        const run = sw.slice(i, j).join(" ");
        if (!terms.some((t) => t.includes(run))) hits.push(run);
        i = j;
      } else i++;
    }
    return hits;
  }

  toolWordsRe(): RegExp {
    const list = [...TOOL_WORDS, ...this.A.tools.map((x) => String(x).toLowerCase())].filter((x) => x.length > 2).map(esc);
    return new RegExp("\\b(" + list.join("|") + ")\\s+(api|ui|regression|integration|unit|automated|end to end|functional|performance|load)\\s+test(ing|s)?\\b", "i");
  }

  /** 6.x rule checks for one bullet. */
  bulletRuleIssues(text: string, ji: number): string[] {
    const out: string[] = [],
      t = String(text || ""),
      n = norm(t),
      first = n.split(" ")[0] ?? "";
    const title = norm(this.r.title || this.A.title);
    let bare = t;
    PROTECTED.forEach((k) => (bare = bare.split(k).join(" ")));
    if (/[/&;–—]|\s-\s|[A-Za-z]-[A-Za-z]/.test(bare)) out.push("uses a slash, ampersand, dash or semicolon");
    let nd = " " + t + " ";
    [...this.A.must, ...PROTECTED].forEach((k) => {
      if (/\d/.test(k)) nd = nd.split(k).join(" ");
    });
    if (/(^|[^A-Za-z0-9])\d/.test(nd)) out.push("has a number or metric");
    if (/\bsenior\b/.test(n) && !/\bsenior\b/.test(title)) out.push('says "senior"');
    if (/\bsdet\b/.test(n) && !/\bsdet\b/.test(title)) out.push('says "SDET"');
    if (WEAK_VERBS.has(first)) out.push(`opens with the weak verb "${first}"`);
    if (ji === 0 && first.endsWith("ed")) out.push("Teladoc is the current job, use present tense");
    if (ji > 0 && first && !first.endsWith("ed") && !PAST_IRREG.has(first)) out.push("past job, use past tense");
    if (PIPELINE_BUILD.test(t)) out.push("CI/CD must be integrating tests into existing pipelines, not building pipelines");
    const bh = bannedHits(t);
    if (bh.length) out.push(`uses AI sounding words (${bh.join(", ")})`);
    const fv = first.match(/^(engineer|engineered|spearhead|spearheaded|standardize|standardized|orchestrate|orchestrated|govern|governed|champion|championed|strengthen|strengthened|drive|drove|operationalize|operationalized|institutionalize|institutionalized)$/);
    if (fv) out.push(`opens with the inflated verb "${fv[0]}", use a plain verb`);
    const fl = t.match(/,?\s*\b(ensuring|enabling|thereby|so that|giving the team|allowing|to surface|to block|to safeguard|to guarantee|to drive|to accelerate|to streamline|to uphold|in order to|resulting in|which (reduced|improved|increased)|gated|mission critical|business critical)\b/i);
    if (fl) out.push(`has a tacked on purpose clause or inflated wording ("${fl[0].replace(/^,?\s*/, "")}"), end the sentence at the task`);
    const cp = this.copiedPhrases(t);
    if (cp.length) out.push(`copies words from the posting ("${cp[0]}"), describe the same work in your own words`);
    const glue = t.match(this.toolWordsRe());
    if (glue) out.push(`glues a test type onto a tool name ("${glue[0]}"), say what was tested instead`);
    const lift = t.match(LIFT_RE);
    if (lift) out.push(`uses a phrase lifted from the posting ("${lift[0]}"), write it the way an engineer would say it`);
    const wc = t.trim().split(/\s+/).length;
    if (wc > 38) out.push(`is ${wc} words, keep it under 35`);
    const minW = ji <= 1 ? 20 : 16;
    if (wc < minW) out.push(`is too thin at ${wc} words, add concrete technical detail about how the work is done (layer under test, techniques, checks)`);
    return out;
  }

  aiCount(ji: number): number {
    return this.picks.filter((p) => p.ji === ji && AI_RE.test(p.text)).length;
  }

  aiTargets() {
    return aiTargets(this.jd, this.r.title || this.A.title);
  }

  /** 6.38 the one AI mention a non AI posting needs is added in code: "self healing" -> "AI powered self healing". */
  enforceAiInCode(): void {
    const [lo] = this.aiTargets()[0]!;
    if (this.aiCount(0) >= lo || lo > 1) return;
    const p = this.picks.find((x) => x.ji === 0 && /\bself healing\b/i.test(x.text) && !AI_RE.test(x.text));
    if (p) this.setText(p, p.text.replace(/\b(self healing)\b/i, "AI powered $1"));
  }

  toolTerms(): string[] {
    const set = new Set<string>();
    const add = (t: string) => {
      const n = norm(t);
      if (n && n.length > 1 && n.split(" ").length <= 4 && this.isTool(String(t).trim())) set.add(n);
    };
    this.A.must.forEach(add);
    this.r.skills.join(",").split(",").forEach(add);
    return [...set];
  }

  toolsUsedElsewhere(pick: Pick): string[] {
    const others = this.picks.filter((p) => p !== pick && p.ji === pick.ji).map((p) => p.text).join(" ");
    return this.toolTerms().filter((t) => has(others, t));
  }

  toolMust(): string[] {
    return this.A.must.filter((t) => this.isTool(t)).slice(0, 8);
  }

  mustMissingIn(jis: number[]): string[] {
    const txt = " " + norm(this.picks.filter((p) => jis.includes(p.ji)).map((p) => p.text).join(" ")) + " ";
    return this.toolMust().filter((t) => !covers(txt, t));
  }

  mustMissingInBullets(): string[] {
    return this.mustMissingIn([0, 1]);
  }

  pendoToolGap(): string[] {
    return this.picks.some((p) => p.ji === 2) ? this.mustMissingIn([2]).filter((t) => this.toolMust().includes(t) && !INFRA_RE.test(t)) : [];
  }

  coverageGaps(): Coverage[] {
    const items = this.A.coverage;
    if (!items.length) return [];
    const txt = " " + norm(this.picks.map((p) => p.text).join(" ")) + " ";
    return items.filter((c) => !c.terms.some((t) => covers(txt, t)));
  }

  /** 6.34 all "high" items and 75%+ of the rest must be in bullets. */
  coverageNeed(): Coverage[] {
    const items = this.A.coverage;
    const gaps = this.coverageGaps();
    const highMiss = gaps.filter((c) => c.importance === "high"),
      shown = items.length - gaps.length;
    return highMiss.length ? highMiss : shown < Math.ceil(items.length * 0.75) ? gaps.slice(0, Math.ceil(items.length * 0.75) - shown) : [];
  }

  allTerms(): { t: string; kind: string }[] {
    const A = this.A;
    const seen = new Set<string>();
    const out: { t: string; kind: string }[] = [];
    const title = norm(this.r.title || A.title);
    (
      [
        ["must", A.must],
        ["nice", A.nice],
        ["kw", A.keywords],
      ] as const
    ).forEach(([kind, list]) =>
      list.forEach((t) => {
        const n = norm(t);
        if (!n || seen.has(n) || n.split(" ").length > 5) return;
        if (bannedHits(t).length || /\b(remote|hybrid|onsite|on site|years?|yrs)\b/.test(n) || /^\d|\s\d/.test(n)) return;
        if ((/\bsenior\b/.test(n) && !/\bsenior\b/.test(title)) || (/\bsdet\b/.test(n) && !/\bsdet\b/.test(title))) return;
        seen.add(n);
        out.push({ t: String(t).trim(), kind });
      }),
    );
    return out;
  }

  resumeText(): string {
    return " " + norm([this.r.summary, this.r.skills.join(" "), ...this.picks.map((p) => p.text)].join(" ")) + " ";
  }

  missingTerms(): { t: string; kind: string }[] {
    const txt = this.resumeText();
    return this.allTerms().filter((x) => !covers(txt, x.t));
  }

  /** 7.11 every tool named in a bullet is also in Skills. */
  syncBulletTools(): number {
    const sk = " " + norm(this.r.skills.join(" ")) + " ";
    const txt = " " + String(this.picks.map((p) => p.text).join(" ")).toLowerCase().replace(/[^a-z0-9#.+ ]+/g, " ") + " ";
    const add = [...new Set(TOOL_WORDS.filter((w) => txt.includes(" " + w + " ") && !sk.includes(" " + norm(w) + " ") && !this.skillBlocked(w)))];
    if (!add.length) return 0;
    const lines = this.r.skills.slice();
    while (lines.length < 4) lines.push("");
    add.forEach((w) => {
      const t = fmtSkill(CASE[norm(w)] ?? w, this.A.tools),
        k = this.skillLine(t);
      lines[k] = lines[k] ? lines[k] + ", " + t : t;
    });
    this.setSkills(lines);
    return add.length;
  }

  /** 7.15 anything still missing goes into Skills word for word. */
  forceMissingIntoSkills(): number {
    const miss = this.missingTerms().filter((x) => !this.skillBlocked(x.t));
    if (!miss.length) return 0;
    const lines = this.r.skills.slice();
    while (lines.length < 4) lines.push("");
    const EXT = new Set(["pipeline", "pipelines", "testing", "tools", "framework", "frameworks", "integration"]);
    miss.forEach((x) => {
      const t = this.noHyphen(x.t),
        n = norm(t);
      for (let i = 0; i < lines.length; i++) {
        const parts = lines[i]!.split(",").map((p) => p.trim()).filter(Boolean);
        const k = parts.findIndex((h) => {
          const hn = norm(h);
          return hn && (" " + n + " ").includes(" " + hn + " ") && n.replace(hn, "").trim().split(" ").every((w) => EXT.has(w));
        });
        if (k >= 0) {
          parts[k] = t;
          lines[i] = parts.join(", ");
          return;
        }
      }
      const k = this.skillLine(t);
      lines[k] = lines[k] ? lines[k] + ", " + t : t;
    });
    this.setSkills(lines);
    return miss.length;
  }

  /** All problems across the bullets: repetition, rules, coverage, HIPAA, infra, AI counts. */
  findProblems(): Map<Pick, string[]> {
    const live = this.picks;
    const terms = this.toolTerms();
    const toolWords = new Set(terms.flatMap((t) => t.split(" ")));
    const jdTerms = new Set([
      ...this.A.must.map(norm),
      ...this.A.responsibilities.join(" ").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 4 && !STOP.has(w)),
    ]);
    const probs = new Map<Pick, string[]>();
    const flag = (p: Pick, why: string) => {
      if (!probs.has(p)) probs.set(p, []);
      probs.get(p)!.push(why);
    };
    const verbs = new Map<string, number>(),
      grams = new Map<string, Pick>(),
      toolCountAll = new Map<string, number>(),
      seenBullets: { p: Pick; cw: Set<string> }[] = [];
    live.forEach((p, idx) => {
      const words = norm(p.text).split(" ");
      const v = words[0]!;
      const vk = p.ji + ":" + v;
      verbs.set(v, (verbs.get(v) ?? 0) + 1);
      if (verbs.has(vk)) flag(p, `opens with "${v}" like another bullet in the same job`);
      else verbs.set(vk, 1);
      if (verbs.get(v)! > 2) flag(p, `"${v}" already opens two other bullets`);
      const jobOthers = live.filter((q, k) => q !== p && q.ji === p.ji && k < idx).map((q) => q.text).join(" ");
      terms.forEach((t) => {
        if (has(p.text, t)) {
          if (has(jobOthers, t)) flag(p, `repeats "${t}" from another bullet in the same job`);
          toolCountAll.set(t, (toolCountAll.get(t) ?? 0) + 1);
          if (toolCountAll.get(t)! > 2) flag(p, `"${t}" already appears in two other bullets`);
        }
      });
      // rule 6.28 "no repeated phrase of 3+ words": words are counted the way she reads them, so "CI/CD pipelines"
      // is two words and "end-to-end" is one; a known tool name ("page object model") falls under the tool rule
      const pw = phraseWords(p.text);
      for (let i = 0; i + 2 < pw.length; i++) {
        const g = pw.slice(i, i + 3);
        if (TOOL_PHRASES.has(g.join(" "))) continue;
        // a tool name with a small word ("with cucumber bdd") is not a repeated phrase: rule 6.28 lets a tool
        // appear in two bullets, and the tool count above already checks that
        if (g.filter((w) => !STOP.has(w) && !toolWords.has(w)).length < 2) continue;
        const k = g.join(" ");
        if (grams.has(k) && grams.get(k) !== p) {
          flag(p, `repeats the phrase "${k}"`);
          break;
        }
        grams.set(k, p);
      }
      const cw = contentWords(p.text);
      for (const q of seenBullets) {
        if (jaccard(cw, q.cw) >= 0.34) {
          flag(p, `says nearly the same thing as "${q.p.text.slice(0, 70)}..."`);
          break;
        }
      }
      seenBullets.push({ p, cw });
      const t = " " + norm(p.text) + " ";
      if (p.ji <= 1 && jdTerms.size && ![...jdTerms].some((w) => t.includes(" " + w + " "))) flag(p, "does not relate to the posting");
      this.bulletRuleIssues(p.text, p.ji).forEach((w) => flag(p, w));
    });
    const need = this.coverageNeed().slice();
    if (need.length) {
      const txtOf = (p: Pick) => " " + norm(p.text) + " ";
      const serves = (p: Pick) => this.A.coverage.some((c) => c.terms.some((t) => covers(txtOf(p), t))) || this.toolMust().some((t) => covers(txtOf(p), t));
      const spare = live.filter((p) => p.ji <= 2 && !serves(p)).sort((a, b) => a.ji - b.ji);
      need.forEach((c) => {
        const p = spare.shift();
        if (p) flag(p, `replace this bullet with one that shows a key posting requirement not covered yet: ${c.item} (key words, natural wording allowed: ${c.terms.join(", ")}), described as real QA work in your own words`);
      });
    }
    if (/\bhipaa\b/i.test(this.jd) && !live.some((p) => p.ji === 0 && /\bHIPAA\b/.test(p.text))) {
      const t = live.filter((p) => p.ji === 0).slice(-1)[0];
      if (t) flag(t, "the posting asks for HIPAA: rewrite this Teladoc bullet as a real QA task with HIPAA and protected health information (PHI), for example masked patient test data or access control checks");
    }
    const infraSeen = new Map<string, number>();
    live
      .slice()
      .sort((a, b) => a.ji - b.ji)
      .forEach((p) => {
        (p.text.match(new RegExp(INFRA_RE.source, "gi")) ?? []).map((x) => x.toLowerCase()).forEach((t) => {
          if (!infraSeen.has(t)) infraSeen.set(t, p.ji);
          else if (infraSeen.get(t) !== p.ji) flag(p, `"${t}" already appears in ${this.R.jobs[infraSeen.get(t)!]!.company}, rewrite this bullet without it`);
        });
      });
    const tg = this.aiTargets(),
      jobName = (ji: number) => this.R.jobs[ji]?.company ?? "This job";
    Object.keys(tg)
      .map(Number)
      .forEach((ji) => {
        const [lo, hi] = tg[ji]!,
          n = this.aiCount(ji),
          free = live.filter((p) => p.ji === ji);
        if (n < lo)
          free
            .filter((p) => !AI_RE.test(p.text))
            .slice(-(lo - n))
            .forEach((p) => flag(p, `${jobName(ji)} needs ${hi >= 99 ? "at least " + lo : lo === hi ? lo : lo + " or " + hi} bullet${hi > 1 ? "s" : ""} about a real AI testing or AI assisted QA task, rewrite this one as such`));
        if (n > hi)
          free
            .filter((p) => AI_RE.test(p.text))
            .slice(hi)
            .forEach((p) => flag(p, hi ? `${jobName(ji)} has too many AI bullets, make this one about different work without AI` : `the posting does not ask for AI, rewrite this ${jobName(ji)} bullet without AI`));
      });
    return probs;
  }

  // ---------- summary (section 5) ----------
  summaryIssues(t: string): string[] {
    const out: string[] = [],
      txt = String(t || "").trim();
    if (!txt) return ["empty"];
    const sentences = txt.split(/(?<=[.!?])\s+/).filter(Boolean);
    if (sentences.length !== 3) out.push(`has ${sentences.length} sentences, needs exactly 3`);
    const words = txt.split(/\s+/).length;
    if (words > 65) out.push(`has ${words} words, needs at most 65`);
    const ttl = fmtTitle(this.r.title || this.A.title);
    if (ttl && !norm(txt).startsWith(norm(ttl + " with 7 years of experience"))) out.push(`must start with "${ttl} with 7+ years of experience"`);
    const bh = bannedHits(txt);
    if (bh.length) out.push(`uses banned words (${bh.join(", ")})`);
    if (words < 40) out.push(`has ${words} words, needs 45 to 65`);
    if (/\b(via|coverage for)\b/i.test(txt)) out.push('uses weak links like "via" or "coverage for"');
    const jg = txt.match(/\b(cheaper layer|shift left|test pyramid|quality signals?|regulated platforms?|real cost|reliable results|so that|so each|so every|so regressions|so defects|where they|to find why|pin down|starts? clean|catch(es)? bugs sooner|surface early|keeps? (them|it|suites) stable|real cause|day to day)\b/i);
    if (jg) out.push(`sounds like marketing ("${jg[0]}"), keep it plain and factual`);
    const must = this.A.must.filter((x) => x && summaryAllowed(x));
    const hit = must.filter((x) => has(txt, x)),
      need = Math.min(3, Math.ceil(must.length / 2));
    if (must.length && hit.length < need) out.push(`does not reflect what the posting asks for, bring in: ${must.filter((x) => !has(txt, x)).slice(0, 4).join(", ")}`);
    if (/\bplus\b/i.test(txt)) out.push('tacks a skill on with "plus", write it into the sentence');
    const cont = txt.match(/\b(ci\/cd|pipeline|testing|automation|modern testing) (tools|frameworks|services)\b|\bbest practices\b/i);
    if (cont) out.push(`uses a filler phrase ("${cont[0]}"), name the practice itself`);
    const jdAI = /\b(ai|ml|llm|llms|machine learning|genai|generative|model)\b/i.test(this.jd);
    if (!jdAI && /\bAI\b/.test(txt)) out.push("mentions AI although the posting does not ask for it");
    const lp = this.learn.phrases.find((p) => norm(txt).includes(norm(p)));
    if (lp) out.push(`uses a phrase she removed before ("${lp}")`);
    const verbs: Record<string, number> = {};
    norm(txt)
      .split(" ")
      .forEach((w) => {
        if (/^(applies|builds|validates|integrates|writes|tests|designs|works|brings|covers|covering|maintains|evaluates|creates|develops|performs|ensures|drives|leads)$/.test(w)) verbs[w] = (verbs[w] ?? 0) + 1;
      });
    const rep = Object.keys(verbs).filter((v) => verbs[v]! > 1);
    if (rep.length) out.push(`repeats the verb ${rep.map((v) => '"' + v + '"').join(", ")}`);
    const tools = summaryToolNames(txt);
    if (tools.length) out.push(`names tools or languages (${tools.join(", ")}), keep the summary to concepts`);
    const m = txt.match(LETTER_RE);
    if (m) out.push(`reads like a cover letter ("${m[0]}")`);
    const comp = this.r.company;
    if (comp && norm(txt).includes(norm(comp))) out.push(`names the company "${comp}"`);
    if (/\n/.test(txt)) out.push("has line breaks");
    return out;
  }

  summaryAllIssues(v: string): string[] {
    const out = this.summaryIssues(v);
    const cp = this.copiedPhrases(v);
    if (cp.length) out.push(`copies words from the posting ("${cp[0]}"), say it in her own words`);
    return out;
  }

  cleanSummary(v: string): string {
    return this.naturalCase(String(v || "").replace(/^["'\s]+|["'\s]+$/g, "").replace(/\s*\n+\s*/g, " ").trim());
  }

  // ---------- bank (design 5: all 896, edited ones count more) ----------
  bankFor(limit = 14): BankBullet[] {
    if (!this.bank.length) return [];
    const words = new Set(
      [...this.A.must, ...this.A.nice, ...this.A.responsibilities, ...this.A.keywords]
        .join(" ")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 3 && !STOP.has(w)),
    );
    return this.bank
      .map((b) => ({ b, sc: norm(b.text).split(" ").filter((w) => words.has(w)).length + (b.edited ? 1.5 : 0) }))
      .filter((x) => x.sc >= 2)
      .sort((a, z) => z.sc - a.sc)
      .slice(0, limit)
      .map((x) => x.b);
  }

  // ---------- final ----------
  finalResume(): FinalResume {
    const title = fmtTitle(this.r.title);
    let summary = this.naturalCase(this.r.summary || this.R.summary);
    if (title && !norm(summary).startsWith(norm(title + " with 7 years of experience"))) {
      const m = summary.match(/^.*?\bwith 7\+ years( of experience)?/i);
      summary = m ? title + " with 7+ years of experience" + summary.slice(m[0].length) : title + " with 7+ years of experience. " + summary;
    }
    const skills = this.orderSkills((this.r.skills.length ? this.r.skills : this.R.skills).filter(Boolean)).map((s) => atsSafe(s).replace(/,(\S)/g, ", $1"));
    const jobs = this.R.jobs.map((j, ji) => ({
      company: j.company,
      title: atsSafe(ji === 0 && title ? title : j.title), // 3.12 Teladoc title = posting title
      dates: j.dates,
      bullets: this.picks.filter((p) => p.ji === ji).map((p) => atsSafe(this.naturalCase(p.text))).filter(Boolean),
    }));
    return { summary: atsSafe(summary), skills, jobs, bold: this.allTerms().map((x) => x.t), must: this.A.must };
  }

  /** Plain text of the tailored resume (for Slack and the cover letter prompt). */
  plainText(f = this.finalResume()): string {
    return [
      "SUMMARY",
      f.summary,
      "",
      "TECHNICAL SKILLS",
      ...f.skills,
      "",
      "PROFESSIONAL EXPERIENCE",
      ...f.jobs.flatMap((j) => [`${j.company} | ${j.title} | ${j.dates.replace(/\s+to\s+/i, " - ")}`, ...j.bullets.map((b) => "- " + b), ""]),
    ].join("\n");
  }
}

