/**
 * New wordings -> her facts. A form question no rule recognised ("Are you comfortable being interviewed on
 * camera and recorded?") is shown to the quick model with her fact sheet; the model may only point at one fact
 * and give the answer that fact implies, or say none. Nothing is invented: the fact id must exist, a field with
 * options must get one of its options, and questions about automation, links, pay or open essays are never sent.
 * Matches are saved to answers.yaml "factMap" (question key -> fact, answer, the fact's value then), so the same
 * wording is answered in code next time, also by her Chrome extension.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { Question } from "../core/types.js";
import { json, type Llm } from "../llm/llm.js";
import { matchOption, questionKey } from "./answers.js";
import { isDraftable } from "./draftable.js";
import { factLines, factValue, type Facts } from "./facts.js";
import { asksAboutAutomation, unsafeToKeep } from "./guards.js";

export interface FactMatch {
  fact: string;
  answer: string;
  from: string;
}

/** Questions worth asking the model about: short factual ones, not essays, links, pay or the automation question. */
export function mappable(q: Pick<Question, "label" | "type" | "options">): boolean {
  if (q.type === "file" || q.type === "textarea") return false;
  if (asksAboutAutomation(q.label) || unsafeToKeep(q.label) || isDraftable({ label: q.label, type: q.type })) return false;
  return q.label.length >= 4 && q.label.length <= 400;
}

export function mapPrompt(facts: string[], qs: Pick<Question, "label" | "type" | "options">[]): string {
  return [
    "A job seeker filled in a fact sheet once. Job application forms ask the same facts in many different words.",
    "For each form question below, decide whether ONE fact from the sheet answers it directly.",
    "Rules:",
    "- Use a fact only when the question asks exactly what the fact states (same topic, same scope). A related but different question is null.",
    "- Never guess, never combine facts into something the sheet does not say, never answer from general knowledge.",
    "- When the question has options, the answer must be one option copied exactly. For yes/no, answer with the option that the fact implies.",
    "- Company-specific questions (worked here before, relatives here, used our product) are null unless a fact says it for every company.",
    "",
    "FACT SHEET (id = value):",
    ...facts,
    "",
    "QUESTIONS:",
    ...qs.map((q, i) => `${i + 1}. ${q.label.replace(/\s+/g, " ").slice(0, 400)}${q.options?.length ? `  [options: ${q.options.slice(0, 25).join(" | ").slice(0, 600)}]` : ""}`),
    "",
    'Reply with JSON only: {"answers":[{"q":1,"fact":"<fact id>","answer":"<answer>"} or {"q":1,"fact":null}, ...]} with one entry per question.',
  ].join("\n");
}

/** Check one model match against the sheet and the question; undefined when it does not hold. */
export function checkMatch(f: Facts, q: Pick<Question, "options">, m: { fact?: unknown; answer?: unknown }): FactMatch | undefined {
  if (typeof m.fact !== "string" || typeof m.answer !== "string" || !m.answer.trim()) return undefined;
  const from = factValue(f, m.fact);
  if (from === undefined) return undefined;
  const answer = m.answer.trim().slice(0, 300);
  if (q.options?.length && !matchOption(q.options, answer)) return undefined;
  return { fact: m.fact, answer, from };
}

/** Ask the model about questions still open; returns question key -> match and saves new ones to answers.yaml. */
export async function mapToFacts(llm: Llm, cfg: Config, qs: Question[]): Promise<Map<string, FactMatch>> {
  const out = new Map<string, FactMatch>();
  const f = cfg.answers.facts as Facts | undefined;
  if (!f || !Object.keys(f).length) return out;
  const todo = [...new Map(qs.filter(mappable).map((q) => [questionKey(q.label), q])).values()].filter((q) => !cfg.answers.factMap[questionKey(q.label)]).slice(0, 20);
  if (!todo.length) return out;
  let res: { answers?: { q?: number; fact?: unknown; answer?: unknown }[] };
  try {
    res = await json(llm, mapPrompt(factLines(f), todo), "quick");
  } catch (e) {
    log.warn("fact matching failed", { error: (e as Error).message.slice(0, 120) });
    return out;
  }
  for (const a of res.answers ?? []) {
    const q = typeof a.q === "number" ? todo[a.q - 1] : undefined;
    if (!q) continue;
    const m = checkMatch(f, q, a);
    if (m) out.set(questionKey(q.label), m);
  }
  if (out.size) {
    saveFactMap(join(cfg.profileDir, "answers.yaml"), out);
    for (const [k, m] of out) cfg.answers.factMap[k] = m;
  }
  log.info("fact matching", { asked: todo.length, matched: out.size });
  return out;
}

export function saveFactMap(answersPath: string, add: Map<string, FactMatch>): void {
  const doc = parseDocument(readFileSync(answersPath, "utf8"));
  for (const [k, m] of add) doc.setIn(["factMap", k], doc.createNode(m));
  writeFileSync(answersPath, doc.toString());
}
