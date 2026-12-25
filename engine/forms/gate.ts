/**
 * One gate every rule answer passes (answers.ts RULES and facts.ts FACT_RULES): a keyword rule answers only the
 * wordings it was written for, and anything else leaves the box empty for her (fails closed).
 *
 * Five whole-program reviews on 2026-12-25 found 43, 65, 73, 66 and 88 faults, most of them a keyword rule
 * answering a question that only shared its keyword ("not authorized ... will not be considered. Are you
 * authorized?", "go into the office", "related work experience"). So an answer stands only if
 *   (a) the question is one plain question: no second sentence that sets a condition, no second question, and no
 *       word that turns its meaning round (not, never, only, without, revoked, another country, spouse, ...) unless
 *       the rule itself names that word, and no country or state other than the ones the rule names; and
 *   (b) every content word left after the rule's own keywords and filler words is in that rule's vocabulary
 *       (engine/forms/vocab.ts, built by scripts/build-vocab.ts from real question labels and the tests).
 * A rule's vocabulary is keyed by its pattern's text: after changing a pattern, rebuild vocab.ts (steps in
 * scripts/build-vocab.ts), or that rule answers only questions made of its own keywords.
 * Pure (no node imports): bundled into the extension's read.js.
 */
import { VOCAB } from "./vocab.js";

