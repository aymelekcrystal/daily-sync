/**
 * Which questions get a written draft (pure: also bundled into the Chrome extension by scripts/build-extension.ts).
 */
import type { Question } from "../core/types.js";
import { asksAboutAutomation } from "./guards.js";

const OPEN_RE = /\b(why (do you want|are you interested|would you like|this (company|role|position|job))|why (us|join)|what (interests|excites|attracts|draws|motivates) you|interest(ed)? in (this|the|our|joining)|tell us (about yourself|a bit about|why)|about yourself|what makes you (a good|the right|excited)|motivat)/i;

// written questions about her experience and fit ("Describe how your skills ... meet the minimum qualifications")
const ESSAY_RE = /\b(describe|explain|tell us|share|walk us through|give (us )?an example|how (have|do|did|would) you|what (experience|is your experience|has been|would you)|summar(y|ize)|elaborate|in your own words)\b/i;
// facts and personal data: never written by the model
const FACT_RE = /salary|compensation|pay\b|address|street|city|zip|postal|reference|phone|e-?mail|\bname\b|date|url|link|website|portfolio|github|linkedin|criminal|convict|disab|veteran|gender|race|ethnic|pronoun|visa|sponsor|authori[sz]|notice period|start date|available|how did you hear|referr|password|ssn|social security|birth/i;

// the short follow-ups of a story question ("What was the problem?", "What did you specifically do?")
const STORY_RE = /^\s*(what (was|were) the (problem|challenge|situation|result|outcome|impact)|what did you (specifically )?(do|learn|build|change)|what (measurable )?(outcome|result|impact)|how did you|provide (any )?(evidence|examples?)|why\b)/i;

/** Questions worth a drafted answer: open-ended text about motivation, fit or experience. Factual ones never. */
export function isDraftable(q: Pick<Question, "label" | "type">): boolean {
  if (q.type !== "textarea" && q.type !== "text") return false;
  if (FACT_RE.test(q.label) || asksAboutAutomation(q.label)) return false; // never written by the model
  if (OPEN_RE.test(q.label)) return true;
  return q.type === "textarea" && (ESSAY_RE.test(q.label) || q.label.length > 60 || STORY_RE.test(q.label));
}
