/**
 * Form question -> answer, in code (design 6 and 9). Never guesses: anything not covered by her fixed answers,
 * her profile or an answer she gave before (learned) comes back as "ask", and the job waits for her in Slack.
 */
import type { Answers, Profile } from "../core/config.js";
import type { FeedJob, Question } from "../core/types.js";
import { addDays } from "../core/time.js";
import { fmtMoney, midpoint, parsePay } from "./salary.js";
import { asksAboutAutomation, neverLearn, unsafeToKeep } from "./guards.js";
import { factAnswer, factValue, type Facts } from "./facts.js";
import { gateFail, type GateOpts } from "./gate.js";

export type Answer =
  | { kind: "value"; value: string | string[]; source: string }
  | { kind: "file"; file: "resume" | "cover" }
  | { kind: "skip"; reason: string } // optional field she leaves empty
  | { kind: "ask"; reason: string } // asked in Slack, saved to learned
  | { kind: "manual"; reason: string }; // do-it-yourself (e.g. required GitHub)

export interface AnswerContext {
  profile: Profile;
  answers: Answers;
  job: FeedJob;
  now: Date;
}

/** Key used for learned answers: lowercase words only, so small wording changes still match. */
export function questionKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/\*|\(required\)|\(optional\)/g, " ")
    // C++, C#, F#, .NET are other words than C, F, NET (seventh review X6: one saved answer served all of them)
    .replace(/(^|[^a-z0-9])c\+\+/g, "$1 cpp ").replace(/(^|[^a-z0-9])([cf])#/g, "$1 $2sharp ").replace(/(^|[^a-z0-9])\.net\b/g, "$1 dotnet ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const n = (s: string) => questionKey(s);


/** A learned answer for the same question asked in other words: the same meaningful words, only filler words
 *  ("are you", "please", "the") differ. One different word ("Java" / "Python") is a different question. */
// filler words only: "and", "or", "to", "than", "not", "without" change what is asked and are kept
const FILLER = new Set(["a", "an", "the", "you", "your", "do", "are", "is", "please", "what", "this", "have", "we", "us", "our", "be"]);

/**
 * A saved answer for the same question with other filler words: the same meaningful words in the same order
 * (seventh review B12: "manual to automation" vs "automation to manual", "Java and Python" vs "Java or Python").
 */
export function similarKey(key: string, keys: string[]): string | undefined {
  const seq = (k: string) => k.split(" ").filter((w) => w && !FILLER.has(w)).join(" ");
  const a = seq(key);
  if (a.split(" ").length < 2) return undefined;
  return keys.find((k) => seq(k) === a);
}

/** Pick the option that means `want`; null when none clearly does (then we ask, never guess). */
export function chooseOption(options: string[] | undefined, want: RegExp[]): string | null {
  if (!options?.length) return null;
  for (const re of want) {
    const hits = [...new Set(options.filter((o) => re.test(n(o))))];
    if (hits.length === 1) return hits[0]!;
  }
  return null;
}

/**
 * Her free-text reply -> one of the field's options (she types "yes, US citizen", the field says "US Citizen").
 * Exact match first, then the option whose words all appear in her text; null when unclear (then we ask again).
 */
export function matchOption(options: string[], text: string): string | null {
  const norm = (x: string) => n(x).replace(/\bunited states?( of america)?\b|\bu s a?\b|\busa\b/g, "us");
  const t = norm(text);
  const exact = options.find((o) => norm(o) === t);
  if (exact) return exact;
  const words = (x: string) => norm(x).split(" ").filter((w) => w.length > 1 || w === "a");
  const tw = new Set(words(text));
  // a one-word option (Yes, No, N/A, a letter) only when her reply starts with it and says nothing that turns it:
  // "Sure, no problem" is not "No", "I have tested a few" is not "N/A" (eighth review A3)
  const TURN = /\b(but|not|no|yes|except|unless|only|if|maybe|depends?|partly|partially|some|later|soon|yet)\b/;
  const one = (o: string) => {
    const w = norm(o);
    if (!t.startsWith(w + " ")) return false;
    const rest = t.slice(w.length + 1);
    return !TURN.test(rest) && !options.some((x) => x !== o && norm(x) && new RegExp(`\\b${norm(x)}\\b`).test(rest));
  };
  const hits = options.filter((o) => words(o).length && (words(o).length < 2 ? one(o) : words(o).every((w) => tw.has(w) || tw.has(w.replace(/s$/, "")))));
  if (hits.length === 1) return hits[0]!;
  if (hits.length > 1) {
    const best = hits.sort((a, b) => words(b).length - words(a).length);
    if (words(best[0]!).length > words(best[1]!).length) return best[0]!;
  }
  return null;
}

/** Her state in a list: "NC", "North Carolina", or "North Carolina, United States". */
const STATE_NAMES: Record<string, string> = { NC: "north carolina" };
const STATE_WANT = (c: AnswerContext): RegExp[] => {
  const st = c.profile.person.state.toLowerCase();
  const name = STATE_NAMES[c.profile.person.state.toUpperCase()];
  return [new RegExp(`^${st}$`), ...(name ? [new RegExp(`^${name}$`), new RegExp(`^${name}\\b`)] : [])];
};

// a plain Yes / No option only: "Yes, with sponsorship", "Yes, at my own expense", "No, but ..." say more than yes or no
// (seventh review B8); rules that know a qualifier pick that option themselves
import { NO_OPTS as NO, YES_OPTS as YES } from "./yesno.js";
// her US citizenship among status options: not "Non-US Citizen", "Not a U.S. Citizen", "Spouse of a US citizen" (eighth review A7)
const CITIZEN_OPTS = [/^(a )?(us|u s|united states) citizen( or national)?$/, /^(?!.*\b(non|not|spouse|requir\w*|sponsor\w*|pending|dual|of a|other)\b)(i am )?(an? )?(us|u s|united states) citizen\b/];

function yesNo(q: Question, yes: boolean, source: string, text?: string): Answer {
  if (q.options?.length) {
    const o = chooseOption(q.options, yes ? YES : NO);
    return o ? { kind: "value", value: o, source } : { kind: "ask", reason: "options do not match yes/no" };
  }
  if (q.type === "checkbox") return yes ? { kind: "value", value: "true", source } : { kind: "skip", reason: "unchecked" };
  return { kind: "value", value: text ?? (yes ? "Yes" : "No"), source };
}

function choice(q: Question, value: string, want: RegExp[], source: string): Answer {
  if (!q.options?.length) return { kind: "value", value, source };
  const o = chooseOption(q.options, want);
  return o ? { kind: "value", value: o, source } : { kind: "ask", reason: `no option matches "${value}"` };
}

/** Pattern, answer, and what the gate (gate.ts) lets this rule take beyond the words its pattern names. */
type Rule = [RegExp, (q: Question, c: AnswerContext) => Answer, GateOpts?];
/** A rule that looked closer and does not apply: the next rule is tried. */
const NEXT: Answer = { kind: "skip", reason: "next rule" };

const RULES: Rule[] = [
  // honesty: questions about automated / AI applicants are never answered by the system
  [/^/, (q) => (asksAboutAutomation(q.label) ? { kind: "manual", reason: "form asks if the application is automated or AI-written: she applies herself (her choice, 2026-12-08)" } : NEXT)],
  // a follow-up box to a question she answers "no" ("If yes, what type of sponsorship?", "If yes, name and relationship")
  [/^if (yes|so|applicable|you answered (yes|y)|you selected yes)\b/, (q) =>
    q.type !== "text" && q.type !== "textarea" ? NEXT
      : !/\b(sponsor\w*|visa|relat\w*|family|referr\w*|convict\w*|non ?compete|covenant|former(ly)? employ\w*|previously (employed|worked)|worked (for|at|here)|disabilit\w*|accommodat\w*|clearance|military)\b/.test(n(q.label)) ? NEXT
      : q.required ? { kind: "value", value: "N/A", source: "fixed" } : { kind: "skip", reason: "follow-up to a no" }],
  // files
  [/(resume|curriculum vitae)|\bcv\b/, (q) => (q.type === "file" || (q.type !== "text" && q.type !== "textarea" && /attach|upload/.test(n(q.label))) ? { kind: "file", file: "resume" } : { kind: "ask", reason: "resume as text" })],
  [/\bcover letter\b/, (q) => (q.required ? { kind: "file", file: "cover" } : { kind: "skip", reason: "optional cover letter" })],
  // identity
  // a box that asks for the legal name gets her legal first name, every other name box the name she goes by
  [/^(legal first name|first name legal|legal given name|(what is your )?legal first name|first name as (it )?appears on (a |your )?(government |legal )?(issued )?(id|identification|documents?))$/, (_q, c) => (c.profile.person.legalFirstName ? { kind: "value", value: c.profile.person.legalFirstName, source: "profile" } : { kind: "ask", reason: "legal first name" })],
  [/^(full )?legal name( first and last| first last| first middle last)?$|^(what is your )?full legal name( as it appears on (a|your) government (issued )?id)?$/, (_q, c) => (c.profile.person.legalFirstName ? { kind: "value", value: `${c.profile.person.legalFirstName} ${c.profile.person.lastName}`, source: "profile" } : { kind: "ask", reason: "legal name" })],
  // "I have a preferred name" / "Do you have a preferred name?": yes when she goes by another name than her legal one
  // (Crystal 2026-12-26: legal first name Ece, preferred name Crystal); the preferred-name box it opens gets Crystal
  [/^(i have|do you have|have) an? (different )?preferred (first )?name$/, (q, c) => (c.profile.person.legalFirstName && c.profile.person.legalFirstName !== c.profile.person.firstName ? yesNo(q, true, "profile") : NEXT)],
  [/^first name$|^given name$|^preferred (first )?name$/, (_q, c) => ({ kind: "value", value: c.profile.person.firstName, source: "profile" })],
  [/^(legal )?last name$|^family name$|^surname$/, (_q, c) => ({ kind: "value", value: c.profile.person.lastName, source: "profile" })],
  [/^(what is your )?preferred (first )?name$/, (_q, c) => ({ kind: "value", value: c.profile.person.firstName, source: "profile" })],
  [/^(full )?name( first and last| first last| first middle last)?$|^your name$|^name and surname$/, (_q, c) => ({ kind: "value", value: `${c.profile.person.firstName} ${c.profile.person.lastName}`, source: "profile" })],
  // "Valid Email" / "Retype Valid Email" (SuccessFactors), "Confirm email address": the same address again
  [/^(your )?(valid |primary |preferred )?(e ?mail|email address)( address)?$|^(confirm|retype|re ?type|re ?enter|repeat|verify)( your)?( valid)? (e ?mail|email address)( address)?$/, (_q, c) => ({ kind: "value", value: c.profile.person.email, source: "profile" })],
  [/\b(phone|mobile|cell|telephone)\b(?!.*\b(country|code|extension|ext|type|carrier)\b)(?<!\b(country|code) .*)/, (q, c) => phone(q, c)],
  // she is a US citizen (profile): status pickers get "US Citizen"
  [/^(what is your )?(current )?(work authori[sz]ation|citizenship|visa|immigration|work permit)( status)?( in the (united states|us|u s))?$/, (q) =>
    q.options?.length ? choice(q, "US Citizen", CITIZEN_OPTS, "profile") : { kind: "value", value: "US Citizen", source: "profile" }],
  // legal questions about her current employment terms: only she knows (asked once, then learned)
  [/non-?compete|restrictive covenant|garden leave|non-?solicit/, () => ({ kind: "ask", reason: "your non-compete / covenant situation" })],
  [/\b(country|city|location)\b.*\b(time ?zone)\b|\btime ?zone\b.*\b(country|city|location)\b/, (_q, c) => ({ kind: "value", value: `United States, ${c.profile.person.city}, ${c.profile.person.state}, Eastern Time (ET)`, source: "profile" })],
  [/^city$/, (q, c) => (q.options?.length ? NEXT : { kind: "value", value: c.profile.person.city, source: "profile" })],
  [/^(current )?(location|city)( city)?$|where (are you|you are) (currently )?(located|based)|where do you (currently )?reside( city state)?$/, (_q, c) => ({ kind: "value", value: `${c.profile.person.city}, ${c.profile.person.state}`, source: "profile" })],
  // where she lives, asked as a sentence (2026-12-23: these waited for her although the profile has the answer)
  [/^(what |which |in what |in which |please select (your )?)?(current |us |u s )?state (of (permanent |current |primary )?residence|(do |are )?you (currently |permanently |primarily )?(reside|live|living|located|based)( in)?)$|^state of residence$/,
    (q, c) => choice(q, c.profile.person.state, STATE_WANT(c), "profile")],
  [/^(what |which |in what |in which )?city (do |are )?you (currently )?(reside|live|living|located|based)( in)?$/, (q, c) => (q.options?.length ? NEXT : { kind: "value", value: c.profile.person.city, source: "profile" })],
  [/^town$|^(which|what) (town or city|city or town) are (you|your) (currently )?(based|located|living)( in)?$/, (q, c) => (q.options?.length ? NEXT : { kind: "value", value: c.profile.person.city, source: "profile" })],
  [/^(which|what) (us |u s )?state are you (currently )?(located|based|living)( in)?$/, (q, c) => choice(q, c.profile.person.state, STATE_WANT(c), "profile")],
  [/^(what is your )?current (location|city (and )?state)$/, (q, c) => (q.options?.length ? NEXT : { kind: "value", value: `${c.profile.person.city}, ${c.profile.person.state}`, source: "profile" })],
  [/^are you (currently )?(located|based) in the (us|u s|usa|united states)$/, (q) => yesNo(q, true, "profile")],
  // the employer she named herself once (saved answer "current or most recent employer")
  [/^(current )?(company|employer)( name)?$|^current (company|employer)( name)?$|^current or most recent (company|employer)$|\bname of your current (company|employer)\b/, (_q, c) => { const v = c.answers.learned["current or most recent employer"]; return v ? { kind: "value", value: v, source: "learned" } : NEXT; }],
  [/^(in )?(what|which) city (and |or )?state (do |are )?you (currently )?(reside|live|living|located|based)( in)?$/, (q, c) => (q.options?.length ? NEXT : { kind: "value", value: `${c.profile.person.city}, ${c.profile.person.state}`, source: "profile" })],
  [/^state( (or )?province( (or )?(territory|region))?)?$|^province$|^province or state$|^state or (territory|region)$|^(from )?which state will you be working( from)?$/, (q, c) => choice(q, c.profile.person.state, [new RegExp(`^${c.profile.person.state.toLowerCase()}$`), /^north carolina$/], "profile")],
  [/^(phone|mobile)( number)? country( code)?$|^country (calling )?code$|^select country calling code\b/, (q) => !q.options?.length ? { kind: "value", value: "+1", source: "profile" }
    : choice(q, "United States (+1)", [/^united states\b.*\b1$|^1 united states$/, /^1 us\b/, /^(us|usa)\b.*\b1$/, /^1$/, /^united states( of america)?$/, /^us$/], "profile")],
  [/^country$/, (q, c) => choice(q, c.profile.person.country, [/^united states( of america)?$/, /^us(a)?$/, /^united states\b(?! minor)/], "profile")],
  // a whole address asked in one box ("current address including street, city, state, ZIP and country")
  [/^(current )?location\b.*\b(city|state|zip( code)?)\b/, (q, c) => (q.options?.length ? NEXT : { kind: "value", value: `${c.profile.person.city}, ${c.profile.person.state}`, source: "profile" })],
  [/\baddress\b.*\b(street|city)\b.*\b(zip|postal)\b/, (q, c) => (c.profile.person.street && c.profile.person.zip && !q.options?.length ? { kind: "value", value: `${c.profile.person.street}, ${c.profile.person.city}, ${c.profile.person.state} ${c.profile.person.zip}, United States`, source: "profile" } : NEXT)],
  [/^(?!.*\b(street|city|including|service|government|usps|mail)\b)(\S+ ){0,5}\S*\b(zip|postal|zipcode|postcode)\b(\S* ?){0,5}$/, (q, c) => (c.profile.person.zip ? { kind: "value", value: c.profile.person.zip, source: "profile" } : q.required ? { kind: "ask", reason: "zip code" } : { kind: "skip", reason: "optional" })],
  // a whole mailing address in one box: street, city, state and zip
  [/\b(full|complete|legal) (mailing |home |residential |street )?address\b/, (q, c) => (q.options?.length ? NEXT : (c.answers.facts as Facts | undefined)?.address ? { kind: "value", value: String((c.answers.facts as Facts).address), source: "facts" } : (c.profile.person.street && c.profile.person.zip ? { kind: "value", value: `${c.profile.person.street}, ${c.profile.person.city}, ${c.profile.person.state} ${c.profile.person.zip}, United States`, source: "profile" } : NEXT))],
  [/^address including\b/, (q, c) => (c.profile.person.street && !q.options?.length ? { kind: "value", value: c.profile.person.street, source: "profile" } : NEXT)],
  [/^(?!.*\b(tests?|testing|suites?|including|if any)\b)(\S+ ){0,4}\S*\b(address (line )?2|apartment|apt|suite|unit)\b(\S* ?){0,3}$/, () => ({ kind: "skip", reason: "no second address line" })],
  [/^(home |street |mailing |residential )?address$|\b(street|address line|mailing address)\b/, (q, c) => (c.profile.person.street ? { kind: "value", value: c.profile.person.street, source: "profile" } : q.required ? { kind: "ask", reason: "street address" } : { kind: "skip", reason: "optional" })],
  // links (her rule: LinkedIn only when required; no GitHub/portfolio)
  [/\blinkedin\b/, (q, c) => (q.required && c.profile.person.linkedin ? { kind: "value", value: c.profile.person.linkedin, source: "profile" } : { kind: "skip", reason: "LinkedIn only when required" })],
  // a link box (not "have you used GitHub Actions?")
  [/\b(github|portfolio|personal (website|site)|website|blog)\b/, (q) => q.options?.length || q.type === "checkbox" || q.type === "radio" || /\bgithub actions\b/.test(n(q.label)) ? NEXT : (q.required ? { kind: "manual", reason: "required GitHub/portfolio link" } : { kind: "skip", reason: "optional link" })],
  // fixed answers
  [/\b(current|previous|prior|last|most recent|present)\b( \w+){0,2} (salary|compensation|pay|wage)\b(?!.*\b(expect\w*|desired|range|requirement)\b)/, () => ({ kind: "ask", reason: "current salary" })],
  // the unit of her pay, not an amount ("Desired Salary Type": Hourly / Yearly)
  [/\b(salary|pay|compensation) (type|basis|frequency|period)\b/, (q) => (q.options?.length ? choice(q, "Yearly", [/^year(ly)?$/, /^annual(ly)?$/, /\b(year|annual)/], "fixed") : { kind: "value", value: "Yearly", source: "fixed" })],
  // an employment-history section (Paylocity): pay and dates of a past job, not hers to give from her pay wishes
  [/^(starting|ending|start|end|final) (salary|pay|wage)$|^reason for leaving$/, () => ({ kind: "skip", reason: "employment history box" })],
  [/^(start|end) date$/, (q, c) => (c.job.ats === "paylocity" ? { kind: "skip", reason: "employment history box" } : NEXT)],
  [/^(?!.*\b(systems?|payroll|software|platforms?|modules?|applications?|tested|testing|benefits administration)\b).*(\b(salary|compensation)\b|\b(pay|rate)\b.*\b(expect|requirement|desired|range|target)|\b(desired|expected|target) (pay|rate)\b)/, (q, c) =>
    // two topics in one box ("current base salary and desired salary", "... and your notice period?"): hers (sixth review B18)
    /\b(current|present|last|previous)( base)? (salary|pay|compensation)\b.*\b(desired|expected|expectation)|\bnotice period\b|\bcontractor\b|\bfull employment\b|\bemployment type\b/.test(n(q.label)) ? { kind: "ask", reason: "two questions in one box" }
      // thousands asked ("in K", "$K", "000s", "LPA"): the full figure would read a thousand times too big (seventh review B10)
      : /\b(k|thousands?|000s|lpa|lakhs?|lacs?|crores?)\b/.test(n(q.label)) ? { kind: "ask", reason: "pay asked in thousands" } : salary(q, c), { allow: ["not", "other"] }],
  // not the start date of a past job ("Start date at your current employer", a bare "Start Date" in a history block)
  [/^(?!start date$)(?!.*\b(end date|graduat\w*|education|degree|school|year|month|current|previous|prior|former|past|employer|history)\b).*\b(start date|earliest (start|date)|when can you start|availability to start|notice period|available to start)\b/, (q, c) =>
    q.type === "number" ? { kind: "value", value: String(c.answers.startDate.daysFromToday), source: "fixed" }
      : q.type === "date" ? { kind: "value", value: addDays(c.now, c.answers.startDate.daysFromToday).toISOString().slice(0, 10), source: "fixed" }
      : !q.options?.length && /\bmm ?dd ?yyyy\b/.test(n(q.label)) ? { kind: "value", value: addDays(c.now, c.answers.startDate.daysFromToday).toISOString().slice(0, 10).replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$2/$3/$1"), source: "fixed" }
      : q.options?.length ? noticeOption(q, c.answers.startDate.daysFromToday) : { kind: "value", value: c.answers.startDate.text, source: "fixed" }],
  // work permission for another country only (her authorization is the US one): "authorized to work in Canada?" is No
  // and she would need sponsorship there (a "Yes" here would be untrue; found on an automatic send 2026-12-13)
  [/^(?!.*\b(united states|u s a?|usa|us|america|american)\b).*\b(canada|canadian|united kingdom|uk|britain|england|scotland|european union|eu|europe|australia|new zealand|ireland|india|germany|mexico|brazil|philippines|singapore|israel|poland|spain|france|netherlands|portugal|romania|ukraine|argentina|colombia|costa rica|chile|peru|japan|china|south africa|nigeria|kenya|egypt|turkey|italy|sweden|norway|denmark|finland|switzerland|austria|belgium|czech republic|czechia|hungary|serbia|croatia|greece|bulgaria|estonia|latvia|lithuania|uae|united arab emirates|saudi arabia|qatar|pakistan|bangladesh|vietnam|thailand|malaysia|indonesia|south korea|korea|taiwan|hong kong)\b/,
    (q) => /\b(require|need)\b.*\b(sponsor|visa)|\bsponsorship\b/.test(n(q.label)) ? yesNo(q, true, "fixed")
      : /\b(legally )?(authorized|eligible|authorised)\b.*\bwork\b|\bright to work\b|\bwork authori[sz]ation\b|\bwork permit\b/.test(n(q.label)) ? yesNo(q, false, "fixed")
      : NEXT],
  // "the country where this position is located": the posting's country decides (a German posting is not hers)
  // (eighth review A6: "country/province where this position is located", "country you are applying to", "your country
  // of hire", "the Country specified for this position", "the location this job is posted", "the job location")
  [/\bcountry( province)? (where|in which) (this |the )?(job|position|role|opportunity)( is)? (is )?(located|based|posted)\b|\bcountry( province)? (for which |in which |where |that )?you are applying\b|\b(country|location) (this|the) (role|job|position) is (based|located|posted)( in)?\b|\bwork in that country\b|\bcountry (specified|listed|named|selected) for (this|the) (job|position|role|opportunity)\b|\bcountry of (hire|employment|(this|the) (job|position|role))\b|\b(in|at) the job location\b|\blocation of (this|the) (job|position|role)\b/, (q, c) => {
    const where = jobCountry(c.job);
    if (where === undefined) return { kind: "ask", reason: "which country the job is in" };
    const us = where === "us";
    if (/\b(require|need)\b.*\b(sponsor|visa)|\bsponsorship\b/.test(n(q.label))) return yesNo(q, us ? c.answers.workAuthorization.needsSponsorship : true, "fixed");
    return yesNo(q, us ? c.answers.workAuthorization.authorized : false, "fixed");
  }],
  // a negated question ("confirm you do NOT require sponsorship", "any reason you would NOT be authorized"): turned round
  [/\b(do not|don t|will not|won t|not) (currently |now or in the future )?(require|need)\b.*\b(sponsor\w*|visa)\b/, (q, c) => yesNo(q, !c.answers.workAuthorization.needsSponsorship, "fixed")],
  [/\b(not|unable to) (be )?(legally )?(authori[sz]ed|eligible|able) to work\b/, (q, c) => yesNo(q, !c.answers.workAuthorization.authorized, "fixed")],
  // her authorization has no end date and is not a temporary visa
  [/\bwork authori[sz]ation\b.*\bexpir\w*|\bexpir\w*\b.*\bwork authori[sz]ation\b|\btemporary (visa|work (permit|authori[sz]ation)|status)\b|\bnon ?immigrant\b/, (q) => yesNo(q, false, "profile")],
  // "authorized to work ... WITHOUT sponsorship" asks for her authorization (yes), not for a need; "restrictions on
  // your right to work" is no (an audit of 2026-12-24 found both answered the wrong way round)
  [/\bwithout\b(?: \w+){0,6}? sponsor\w*/, (q, c) => yesNo(q, c.answers.workAuthorization.authorized && !c.answers.workAuthorization.needsSponsorship, "fixed")],
  [/\brestrictions?\b.*\b(right|authori[sz]ation|eligib\w*|ability) to work\b|\bwork (authori[sz]ation )?restrictions?\b/, (q, c) => yesNo(q, !c.answers.workAuthorization.authorized, "fixed")],
  [/\b(require|need)\b.*\b(sponsor|visa|immigration (support|assistance|help))|\bsponsorship\b/, (q, c) => yesNo(q, c.answers.workAuthorization.needsSponsorship, "fixed")],
  // a status asked in a text box ("Visa Status (H-1/GC/Citizen)"): her status, not "Yes"
  [/^(?!.*\b(require|need|sponsor\w*|expire\w*|expiration)\b).*\b(visa|immigration|citizenship|work authori[sz]ation|residency) status\b/, (q) => (q.options?.length ? NEXT : { kind: "value", value: "US Citizen", source: "profile" })],
  // status pickers asked as a sentence ("What is your current immigration status in the United States? (Select ...)")
  [/\b(immigration|citizenship|work authori[sz]ation|visa|residency) status\b/, (q) => (q.options?.length ? choice(q, "US Citizen", CITIZEN_OPTS, "profile") : NEXT)],
  // export control questions: the option that says she is a US citizen; "would you meet the requirements" is yes
  [/\bexport control|\bexport licen[cs]e\b|\bear controlled\b|\bitar\b/, (q) => /\blicen[cs]e\b.*\b(required|needed|need|necessary)\b|\b(require|need)\w* an? (export )?licen[cs]e\b/.test(n(q.label)) ? yesNo(q, false, "profile") : (q.options?.length && !chooseOption(q.options, YES) ? choice(q, "US Citizen", CITIZEN_OPTS, "profile") : yesNo(q, true, "profile"))],
  [/\bverification of (both )?(your )?(identity|authori[sz]ation)\b|\bverify (your )?(identity|employment eligibility)\b/, (q) => yesNo(q, true, "fixed")],
  [/\b(legally )?(authorized|eligible|authorised)\b.*\bwork\b|\bright to work\b|\bwork authori[sz]ation\b|^(are you|will you be) (legally )?able to work (lawfully )?in the (united states|us|u s)\b/, (q, c) => {
    // "Yes, and I will not require sponsorship ..." / "Yes, but I will require sponsorship ...": the one without sponsorship
    const o = q.options?.length && !c.answers.workAuthorization.needsSponsorship ? chooseOption(q.options, [/^yes\b(?=.*\b(not|no|without)\b.*\bsponsor)/]) : null;
    return o ? { kind: "value", value: o, source: "fixed" } : yesNo(q, c.answers.workAuthorization.authorized, "fixed");
  }],
  [/\bdo you (currently )?(live|reside) in the (united states|us|u s)\b/, (q) => yesNo(q, true, "profile")],
  [/^(are you )?(a )?legal (resident|residence)\b.*\b(united states|us|u s)\b/, (q) => yesNo(q, true, "profile")],
  // "is your country of citizenship or residence one of: North Korea, Syria, Iran, Cuba": no (US citizen in Raleigh)
  [/\b(citizen\w*|national|resident|residency)\b.*\b(north korea|syria|iran|cuba|crimea|donetsk|luhansk|belarus)\b/, (q) =>
    q.options?.length && !chooseOption(q.options, NO) ? (chooseOption(q.options, [/^none\b/, /\bnot applicable\b/]) ? choice(q, "None", [/^none\b/, /\bnot applicable\b/], "profile") : NEXT) : yesNo(q, false, "profile")],
  // "confirm that you reside and will work outside Mainland China and Russia": yes
  [/\b(reside|located|live|based|work\w*)\b.*\boutside\b.*\b(china|russia|mainland)\b/, (q) => yesNo(q, true, "profile")],
  // a country asked for: "Country of Citizenship", "Nationality"
  [/^(country|countries) of (citizenship|nationality)\b|^(citizenship|nationality)( country)?$|^(what is your )?(country of )?(citizenship|nationality)$/, (q, c) =>
    choice(q, c.profile.person.country, [/^united states( of america)?$/, /^us(a)?$/, /^united states\b(?! minor)/, /^american$/], "profile")],
  // "have you ever renounced / lost your US citizenship": no
  [/\b(renounc|revok|relinquish|forfeit)\w*\b.*\bcitizenship\b|\bcitizenship\b.*\b(renounc|revok|relinquish)\w*/, (q) => yesNo(q, false, "profile")],
  // citizen of another country, dual citizenship, "related to a citizen employee": not her plain US citizenship
  [/\bnon (us|u s|united states|american) citizen\b|\bnot a (us|u s|united states) citizen\b/, (q) => yesNo(q, false, "fixed")],
  [/\bdual citizen\w*|\bcitizen of (a|any|another) country\b|\bcountry other than\b|\bother citizenships?\b|\b(canadian|mexican|british|indian|chinese|european|eu|uk|turkish) citizen\w*/, () => ({ kind: "ask", reason: "citizenship of another country" })],
  [/^(?!.*\b(citizen facing|citizens services|applications?|products?|platforms?|systems?)\b).*\b(us |u s )?citizen(ship)?\b(?!.*\bemployee)/, (q) => (q.options?.length && !chooseOption(q.options, YES) ? choice(q, "US Citizen", CITIZEN_OPTS, "fixed") : yesNo(q, true, "fixed"))],
  // one list of "USA-NC", "CAN-ON", ...: her state in her country
  [/^(what|which) state and country (do |are )?you (currently )?(reside|live|living|located|based)( in)?$/, (q, c) => (q.options?.length ? choice(q, `USA-${c.profile.person.state}`, [new RegExp(`^(usa|us) ${c.profile.person.state.toLowerCase()}$`), new RegExp(`\\b${c.profile.person.state.toLowerCase()}\\b.*\\b(usa|united states)\\b`)], "profile") : NEXT)],
  [/^(what|which) country (do |are )?you (currently )?(reside|live|living|located|based)( in)?$|^country of residence$/, (q, c) => choice(q, c.profile.person.country, [/^united states( of america)?$/, /^us(a)?$/, /^united states\b(?! minor)/], "profile")],
  // she lives in Raleigh (US Eastern time): overlap questions with Eastern hours are yes
  [/\b(overlap\w*|work)\b.*\b(u s |us )?eastern (business )?(hours|time)\b|\beastern (time|hours)\b.*\boverlap/, (q) => yesNo(q, true, "profile")],
  [/^do you (currently )?reside (full time )?in the (united states|us|u s)$|^can you work (in this role )?from (within )?the (united states|us|u s)$/, (q) => yesNo(q, true, "profile")],
  [/^(are you|do you) (currently )?(located|based|living|live|reside) in\b(?!.*\b(only|outside)\b).*\b(united states|u s|usa)\b/, (q) => yesNo(q, true, "profile")],
  [/^(?!.*\b(time|when|how long|estimated|assistance|package|where|which)\b)(?!.*\brelocation (is )?not (offered|provided|available|supported)\b)(?!.*\bdo you (currently )?(live|reside)\b).*\brelocat/, (q, c) => relocation(q, c), { allow: ["place"] }],
  [/\b(under|younger than|below) (the age of )?(18|eighteen)\b/, (q) => yesNo(q, false, "fixed")],
  [/\b(18|eighteen) (years|yrs)\b.*\b(age|old|older)\b|\bat least 18\b|\bover 18\b|\b(over|above) the age of (18|eighteen)\b|\bage of (18|eighteen) or (older|over|above)\b|\b(18|eighteen) or (older|over|above)\b|\b18\+/, (q) => yesNo(q, true, "fixed")],
  // EEO (her own answers)
  [/^(?!.*\b(pronoun\w*|\w*pronouns?\w*|identity|orientation|inclusive|design|product|equity|bias|testing|tested|users?)\b).*(\bgender\b|\bsex\b)/, (q, c) => choice(q, c.answers.eeo.gender, [/^female$/, /^woman$/, /^(?!.*\b(trans\w*|male to|to male|non ?binary|but|and|or)\b)(.* )?(female|woman)\b/], "eeo")],
  [/\bhispanic\b|\blatino\b/, (q, c) => (c.answers.eeo.hispanicOrLatino ? yesNo(q, true, "eeo") : choice(q, "No", [...NO, /^(i am )?not hispanic( or latin\w*)?$/], "eeo"))],
  [/^(?!.*\b(race conditions?|test\w*|races)\b).*(\brace\b|\bethnicity\b)/, (q, c) => choice(q, c.answers.eeo.race, [/^white$/, /^white (not|non) hispanic( or latin\w*)?( origin)?$/, /^white\b(?!.*\b(hispanic|latin\w*|two|mixed|multi\w*|and|but)\b)/], "eeo")],
  // "I am not a veteran" before "not a protected veteran" ("I identify as a veteran, just not a protected veteran" is not hers)
  [/\bveteran\b/, (q, c) => choice({ ...q, options: q.options?.filter((o) => !/\b(am|identify as) an? (us |u s )?(protected )?veteran\b/i.test(o)) }, c.answers.eeo.veteran, [/^i am not a veteran\b/, /\bnot a veteran\b/, /^(i am )?not a protected veteran/, /\bdo not fall into\b/, ...NO], "eeo")],
  // "can you perform the essential functions ... with or without reasonable accommodation": yes, not the EEO answer
  [/\bessential (functions|duties)\b|\bwith or without (a )?reasonable accommodation\b/, (q) => yesNo(q, true, "fixed")],
  // "any accommodations you would like to request for the interviews?": none (her EEO answer: no disability)
  [/\baccommodations?\b.*\b(request|need|require)\w*\b|\b(request|need|require)\w*\b.*\baccommodations?\b/, (q, c) =>
    !/^no\b/i.test(c.answers.eeo.disability) && !/\bdo not have\b/i.test(c.answers.eeo.disability) ? NEXT
      : q.options?.length || q.type === "checkbox" ? yesNo(q, false, "eeo") : q.required ? { kind: "value", value: "No", source: "eeo" } : { kind: "skip", reason: "no accommodation needed" }],
  [/^(?!.*\b(test\w*|users?|accessib\w*|products?|design\w*|build\w*|applications?|insurance|benefits)\b).*\bdisabilit/, (q, c) => choice(q, c.answers.eeo.disability, [/^no i do not have a disability/, /\bdo not have a disability\b(?!.*\b(but|had|past|history)\b)/, ...NO], "eeo"), { allow: ["other"] }],
];

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Notice period / start lists ("Immediately", "15 days", "30 - 60 days"): the shortest that covers her days. */
function noticeOption(q: Question, days: number): Answer {
  // a range ("1-2 weeks", "0-2 weeks") holds her days when both ends are known; two that hold it are hers to pick
  const ranges: [string, number, number][] = [];
  for (const o of q.options ?? []) {
    const k = n(o);
    if (/^immediate/.test(k)) { ranges.push([o, 0, 0]); continue; }
    const m = /^(?:in |within |up to |less than )?(\d+|a|one)(?: (?:to )?(\d+))? (day|days|week|weeks|month|months)\b/.exec(k);
    if (!m) continue;
    const u = m[3]!.startsWith("week") ? 7 : m[3]!.startsWith("month") ? 30 : 1;
    const lo = /^\d+$/.test(m[1]!) ? Number(m[1]) : 1;
    ranges.push([o, m[2] ? lo * u : /^(up to|less than|within)/.test(k) ? 0 : lo * u, (m[2] ? Number(m[2]) : lo) * u]);
  }
  const holds = ranges.filter(([, lo, hi]) => lo <= days && days <= hi);
  if (holds.length === 1) return { kind: "value", value: holds[0]![0], source: "fixed" };
  if (holds.length > 1) return { kind: "ask", reason: "two start options fit" };
  // single values only: the first one she can meet
  const later = ranges.filter(([, lo, hi]) => lo === hi && lo >= days).sort((a, b) => a[1] - b[1]);
  return later[0] ? { kind: "value", value: later[0][0], source: "fixed" } : { kind: "ask", reason: "no start option fits" };
}

const FOREIGN = /\b(canada|canadian|united kingdom|uk|britain|england|scotland|european union|eu|europe|australia|new zealand|ireland|india|germany|mexico|brazil|philippines|singapore|israel|poland|spain|france|netherlands|portugal|romania|ukraine|argentina|colombia|costa rica|chile|peru|japan|china|south africa|nigeria|kenya|egypt|turkey|italy|sweden|norway|denmark|finland|switzerland|austria|belgium|czech republic|czechia|hungary|serbia|croatia|greece|bulgaria|estonia|latvia|lithuania|uae|united arab emirates|saudi arabia|qatar|pakistan|bangladesh|vietnam|thailand|malaysia|indonesia|south korea|korea|taiwan|hong kong)\b/;
const US_STATE_NAMES = /\b(alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming)\b/;
// state codes that are also country codes (DE Germany, IN India, CA Canada, IL Israel, ...)
const AMBIGUOUS = new Set(["AR", "CA", "CO", "DE", "ID", "IL", "IN"]);
const US_STATES = /\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/;

/** The posting's country from its location text: "us", "other", or undefined when it does not say. */
function jobCountry(job: AnswerContext["job"]): "us" | "other" | undefined {
  const loc = (job.location ?? "").trim();
  const k = n(loc);
  if (!k) return undefined;
  // "Poland (+1 more)": the other places are not shown, one may be the US (seventh review B1)
  if (/\(\s*\+\s*\d+\s*more\s*\)|\band \d+ more\b/i.test(loc) || loc.split(/;|\|| \/ /).length > 1) return undefined;
  // "US" in capitals ("Help us grow, Remote" is no country)
  if (/\b(US|USA|U\.S\.A?\.?|United States|America)\b/.test(loc) || /\b(united states|usa)\b/.test(k)) return "us";
  // US places before foreign names: "New Mexico", "New England", "China Grove, NC"
  if (US_STATE_NAMES.test(k) || /\bnew england\b/.test(k)) return "us";
  const code0 = /,\s*([A-Z]{2})\s*(?:\(|$|,)/.exec(loc)?.[1];
  if (code0 && US_STATES.test(code0) && !AMBIGUOUS.has(code0)) return "us";
  const k2 = k;
  if (FOREIGN.test(k2)) return "other";
  // a two-letter code that is also a country's ("Berlin, DE", "Pune, IN"): not known
  const code = US_STATES.exec(loc)?.[1];
  if (code && !AMBIGUOUS.has(code)) return "us";
  return undefined;
}

/** Her phone number only in a box that asks for it (not an essay about mobile testing, not a work or company phone). */
function phone(q: Question, c: AnswerContext): Answer {
  const k = n(q.label);
  if (q.options?.length) {
    // the country-code list beside the number box carries the same label ("Mobile {United States +1|...}")
    if (q.options.some((o) => /\+\s?\d/.test(o))) return choice(q, "United States +1", [/^united states\b.*\b1$/, /^(us|usa)\b.*\b1$/, /^\+?1$/], "profile");
    // "Phone Number {Yes - I consent to receiving text messages|No - ...}": her SMS answer
    const sms = (c.answers.facts as Facts | undefined)?.sms;
    if (q.options.some((o) => /\btext messag|\bsms\b/i.test(o)) && sms !== undefined) return yesNo(q, sms, "facts");
    return NEXT;
  }
  if (q.type === "textarea" || q.type === "checkbox" || q.type === "radio") return NEXT;
  if (/\b(work|company|office|business|employer|reference|references|manager|supervisor|emergency|time|when|screen|interview|testing|experience|apps?|devices?)\b/.test(k) || k.split(" ").length > 6) return NEXT;
  return { kind: "value", value: q.type === "phone" ? c.profile.person.phone.digits : c.profile.person.phone.display, source: "profile" };
}

/** Willing to relocate: yes, but never an option that says she already lives there or pays the move herself. */
function relocation(q: Question, c: AnswerContext): Answer {
  if (!q.options?.length) return yesNo(q, true, "fixed", c.answers.relocation);
  const ok = q.options.filter((o) => !/\b(own expense|my own cost|at my expense|not|unable|unwilling)\b/.test(n(o)));
  const o = chooseOption(ok, [/\b(willing|open|happy|able|plan) to relocat\w*\b/, /\bwill relocat\w*\b/]);
  if (o) return { kind: "value", value: o, source: "fixed" };
  const y = chooseOption(q.options, YES);
  if (y && /\b(live|living|local|located|based|reside|residing|currently in)\b/.test(n(y))) return { kind: "ask", reason: "relocation option says she lives there" };
  return yesNo(q, true, "fixed", c.answers.relocation);
}

function salary(q: Question, c: AnswerContext): Answer {
  const s = c.answers.salary;
  const k = n(q.label);
  // pay in another unit: an hourly box gets her hourly rate, a day rate or a choose-your-unit box is spelled out
  const hourly = /\b(hourly|hrly|per hour|an hour)\b/.test(k);
  const yearly = /\b(yearly|annual\w*|per year)\b/.test(k);
  if (/\b(day rate|daily|per day)\b/.test(k)) return { kind: "ask", reason: "day rate" };
  // "minimum salary expectation": the bottom of her range, one number
  if (/\b(minimum|lowest|least)\b/.test(k) && !hourly && !/\bmonth/.test(k) && !q.options?.length) return { kind: "value", value: q.type === "number" ? String(s.rangeMin) : fmtMoney(s.rangeMin), source: "fixed" };
  if ((hourly && yearly) || /\binclude (whether|the unit)\b|\bper project\b|\bhourly monthly\b/.test(k)) {
    // "Desired Pay Range (Hourly/Annual Salary)": her yearly figure, said as yearly
    if (q.options?.length) return chooseOption(q.options, [/^year(ly)?$/, /^annual(ly)?$/]) ? choice(q, "Yearly", [/^year(ly)?$/, /^annual(ly)?$/], "fixed") : { kind: "ask", reason: "pay in more than one unit" };
    if (q.type === "number") return { kind: "value", value: String(s.single), source: "fixed" };
    return { kind: "value", value: `${fmtMoney(s.rangeMin)} - ${fmtMoney(s.rangeMax)} per year`, source: "fixed" };
  }
  if (hourly) {
    const rate = (c.answers.facts as Facts | undefined)?.hourlyRate;
    if (!rate || q.options?.length) return { kind: "ask", reason: "hourly pay" };
    return { kind: "value", value: q.type === "number" ? String(rate) : `$${rate} per hour`, source: "facts" };
  }
  // her numbers are yearly: a monthly amount would be off by twelve
  if (/\bmonth(ly)?\b|\bper month\b/.test(n(q.label))) {
    const m = Math.round(s.single / 12 / 50) * 50;
    return q.options?.length ? { kind: "ask", reason: "monthly pay band" } : { kind: "value", value: q.type === "number" ? String(m) : fmtMoney(m), source: "fixed" };
  }
  // "the range is $90k-$110k: does it align with your expectations?" yes when her range reaches into it
  const inLabel = parsePay(q.label);
  if (inLabel && q.options?.length && chooseOption(q.options, YES) && /\b(align|aligns|acceptable|comfortable|meet|within|okay|ok|work for you)\b/.test(k)) {
    if (inLabel.unit !== "year") return { kind: "ask", reason: "hourly range in the question" };
    return yesNo(q, s.rangeMin <= inLabel.max, "fixed");
  }
  let pay = s.usePostingMidpoint ? parsePay(c.job.salary) : null;
  // a yearly question takes her yearly figures, not the posting's hourly midpoint
  if (pay && pay.unit === "hour" && yearly) pay = null;
  if (pay) {
    const mid = midpoint(pay);
    if (q.options?.length) return band(q, mid) ?? { kind: "ask", reason: "no salary band fits the posting midpoint" };
    if (q.type === "number") return pay.unit === "year" ? { kind: "value", value: String(mid), source: "posting midpoint" } : { kind: "ask", reason: "hourly posting, number field" };
    return { kind: "value", value: pay.unit === "hour" ? `${fmtMoney(mid)} per hour` : fmtMoney(mid), source: "posting midpoint" };
  }
  if (q.type === "number") return { kind: "value", value: String(s.single), source: "fixed" };
  if (q.options?.length) return band(q, s.single) ?? { kind: "ask", reason: "no salary band fits" };
  return { kind: "value", value: `${fmtMoney(s.rangeMin)} - ${fmtMoney(s.rangeMax)}`, source: "fixed" };
}

/** Salary dropdowns: the band that contains the amount. */
function band(q: Question, amount: number): Answer | null {
  for (const o of q.options ?? []) {
    const p = parsePay(o);
    if (p && p.unit === "year" && amount >= p.min && amount <= p.max) return { kind: "value", value: o, source: "salary band" };
  }
  return null;
}

/** Her fixed rules come first (honesty, links, pay, start date, EEO, ...); a learned answer only fills what the
 *  rules leave open, so an answer saved on one form can never override them. */
const YES_NO = /^(yes|no|y|n|true|false)[.!]?$/i;
const YES_NO_Q = /^(are|do|does|did|have|has|had|is|was|were|will|would|can|could|should|may|might|shall|must|i (have|am|agree|consent|confirm|certify|understand|acknowledge))\b/;

/**
 * The answer fits the box (sixth review B5, B6, B19): a date box takes a full date, a number box a number, and a
 * text or date box takes "Yes"/"No" only when the question is a yes/no question ("When does it expire?" never gets "No").
 */
export function fitsBox(q: Question, value: string | string[]): boolean {
  if (Array.isArray(value)) return true;
  const v = String(value).trim();
  if (q.type === "date") return /^\d{4}-\d{2}-\d{2}$|^\d{2}\/\d{2}\/\d{4}$/.test(v);
  if (q.type === "number") return /^-?\d+(\.\d+)?$/.test(v.replace(/[$,]/g, ""));
  if ((q.type === "text" || q.type === "textarea" || !q.type) && !q.options?.length && YES_NO.test(v)) return /\byes ?\/ ?no\b/i.test(q.label) || q.label.split(/[.?!:]\s+/).some((x) => YES_NO_Q.test(n(x)));
  return true;
}

export function answerFor(q: Question, c: AnswerContext): Answer {
  const a = answerRaw(q, c);
  return a.kind === "value" && !fitsBox(q, a.value) ? { kind: "ask", reason: `"${String(a.value)}" does not fit this box` } : a;
}

function answerRaw(q: Question, c: AnswerContext): Answer {
  // one date asked in three small boxes ("... - month", "... - day", "... - year"): answer the date, give the part
  const part = / - (month|day|year|mm|dd|yyyy)$/i.exec(q.label);
  if (part) {
    const whole = answerFor({ ...q, label: q.label.slice(0, part.index), type: "date", options: undefined }, c);
    const m = whole.kind === "value" && typeof whole.value === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(whole.value) : null;
    if (!m) return whole.kind === "value" ? { kind: "ask", reason: "a date" } : whole;
    const p = part[1]!.toLowerCase();
    const v = p.startsWith("y") ? m[1]! : p.startsWith("m") ? m[2]! : m[3]!;
    const src = (whole as { source: string }).source;
    if (!q.options?.length) return { kind: "value", value: v, source: src };
    // a list of days, months ("January") or years: the option that means the same number
    const o = q.options.find((x) => (/^\d+$/.test(x.trim()) && Number(x) === Number(v)) || (p.startsWith("m") && n(x).startsWith(MONTHS[Number(v) - 1]!)));
    return o ? { kind: "value", value: o, source: src } : { kind: "ask", reason: "a date" };
  }
  // a form that groups its address boxes under one heading reads as "City - Address line 2": the box is the city
  const grouped = /^(city|state|province|country|county|zip( code)?|postal code) - address( line)?( \d)?$/i.exec(q.label.trim());
  if (grouped) return answerFor({ ...q, label: grouped[1]! }, c);
  // "Location - City", "Address - ZIP": the part after the heading
  const under = /^(location|address|home address|current address|mailing address|residence) - (city|state|province|country|county|zip( code)?|postal code|street( address)?)$/i.exec(q.label.trim());
  if (under) return answerFor({ ...q, label: under[2]! }, c);
  // a label with a form's hash after it ("Have you been employed by Upstart before? 6faf413d")
  const hashed = /^(.*\S)\s+[0-9a-f]{8}$/.exec(q.label.trim());
  if (hashed && /[a-z]/i.test(hashed[1]!)) return answerFor({ ...q, label: hashed[1]! }, c);
  const key = questionKey(q.label);
  let ruled: Answer | undefined;
  // a rule that refused (the gate, or a work-permission rule that cannot tell) is not handed to looser rules below
  let held = false;
  for (const [re, f, g] of RULES) {
    if (!re.test(key)) continue;
    const a = f(q, c);
    if (a === NEXT) continue;
    ruled = a;
    // fail closed: a wording the rule was not written for leaves the box to her (gate.ts)
    const why = a.kind === "value" ? gateFail(q.label, re, "", g, c.job.company) : undefined;
    if (why) ruled = { kind: "ask", reason: `not sure what it asks (${why})` };
    held = ruled.kind === "ask" && (!!why || /\b(authori[sz]\w*|eligib\w*|sponsor\w*|visa|work permit|right to work|citizen\w*|country)\b/.test(key));
    break;
  }
  // a tick box takes only a tick: never a salary or a phone number
  if (ruled?.kind === "value" && q.type === "checkbox" && !/^(true|false)$/.test(String(ruled.value))) ruled = { kind: "ask", reason: "a tick box" };
  // a value typed into a list must be one of its options (a title list "Mr./Ms." labelled "First Name")
  if (ruled?.kind === "value" && q.options?.length && q.type !== "checkbox") {
    const vals = Array.isArray(ruled.value) ? ruled.value : [ruled.value];
    if (!vals.every((v) => q.options!.some((o) => n(o) === n(v)))) ruled = { kind: "ask", reason: `no option matches "${vals.join(", ")}"` };
  }
  if (ruled && ruled.kind !== "ask") return ruled;
  // her fact sheet, then wordings the model matched to one of her facts (only while that fact is unchanged)
  const fact = factAnswer(q, c, true, held);
  if (fact) return fact;
  if (held) return ruled!;
  const mapped = c.answers.factMap?.[key];
  // a model match passes the same guard as a learned answer (sixth review S1)
  if (mapped && !unsafeToKeep(q.label) && factValue(c.answers.facts as Facts | undefined, mapped.fact) === mapped.from) {
    if (!q.options?.length) return { kind: "value", value: mapped.answer, source: "facts (matched)" };
    const o = matchOption(q.options, mapped.answer);
    if (o) return { kind: "value", value: o, source: "facts (matched)" };
  }
  const learned = c.answers.learned[key] ?? c.answers.learned[similarKey(key, Object.keys(c.answers.learned)) ?? ""];
  if (learned !== undefined && !neverLearn(q.label)) {
    if (!q.options?.length && (q.type !== "checkbox" || /^(true|false)$/.test(learned))) return { kind: "value", value: learned, source: "learned" };
    const o = q.options?.length ? matchOption(q.options, learned) : null;
    if (o) return { kind: "value", value: o, source: "learned" };
  }
  if (ruled) return ruled;
  if (!q.required) return { kind: "skip", reason: "optional, not in her answers" };
  return { kind: "ask", reason: "new question" };
}