const norm = (s: string) => s.toLowerCase().replace(/\*|\(required\)|\(optional\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

/** Short stable id of a rule: its regular expression's text (FNV-1a). */
export function ruleId(re: RegExp, prefix = ""): string {
  let h = 0x811c9dc5;
  const s = prefix + re.source;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

/** Words that turn a question's meaning round; a rule that names one in its own pattern takes it. */
export const TURN: [string, RegExp][] = [
  ["not", /\b(not|cannot|can t|don t|doesn t|didn t|won t|isn t|aren t|wasn t|weren t|haven t|hasn t|hadn t|wouldn t|shouldn t|couldn t|unable|neither|nor)\b/],
  ["never", /\bnever\b/],
  ["no", /\bno\b/],
  ["only", /\bonly\b/],
  ["unless", /\b(unless|except|excluding)\b/],
  ["without", /\bwithout\b/],
  ["revoked", /\b(revok\w*|denied|deny|suspend\w*|rescind\w*|terminat\w*)\b/],
  ["depend", /\b(tied to|depend\w*|contingent|sponsored by|basis of|limited to|restricted to)\b/],
  ["other", /\b(other|another|foreign|second|dual|multiple|more than one|outside)\b/],
  ["spouse", /\b(spouse|husband|wife|dependents?|family members?|relatives?)\b/],
  // a time window ("in the past 10 years", "last 24 months"): her facts have none, except where a rule says
  ["time", /\b(last|past|previous|prior|within( the)?( last| past)?) (\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|few|several)\b ?(\w+ )?(years?|months?|weeks?|yrs)\b/],
  ["employer", /\b(previous|current|former|past|prior|last|most recent|present)( or (previous|current|former|past|prior|last|most recent|present))? (employer|company|job|role|position|employment|organization)\b/],
];

/** Places other than the one a rule is about ("authorized to work in the US and located in California?"). */
const PLACES = [
  "canada", "canadian", "united kingdom", "uk", "britain", "british", "england", "scotland", "wales", "european union", "eu", "europe", "european",
  "australia", "australian", "new zealand", "ireland", "india", "indian", "germany", "german", "mexico", "mexican", "brazil", "philippines",
  "singapore", "israel", "poland", "spain", "france", "netherlands", "portugal", "romania", "ukraine", "argentina", "colombia", "costa rica", "chile",
  "peru", "japan", "china", "chinese", "south africa", "nigeria", "kenya", "egypt", "turkey", "italy", "sweden", "norway", "denmark", "finland",
  "switzerland", "austria", "belgium", "czech republic", "czechia", "hungary", "serbia", "croatia", "greece", "bulgaria", "estonia", "latvia",
  "lithuania", "uae", "united arab emirates", "saudi arabia", "qatar", "pakistan", "bangladesh", "vietnam", "thailand", "malaysia", "indonesia",
  "korea", "taiwan", "hong kong", "russia", "venezuela", "iran", "cuba", "syria", "sudan", "belarus", "north korea", "latam", "latin america", "emea", "apac",
  "alabama", "alaska", "arizona", "arkansas", "california", "colorado", "connecticut", "delaware", "florida", "georgia", "hawaii", "idaho", "illinois",
  "indiana", "iowa", "kansas", "kentucky", "louisiana", "maine", "maryland", "massachusetts", "michigan", "minnesota", "mississippi", "missouri",
  "montana", "nebraska", "nevada", "new hampshire", "new jersey", "new mexico", "new york", "north dakota", "ohio", "oklahoma", "oregon",
  "pennsylvania", "rhode island", "south carolina", "south dakota", "tennessee", "texas", "utah", "vermont", "virginia", "washington",
  "west virginia", "wisconsin", "wyoming",
];

/** Filler words that never change what a question asks. */
const STOP = new Set(("a an the you your yours yourself are is am was were be been being do does did will would can could should shall may might must " +
  "of to in for with and or on at by from as into about over per via than then that this these those it its it s there here " +
  "we us our ours they them their i me my mine he she his her what which who whom whose when where how why whether " +
  "please kindly select choose enter provide indicate specify list share let know tell confirm answer check box field question questions " +
  "yes no y n n a na optional required mandatory currently current presently now today also any all each every some such so just " +
  "have has had having get got e g eg ie etc").split(" "));

// "Yes/No" in a label is a hint about the answer box, not a "no" in the question
const HINTS = /\b(yes (or |and )?no|y n|yes no|no yes|true (or )?false)\b/g;

export type GateMode = { record?: (id: string, words: string[]) => void } | undefined;
let mode: GateMode;
/** scripts/build-vocab.ts: record the words of every structurally plain answered question instead of checking them. */
export function setGateMode(m: GateMode): void {
  mode = m;
}

/** The words a rule's pattern names (negative look-aheads left out: those are words it refuses). */
export function ruleWords(re: RegExp): string {
  const s = re.source;
  let out = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\") {
      out += /[a-zA-Z]/.test(s[i + 1] ?? "") ? " " : s[i + 1] ?? "";
      i++;
      continue;
    }
    if (s.startsWith("(?!", i) || s.startsWith("(?<!", i)) {
      let depth = 0;
      let cls = false;
      for (; i < s.length; i++) {
        const ch = s[i]!;
        if (ch === "\\") { i++; continue; }
        if (cls) { if (ch === "]") cls = false; continue; }
        if (ch === "[") cls = true;
        else if (ch === "(") depth++;
        else if (ch === ")" && --depth === 0) break;
      }
      out += " ";
      continue;
    }
    out += /[a-z0-9 ]/i.test(s[i]!) ? s[i] : " ";
  }
  return " " + out.toLowerCase().replace(/\s+/g, " ").trim() + " ";
}

const cache = new Map<string, { words: string; turns: Set<string> }>();
function info(re: RegExp, prefix: string) {
  const id = ruleId(re, prefix);
  let i = cache.get(id);
  if (!i) {
    const words = ruleWords(re);
    i = { words, turns: new Set(TURN.filter(([, t]) => t.test(words)).map(([k]) => k)) };
    cache.set(id, i);
  }
  return { id, ...i };
}

/** A word the rule names: the same word, or a longer form of a stem it names ("relocat" -> "relocation"). */
function named(w: string, words: string): boolean {
  if (words.includes(` ${w} `)) return true;
  for (let j = w.length - 1; j >= 4; j--) if (words.includes(` ${w.slice(0, j)} `)) return true;
  return false;
}

export interface GateOpts {
  /** turn words the rule takes although its pattern does not name them; "place" = any country or state; "if" = condition sentences */
  allow?: readonly string[];
  /** more words the rule knows (a list of skills it reads) */
  words?: string;
  /** her own word-for-word answer to this exact question: no gate */
  off?: boolean;
}

// fixed phrases that hold a turn word but do not turn the question: "N/A if not applicable", "including but not limited to"
const PHRASES = /\b(n a )?if not applicable\b|\bif not\b(?! applicable)|\bnot applicable\b|\bif applicable\b|\b(including )?(but )?not limited to\b|\bif (you are )?not (currently )?(local|based|located|living)( (in|to|near))?\b|\bwithout (any )?restrictions?\b|\b(or )?(enter|type|write|put) n a if .*$/g;
// a sentence that only says what to write in a follow-up ("If yes, please specify", "Enter N/A if none")
const FOLLOW_UP = /^(\W*)(if (yes|so|applicable|referred)\b|if not,|(enter|type|write|put) .*\bn ?\/? ?a\b)/i;

/** Why the answer does not stand, or undefined when it does. */
export function gateFail(label: string, re: RegExp, prefix = "", opts: GateOpts = {}, company = ""): string | undefined {
  if (opts.off) return undefined;
  const base = info(re, prefix);
  const r = { ...base, words: base.words + (opts.words ?? "") + " " + norm(company) + " " };
  const allow = new Set(opts.allow ?? []);
  const raw = label.replace(/\s+/g, " ").trim();
  // (a) one plain question
  const sentences = raw.split(/(?<=[.?!])\s+(?=\S)/).filter((x) => /[a-z]{2}/i.test(x));
  if (sentences.length > 1 && !allow.has("if") && !r.words.includes(" if ") && sentences.some((x) => !FOLLOW_UP.test(x) && /\b(if|unless|only|except|provided|should answer|answer (yes|no)|when)\b/i.test(x))) return "a condition in another sentence";
  if (raw.split("?").slice(1, -1).some((x) => !FOLLOW_UP.test(x.trim()) && (x.match(/[a-z]{2,}/gi) ?? []).length >= 3) && !allow.has("two")) return "two questions";
  const k = " " + norm(raw).replace(HINTS, " ").replace(PHRASES, " ") + " ";
  for (const [name, t] of TURN) if (t.test(k) && !r.turns.has(name) && !allow.has(name)) return `the word "${t.exec(k)![0]}"`;
  // "in the US or Canada": the US is one of the places offered, so her US answer holds ("and" would add a condition)
  const usOr = /\b(US|U\.S\.?|USA|United States|America)\b/.test(raw) && /\bor\b/.test(k) && !/\band\b/.test(k);
  if (!allow.has("place") && !usOr) {
    for (const p of PLACES) if (k.includes(` ${p} `) && !r.words.includes(` ${p} `)) return `the place "${p}"`;
  }
  // (b) every other word is one the rule has met before
  const left = [...new Set(k.split(" ").filter((w) => w.length > 1 && !/^\d+$/.test(w) && !STOP.has(w) && !named(w, r.words)))];
  if (mode?.record) {
    mode.record(r.id, left);
    return undefined;
  }
  const v = VOCAB[r.id];
  const known = v ? new Set(v.split(" ")) : new Set<string>();
  const unknown = left.filter((w) => !known.has(w));
  return unknown.length ? `words the rule was not written for: ${unknown.slice(0, 4).join(", ")}` : undefined;
}
