/**
 * Her fact sheet (answers.yaml "facts", filled once on her questionnaire) -> answers for the recurring form
 * questions that are worded differently on every site: degree, clearance, background check, non-compete, SMS,
 * how she heard, hybrid or onsite elsewhere, years per skill, ...
 *
 * Pure (bundled into the Chrome extension with answers.ts). Never invents: a question only gets an answer when its
 * topic is clearly one of her facts and the fact is filled; otherwise undefined and the question goes to her (or
 * to the model mapping in factmap.ts, which may only point at one of these facts).
 */
import type { Question } from "../core/types.js";
import type { Answer, AnswerContext } from "./answers.js";
import { chooseOption, questionKey } from "./answers.js";
import { NO_OPTS, YES_OPTS } from "./yesno.js";
import { gateFail, ruleWords, type GateOpts } from "./gate.js";

export type YesNoAsk = "yes" | "no" | "ask";

export interface Facts {
  degree?: { level?: string; field?: string; school?: string; year?: string; city?: string; usEquivalent?: boolean; relevant?: boolean };
  clearanceEligible?: YesNoAsk;
  backgroundCheck?: boolean;
  drugTest?: boolean;
  /** "No" to every legal-history question (convictions, court orders, debarment, ...). */
  legalAllNo?: boolean;
  nonCompete?: boolean;
  /** Employers besides the ones on her resume; [] = none. */
  otherEmployers?: string[];
  /** Employers on her resume (a "worked for us before?" question from one of them goes to her). */
  resumeEmployers?: string[];
  relativesAtCompanies?: YesNoAsk;
  referred?: YesNoAsk;
  militaryOrGov5y?: boolean;
  /** Tick "information is true" / privacy / terms consent boxes. */
  attest?: boolean;
  hybridElsewhere?: YesNoAsk;
  onsiteElsewhere?: YesNoAsk;
  relocationAssistance?: YesNoAsk;
  /** She would like relocation help but does not need it: "will you need ..." is No. */
  prefersRelocationHelp?: boolean;
  /** Most travel she accepts, percent of time. */
  travelPercent?: number;
  employment?: ("fulltime" | "contract-w2" | "1099" | "c2c")[];
  hourlyRate?: number;
  /** What to write when current salary is required. */
  currentSalary?: string;
  county?: string;
  sms?: boolean;
  heardFrom?: "LinkedIn" | "Company website" | "Job board";
  interviewRecording?: boolean;
  /** undefined = she prefers not to say. */
  pronouns?: string;
  orientation?: string;
  english?: string;
  languages?: string[];
  aiTools?: string;
  industries?: string[];
  ledTeams?: "lead" | "mentor" | "no";
  accessibility?: boolean;
  mobile?: "both" | "ios" | "android" | "none";
  years?: Record<string, number>;
  /** Full street address with house number (the profile has the street only). */
  address?: string;
  /** Test tools and frameworks she names when asked (from her resume, confirmed by her). */
  tools?: string;
  testLanguages?: string;
  /** The language most of her test code is in. */
  mainLanguage?: string;
  reasonLeaving?: string;
  /** Short skills summary for "Skills" / "Top 3 skills" boxes. */
  topSkills?: string;
  countryFrom?: string;
  /** "Do you meet the basic qualifications?": yes, the "not sure" option, or ask her. */
  basicQuals?: "yes" | "unsure" | "ask";
  /** Companies she interviewed with in the last year ([] = none). */
  interviewedCompanies?: string[];
  /** Things she has done ("have you done X" questions; unticked = no): keys of DID below. */
  did?: string[];
  /** Answers to one exact question (company specific), by question key. */
  byQuestion?: Record<string, string>;
}

const n = questionKey;
// the same plain yes / no options as the rules (a qualified "Yes, with sponsorship" is not yes)
const YES = YES_OPTS;
const NO = NO_OPTS;
const DECLINE = [/\b(prefer not|don t wish|do not wish|choose not|decline|not to (say|disclose|answer)|rather not)\b/];

function yn(q: Question, yes: boolean): Answer | undefined {
  if (q.options?.length) {
    const o = chooseOption(q.options, yes ? YES : NO);
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }
  if (q.type === "checkbox") return yes ? { kind: "value", value: "true", source: "facts" } : { kind: "skip", reason: "unchecked (facts)" };
  return { kind: "value", value: yes ? "Yes" : "No", source: "facts" };
}
const tri = (q: Question, v: YesNoAsk | undefined) => (v === "yes" ? yn(q, true) : v === "no" ? yn(q, false) : undefined);
const val = (q: Question, v: string | undefined, want?: RegExp[]): Answer | undefined => {
  if (!v) return undefined;
  if (!q.options?.length) return { kind: "value", value: v, source: "facts" };
  const o = chooseOption(q.options, want ?? [new RegExp(`^${n(v)}$`), new RegExp(`\\b${n(v)}\\b`)]);
  return o ? { kind: "value", value: o, source: "facts" } : undefined;
};

/** The option whose year band holds `years` ("Less than 1 year", "3-4 years", "5+", "More than 10 years", "None"). */
export function yearBand(options: string[], years: number): string | undefined {
  const fits: [string, number, number][] = [];
  for (const o of options) {
    const k = n(o);
    // "0-6 months", "6-12 months": not a number of years (seventh review B2)
    if (/\b(months?|mos?|weeks?|days?)\b/.test(k)) continue;
    let lo: number | undefined, hi: number | undefined;
    let m: RegExpExecArray | null;
    if (/^(none|no experience|0)$/.test(k) || /^none\b/.test(k)) [lo, hi] = [0, 0];
    else if ((m = /\b(less than|under|fewer than|below) (\d+)/.exec(k)) || (m = /^<\s*(\d+)/.exec(o.trim()))) [lo, hi] = [0, Number(m[m.length - 1]) - 0.01];
    else if ((m = /\b(more than|over|above) (\d+)/.exec(k))) [lo, hi] = [Number(m[2]) + 0.01, Infinity];
    else if ((m = /^(\d+)\s*\+/.exec(o.trim())) || (m = /\b(\d+) (or more|and above|plus)\b/.exec(k))) [lo, hi] = [Number(m[1]), Infinity];
    else if ((m = /\b(\d+)\s*(?:-|to)\s*(\d+)\b/.exec(o.replace(/–/g, "-")))) [lo, hi] = [Number(m[1]), Number(m[2]) + 0.99];
    else if ((m = /^(\d+)( years?)?$/.exec(k))) [lo, hi] = [Number(m[1]), Number(m[1]) + 0.99];
    if (lo === undefined || hi === undefined) continue;
    if (years >= lo && years <= hi) fits.push([o, hi - lo, lo]);
  }
  // narrowest band first; among open bands ("1+", "5+", "7+") the highest floor she meets
  fits.sort((a, b) => a[1] - b[1] || b[2] - a[2]);
  return fits[0]?.[0];
}

/** Skill words of a "how many years" question -> her fact key. Most specific first. */
const SKILLS: [RegExp, string][] = [
  [/\bselenium\b/, "selenium"],
  [/\bplaywright\b/, "playwright"],
  [/\b(javascript|typescript|js|ts)\b/, "jsts"],
  [/\bjava\b/, "java"],
  [/\bpython\b/, "python"],
  [/\b(jmeter|performance|load)\b/, "perf"],
  [/\bapi\b|\bapis\b|\brest\b/, "api"],
  [/\bsql\b|\bdatabase\b/, "sql"],
  [/\bci ?cd\b|\bjenkins\b|\bpipelines?\b/, "cicd"],
  [/\bmanual\b/, "manual"],
  [/\b(ai|gen ai|genai|llm)\b/, "ai"],
  [/\b(automation|automated|sdet)\b/, "automation"],
  [/\b(qa|quality|testing|tester|test)\b/, "qa"],
];
/** Words a years question may hold besides its skill; any other word (WebRTC, RBAC, legal tech) and we do not answer. */
const YEAR_WORDS = new Set(
  ("how many years long have has had you your of experience exp do does did in with as a an the and or total overall relevant professional " +
    "hands on handson writing write maintaining maintain building build built designing working work worked using use used doing " +
    "test tests testing tester automation automated automating software qa quality assurance engineering engineer engineers sdet " +
    "strategy strategies framework frameworks scripts script production paid job role roles career industry field level " +
    "selenium playwright java javascript typescript js ts python jmeter performance load api apis rest sql database databases ci cd " +
    "jenkins pipeline pipelines manual ai gen genai llm web ui end to e2e e integration regression functional " +
    "written part internship co op coursework personal projects yourself that includes include including at least more than plus").split(" "),
);
function years(q: Question, f: Facts): Answer | undefined {
  const k = n(q.label);
  if (!/\b(how many years|years of|how long have you|number of years|years experience)\b/.test(k) && !/^(years of experience|experience in years|experience years)$/.test(k)) return undefined;
  if (!f.years) return undefined;
  if (k.split(" ").some((w) => w && !YEAR_WORDS.has(w) && !/^\d+$/.test(w))) return undefined;
  // two skills in one question ("Java and Python"): only when both have the same years on her sheet
  const named = [...new Set(SKILLS.filter(([re]) => re.test(k)).map(([, s]) => s))];
  const all = named.length ? named.map((s) => f.years![s]) : [f.years.qa];
  const y = all[0];
  if (y === undefined || all.some((x) => x !== y)) return undefined;
  if (q.options?.length) {
    const o = yearBand(q.options, y);
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }
  return { kind: "value", value: String(y), source: "facts" };
}

const LANGS = ["english", "turkish", "spanish", "french", "german", "portuguese", "italian", "russian", "ukrainian", "polish", "dutch", "arabic", "hindi", "chinese", "mandarin", "cantonese", "japanese", "korean", "vietnamese", "hebrew", "greek"];

/** A place in the question that is hers (Raleigh / NC / the Triangle): then a "can you come to our office" is yes. */
const HOME_AREA = /\b(raleigh|durham|cary|chapel hill|research triangle|triangle area|morrisville|apex|wake forest|garner|wake county)\b/;
/** Hers: a Raleigh-area name, or her state named with no other city ("located in NC"); "Charlotte, NC" is not home (sixth review B1). */
const HOME = { test: (k: string): boolean => HOME_AREA.test(k) || (/\b(north carolina|nc)\b/.test(k) && (/\bstates?\b/.test(k) || !/\b(?!(in|of|to|the|at|near|within|from|based|located|live|living|reside|residing|currently|state|states|area|our|an?|and|or|following|either)\b)[a-z]{3,} (nc|north carolina)\b/.test(k.replace(HOME_AREA, " ")))) };
const ABROAD = /\b(china|mainland|russia|beijing|shanghai|moscow|london|uk|united kingdom|england|toronto|vancouver|montreal|canada|dublin|ireland|berlin|munich|germany|amsterdam|netherlands|paris|france|madrid|spain|lisbon|warsaw|poland|bangalore|bengaluru|hyderabad|pune|india|singapore|sydney|melbourne|australia|tel aviv|israel|mexico city|sao paulo|tokyo|manila|krakow)\b/;
const PLACE_Q = /\b(office|onsite|on site|in person|in office|hybrid|commut\w*|local to|located in|based in|live in|living in|reside in)\b|\b(?!(your|my|the|this|that|an?|any|of|focus|expertise|technical|functional|subject|key|following|problem|same|each|every|one|which|what)\b)\w+ area\b/;

/** What the consent rule may confirm: her information is true, privacy, terms, use of her data. */
const CONSENT_OK = /\b(misrepresentation|falsification|false (statements|information)|omissions? of facts)\b|\bterms\b|\b(collect\w*|stor\w*|process\w*) (and \w+ )?(my|your) (responses|answers)\b|\b(information|answers|statements|responses|details)\b.*\b(true|accurate|correct|complete|truthful)\b|\b(true|accurate|correct|complete|truthful)\b.*\b(information|answers|statements)\b|\bprivacy (policy|notice|statement)\b|\bterms (of (use|service)|and conditions of (use|this (site|website|portal))|and conditions)\b|\b(process\w*|use|collect\w*|stor\w*|shar\w*) (of )?(my|your) (personal )?(information|data)\b|\bpersonal (information|data)\b|\bdata (protection|processing)\b|\bgdpr\b|\bauthorize (the )?investigation of (all )?statements\b|\bi will complete the eeo\b|^affirmation$|^acknowledge(ment)?$/;

// terms that bind her to a job or a contract are hers to accept (seventh review B7: "terms and conditions of employment")
const CONSENT_BIND = /\bterms (and conditions )?of (employment|(the |this |your )?(employment|offer|contract))\b|\bemployment (contracts?|agreements?|at will)\b|\bat will\b|\bcontracts?\b|\bcontractor agreements?\b|\baccept (the|this|our) offer\b|\bagreements?\b|\bbound by\b|\barbitration\b|\bnon ?disclosure\b|\bnda\b|\bnon ?compet\w*|\bseverance\b/;
/** "currently working in ...", "in the last five years": a time her sheet does not describe. */
export const TIME_NOW = /\b(currently|presently|right now|at present|these days|today)\b/;
export const TIME_WINDOW = /\b(last|past|previous|prior|recent|within( the)?( last| past)?) (\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|few|several)\b ?(\w+ )?(years?|months?|weeks?|days?|yrs)\b/;
const NUMW: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20 };
/** A question about now or a window of five years or less (no window: unknown period, false). */
function withinFive(k: string): boolean {
  const m = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty) (years?|yrs|months?)\b/.exec(k);
  if (m) { const v = /^\d+$/.test(m[1]!) ? Number(m[1]) : NUMW[m[1]!]!; return m[2]!.startsWith("month") ? v <= 60 : v <= 5; }
  return /\b(currently|presently|now|active duty|are you (a )?(member|serving))\b/.test(k);
}

const CONSENT_NO = /\b(i|we|you)( hereby)? (do not|don t|decline|refuse|withdraw|object|will not|won t|no longer|disagree)\b|^(no|do not|don t|decline|disagree)\b|\bopt out\b/;
const KIND_OF_BUSINESS = /^(software|consulting|robotics|health|healthcare|medical|technology|tech|systems?|solutions?|financial|finance|fintech|saas|startup|government|federal|defen[cs]e|staffing|insurance|media|gaming|game|energy|retail|ecommerce|e commerce|banking|bank|biotech|pharma\w*|telecom\w*|automotive|manufacturing|logistics|marketing|advertising|security|cybersecurity|cloud|data|ai|hardware|engineering|construction|education|edtech|legal|travel|hospitality|nonprofit|public|private|fortune|global|large|small|similar|competing|competitor|different|other|previous|tech\w*|it|us|u s|american|consumer|enterprise|b2b|b2c)$/;
const CONSENT_ABOUT_HER = /\b(i am|i m)( an?| the| currently| not| now)* (\w+ )?(applicant|employee|resident|citizen|member|veteran|student|contractor|located|based|living|over|under|eligible|authori[sz]ed|national)\b/;

type FactRule = [RegExp, (q: Question, f: Facts, c: AnswerContext) => Answer | undefined, GateOpts?];

/** "Have you done X?" topics -> key of her ticked list. A question naming several needs all of them. */
const DID: [RegExp, string][] = [
  [/\b(design\w*|build\w*|built|implement\w*|architect\w*|lead\w*|maintain\w*)\b.*\b(test )?automation frameworks?\b|\bautomated test frameworks?\b|\btest automation frameworks?\b/, "frameworks"],
  [/\btest strateg\w*\b/, "strategy"],
  [/\b(quality )?metrics\b|\bdefect data\b/, "metrics"],
  [/\blead\w* quality initiatives\b|\b(release )?risks? to (technical and business )?stakeholders\b/, "leadQuality"],
  [/\b(api and ui|ui and api) (testing|automation)\b|\bautomated api and ui\b/, "apiUi"],
  [/\b(ci ?cd|pipelines?)\b|\btriggered by commits\b|\bwithout manual execution\b/, "cicd"],
  [/\b(performance|load) test\w*\b/, "performance"],
  [/\b(aws|azure|gcp|google cloud|cloud platforms?)\b/, "cloud"],
  [/\bhl7\b|\bfhir\b/, "fhir"],
  [/\b(golang|go|rust)\b/, "goRust"],
  [/\benterprise applications?\b/, "enterprise"],
  [/\bai\b.*\b(entire|whole|full|end to end)\b.*\b(life ?cycle)\b/, "aiLifecycle"],
  [/\blegacy code\w*\b/, "legacy"],
  [/\b(crypto\w*|wallets?|dex|dexs|blockchain|web3)\b/, "crypto"],
  [/\b(young children|education products|learning products|edtech)\b/, "eduProducts"],
];

const FACT_RULES: FactRule[] = [
  // her answer to this exact question (company specific)
  [/./, (q, f) => {
    const v = f.byQuestion?.[n(q.label)];
    if (v === undefined) return undefined;
    if (!q.options?.length) return q.type === "checkbox" ? (/^(yes|evet|true)$/i.test(v) ? { kind: "value", value: "true", source: "facts" } : { kind: "skip", reason: "unchecked (facts)" }) : { kind: "value", value: v, source: "facts" };
    const o = q.options.find((x) => x === v) ?? q.options.find((x) => n(x) === n(v));
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }, { off: true }],
  // legal history (one employer asked eleven of these): all No when she said so
  [/\b(convicted|felony|misdemeanor|fugitive|indictment|court order|restraining|dishonorabl\w*|mental (defective|institution)|unlawful user|addicted|debarred|excluded by the oig|illegally or unlawfully)\b/,
    (q, f) => (f.legalAllNo ? yn(q, false) : undefined), { allow: ["other", "not", "two", "time"] }],
  [/\badmitted to the (united states|u s) under a nonimmigrant visa\b/, (q) => yn(q, false)], // US citizen (profile)
  // SMS before consent boxes
  // a box that asks the opposite ("Opt out of text messages", "Stop text messages") is hers (eighth review A5);
  // the usual "reply STOP to opt out" / "you can opt out at any time" inside a consent text does not count
  [/\bsms\b|\btext messag\w*|\btext you\b|\btexting\b|\bvia text\b|\bcontacted by text\b/, (q, f) => {
    if (f.sms === undefined) return undefined;
    const k = n(q.label)
      .replace(/\b(reply|text|send|msg|message)( the word)? stop\b[^.]*?\b(to )?(opt out|unsubscribe|cancel|end|stop)\b( at any time)?/g, " ")
      .replace(/\bto (opt out|unsubscribe|cancel)\b[^.]*?\b(reply|text|send)( the word)? stop\b/g, " ")
      .replace(/\b(you )?(can|may) (opt out|unsubscribe|cancel)( of [a-z ]+?)?( at any time)?\b/g, " ")
      .replace(/\bopt out at any time\b/g, " ");
    if (/\bopt(ing|ed)? ?out\b|\bstop\b|\bunsubscribe\w*\b|\bdo not\b|\bdon t\b|\bno longer\b|\bdecline\b|\bwithdraw\w*\b|\bunless\b/.test(k)) return undefined;
    return yn(q, f.sms);
  }],
  [/\bhow did you (first |initially )?(hear|learn|find out|find)\b|\bwhere did you (first )?(hear|find|learn|see)\b|^(job |referral )?source$|^how did you hear/, (q, f) => {
    if (!f.heardFrom || /\b(cause|bug|issue|problem|root|defect|flaky|error|failure)\b/.test(n(q.label))) return undefined;
    const want: Record<string, RegExp[]> = {
      // LinkedIn alone, not "LinkedIn Recruiter reached out" or "Social Media (LinkedIn, Facebook)" (sixth review B12)
      LinkedIn: [/^linked ?in$/, /^linked ?in (job )?(posting|post|ad|board|jobs?)$/],
      "Company website": [/\b(company|careers?) (web ?site|page|site)\b/, /\bcareers? page\b/, /^(our |company )?web ?site$/],
      // a job board in general, not Indeed by name (eighth review A9)
      "Job board": [/^job (sites?|boards?)$/, /^(online )?job (sites?|boards?|search)\b/, /\b(another|other|online) (online )?job (sites?|boards?)\b/, /\bjob (sites?|boards?|search)\b/, /\bjob posting on a site\b/],
    };
    if (!q.options?.length) return { kind: "value", value: f.heardFrom, source: "facts" };
    // only the source she named: a list without it (LinkedIn, "Ad on Website", ...) waits for her
    const o = chooseOption(q.options, want[f.heardFrom] ?? []);
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }],
  // background check / drug test
  [/\bbackground (check|screen\w*|investigation)\b|\breference checks?\b|\bcheck of (their|your) background\b/, (q, f) => (f.backgroundCheck === undefined || (!q.options?.length && q.type !== "checkbox" && /\b(date|when can|how soon|explain|describe)\b/.test(n(q.label))) || q.type === "textarea" ? undefined : yn(q, f.backgroundCheck)), { allow: ["if"] }],
  [/\bdrug (test\w*|screen\w*)\b/, (q, f) => (f.drugTest === undefined ? undefined : yn(q, f.drugTest))],
  // security clearance
  [/\bclassified environment\b/, (q, f) => (f.clearanceEligible === undefined ? undefined : q.options?.length ? val(q, "0", [/^0$/, /^none$/, /^0 years?$/]) : { kind: "value", value: "0", source: "facts" })],
  [/\bclearance\b/, (q, f) => {
    const k = n(q.label);
    const opts = q.options ?? [];
    // "do you hold / have an active clearance": she holds none (her saved answer)
    // a bare "Security clearance" / "Clearance level" asks what she holds (none); "eligible / obtain / willing" asks if she could get one
    if (/\b(denied|revok\w*|suspend\w*|terminat\w*|lost|expired)\b/.test(k)) return undefined;
    if (!/\b(eligib\w*|obtain\w*|able to (get|obtain)|willing|qualify|could you (get|obtain)|apply for)\b/.test(k))
      return opts.length ? val(q, "None", [/^none$/, /^no active clearance$/, /\bno (active )?clearance\b/, /^no$/]) : { kind: "value", value: "None", source: "facts" };
    if (!f.clearanceEligible || f.clearanceEligible === "ask") return undefined;
    const yes = f.clearanceEligible === "yes";
    if (opts.length) {
      const o = chooseOption(opts, yes ? [/\bi am eligible\b(?!.*\b(but|not|only|if)\b)/, ...YES] : [/\bineligible\b/, ...NO]);
      return o ? { kind: "value", value: o, source: "facts" } : undefined;
    }
    return yn(q, yes);
  }, { allow: ["if", "not", "two"] }],
  // non-compete and other agreements that restrict her
  [/\bnon ?compet\w*|\brestrictive covenants?\b|\bnon ?solicit\w*|\bpost employment restrictions\b|\b(agreements?|obligations?|commitments?|covenants?)\b.*\b(restrict|imped|interfer|preclud|limit|prohibit)\w*|\bbound by any agreements?\b/,
    // a question that also names confidentiality / NDA agreements: she may have one, so it is hers to answer
    (q, f) => (f.nonCompete === undefined || q.type === "textarea" || /\b(confidentiality|non ?disclosure|nda|proprietary information|dod|ethics|government|tell us|explain|describe|details|if (you (select|selected|answered) )?yes)\b/.test(n(q.label)) ? undefined : yn(q, f.nonCompete)), { allow: ["employer", "other", "two"] }],
  // worked for this company before
  [/\b(worked|work|been employed|employed|been an employee)\b.*\b(for|at|by|with)\b|\b(previous|former|current) .*\bemployee\b|\bunder a different name\b|\bas a contractor\b/, (q, f, c) => {
    const k = n(q.label);
    // a project for them as a client, or through another employer, is not on her sheet (seventh review B5)
    if (/\b(projects? (with|for)|clients?|on behalf of|at your current employer|vendors?|contractor for|through (an?|your) (agency|employer|vendor))\b/.test(k)) return undefined;
    const co = n(c.job.company).split(" ").filter((w) => w.length > 2 && !/^(inc|llc|ltd|corp|the|company|group|technologies|services)$/.test(w))[0];
    const initials = n(c.job.company).split(" ").filter((w) => w && !/^(inc|llc|ltd|corp|the|of|and)$/.test(w)).map((w) => w[0]).join("");
    const aboutThem = (co && new RegExp(`\\b${co}\\b`).test(k)) || (initials.length >= 2 && new RegExp(`\\b${initials}\\b`).test(k)) || /\b(us|our company|this company|subsidiar\w*|affiliat\w*)\b/.test(k)
      // "a Sony company" is about them, "a software company" asks about a kind of employer (eighth review A8)
      || (!!co && new RegExp(`\\ban? ${co}( \\w+)? company\\b`).test(k))
      // a parent's name ("a Sony company" on a PlayStation form): a capitalised name that is not a kind of business
      || (/\ban? ([A-Z][\w&.-]*) company\b/.test(q.label) && !KIND_OF_BUSINESS.test(n(/\ban? ([A-Z][\w&.-]*) company\b/.exec(q.label)![1]!)));
    if (!aboutThem || /\bhave you (ever )?(previously )?(applied|interviewed)\b|\breferr|\brelat(ed|ive)|\bfamily\b/.test(k)) return undefined;
    // an essay, or "have you worked with Playwright before": not about working for them
    if (q.type === "textarea" || (/\bworked with\b/.test(k) && !/\bworked with us\b/.test(k))) return undefined;
    if (f.otherEmployers === undefined) return undefined;
    const mine = [...(f.resumeEmployers ?? []), ...f.otherEmployers].map((e) => n(e));
    if (mine.some((e) => e && (n(c.job.company).includes(e) || e.includes(n(c.job.company))))) return undefined; // hers: she answers
    if (/\bcontractor\b/.test(k) && q.options?.length) return val(q, "No", [/^no$/]);
    return yn(q, false);
  }, { allow: ["employer", "other", "two", "if", "time"] }],
  [/\b(relat(ed|ive|ives)|family|spouses?|in ?laws?|close personal relationships?)\b.*\b(work\w*|employ\w*|employees?|staff)\b/, (q, f) => {
    if (f.relativesAtCompanies !== "no") return undefined;
    if (!q.options?.length && q.type !== "checkbox" && /\b(name|specify|list)\b/.test(n(q.label))) return q.required ? { kind: "value", value: "N/A", source: "facts" } : { kind: "skip", reason: "no relatives there (facts)" };
    return yn(q, false);
  }, { allow: ["spouse", "if", "employer", "not", "two"] }],
  [/\breferr(ed|al)\b/, (q, f) => {
    if (f.referred !== "no") return undefined;
    // a box for the referrer's name, email or code (not a yes/no question): empty, or N/A when required
    if (!q.options?.length && q.type !== "checkbox" && (/\b(name|who|code|email|e mail|id)\b/.test(n(q.label)) || !/^(were|was|are|have|did|do|is)\b/.test(n(q.label))))
      return q.required ? { kind: "value", value: "N/A", source: "facts" } : { kind: "skip", reason: "not referred (facts)" };
    return yn(q, false);
  }],
  [/\b(armed forces|reserves|national guard|military)\b|\bemployed by any (u s |us )?(federal|state)\b/, (q, f) =>
    // the fact covers the last five years: only a question about five years or less, or about now (seventh review B4)
    f.militaryOrGov5y === undefined || /\b(spouse|family member|dependent|support\w*|missions?|allied)\b/.test(n(q.label)) || !withinFive(n(q.label)) ? undefined : yn(q, f.militaryOrGov5y), { allow: ["time"] }],
  [/\binterview\b.*\brecord\w*|\brecord\w*\b.*\binterview\b/, (q, f) => (f.interviewRecording === undefined ? undefined : yn(q, f.interviewRecording))],
  // relocation assistance (the relocation rule in answers.ts leaves these out)
  [/\brelocation (assistance|package|support|help|benefits?)\b/, (q, f) =>
    tri(q, f.relocationAssistance) ?? (f.prefersRelocationHelp && /\b(need|require)\b/.test(n(q.label)) ? yn(q, false) : undefined)],
  [/\btravel\b/, (q, f) => {
    if (f.travelPercent === undefined || q.options?.some((o) => /%/.test(o))) return undefined;
    // "What % of travel are you open to?": the percent, not yes
    if (!q.options?.length && q.type !== "checkbox" && (/%|\bpercent\w*\b|\bhow much\b/.test(q.label.toLowerCase()) && !/(\d{1,3})\s*%/.test(q.label))) return { kind: "value", value: `Up to ${f.travelPercent}%`, source: "facts" };
    if (q.type === "textarea") return undefined;
    const p = /(\d{1,3})\s*%/.exec(q.label);
    return yn(q, f.travelPercent > 0 && (!p || Number(p[1]) <= f.travelPercent));
  }, { allow: ["other"] }],
  // employment type
  [/^(?!.*\b(1099|c2c|corp to corp)\b)(?=.*\bw ?2\b)/, (q, f) => (q.type === "textarea" ? undefined : f.employment ? yn(q, f.employment.some((e) => e === "fulltime" || e === "contract-w2")) : undefined)],
  [/\bc2c\b|\bcorp to corp\b/, (q, f) => (q.type === "textarea" || /\brate\b/.test(n(q.label)) ? undefined : f.employment ? yn(q, f.employment.includes("c2c")) : undefined)],
  [/\b1099\b|\bindependent contractor\b|\bindividual contractor\b/, (q, f) => {
    if (!f.employment || q.type === "textarea" || (/\brate\b/.test(n(q.label)) && !q.options?.length)) return undefined;
    // "as an individual or on behalf of an agency": she is an individual either way
    if (q.options?.length) return val(q, "Individual contractor", [/\bindividual\b/, /\bindependent\b/, /\bmyself\b/]);
    return yn(q, f.employment.includes("1099"));
  }],
  [/\b(expected|desired|target) (hourly )?rate\b|\bhourly rate\b|\brate in usd\b/, (q, f) => {
    if (!f.hourlyRate) return undefined;
    // a list of bands ("$40-50", "$50-60"): the band her rate is in, else nothing (a typed "$55 per hour" is no option)
    if (q.options?.length) {
      const o = q.options.find((x) => { const m = /(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/.exec(x.replace(/,/g, "")); return m && Number(m[1]) <= f.hourlyRate! && f.hourlyRate! <= Number(m[2]); });
      return o ? { kind: "value", value: o, source: "facts" } : undefined;
    }
    return { kind: "value", value: q.type === "number" ? String(f.hourlyRate) : `$${f.hourlyRate} per hour`, source: "facts" };
  }],
  [/\b(current|previous|prior|last|most recent|present)\b( \w+){0,2} (salary|compensation|pay|wage)\b(?!.*\b(expect\w*|desired|range|requirement)\b)/, (q, f) => {
    if (!f.currentSalary) return undefined;
    const digits = f.currentSalary.replace(/[^0-9]/g, "");
    return q.type === "number" ? (digits ? { kind: "value", value: digits, source: "facts" } : undefined) : q.options?.length ? undefined : { kind: "value", value: f.currentSalary, source: "facts" };
  }, { allow: ["employer"] }],
  [/^county$|\bcounty of residence\b|\b(what|which) county\b|^county - address/, (q, f) => val(q, f.county, f.county ? [new RegExp(`^${n(f.county)}$`), new RegExp(`^${n(f.county).replace(/ county$/, "")}( county)?$`)] : undefined)],
  // EEO extras
  [/\bpronouns?\b/, (q, f) => (q.options?.length ? (() => { const o = chooseOption(q.options, f.pronouns ? [/^she ?her$/, /\bshe ?her\b/] : DECLINE); return o ? ({ kind: "value", value: o, source: "facts" } as Answer) : undefined; })() : f.pronouns ? { kind: "value", value: f.pronouns, source: "facts" } : undefined)],
  [/\bsexual orientation\b/, (q, f) => (q.options?.length ? (() => { const o = chooseOption(q.options, f.orientation ? [new RegExp(`^${n(f.orientation)}$`), /^straight\b/] : DECLINE); return o ? ({ kind: "value", value: o, source: "facts" } as Answer) : undefined; })() : undefined)],
  // languages
  [/\benglish\b.*\b(proficien\w*|level|fluen\w*)|\b(proficien\w*|level|fluen\w*)\b.*\benglish\b/, (q, f) => val(q, f.english, f.english ? [new RegExp(`^${n(f.english)}`), new RegExp(`\\b${n(f.english)}\\b`)] : undefined)],
  [/\b(languages?)\b.*\b(speak|fluent\w*|fluently)\b|\bwhat languages\b/, (q, f) => (f.languages?.length && !q.options?.length ? { kind: "value", value: f.languages.join(", "), source: "facts" } : undefined)],
  [new RegExp(`\\b(proficien\\w*|fluen\\w*|speak)\\b.*\\b(${LANGS.join("|")})\\b`), (q, f) => {
    if (!f.languages?.length || q.options?.length && !chooseOption(q.options, YES)) return undefined;
    const k = n(q.label);
    const asked = LANGS.filter((l) => new RegExp(`\\b${l}\\b`).test(k));
    if (!asked.length) return undefined;
    const mine = f.languages.map((l) => n(l));
    // "English or Spanish": any of them; "both Turkish and Spanish": all of them (sixth review B8)
    // a level asked ("Upper-Intermediate English or higher", "or have professional proficiency"): hers (seventh review B3)
    if (/\b(intermediate|advanced|beginner|native|level|or higher|or above|a1|a2|b1|b2|c1|c2|professional proficiency|or have)\b/.test(k)) return undefined;
    // either-or only when "or" stands between two language names; otherwise every named language must be hers
    const either = new RegExp(`\\b(${LANGS.join("|")}) or (${LANGS.join("|")})\\b`).test(k);
    return yn(q, either ? asked.some((l) => mine.includes(l)) : asked.every((l) => mine.includes(l)));
  }],
  [/\b(what|which) ai (tools?|development tools?|assistants?)\b|\bai tools? (do|have) you (use|used)\b/, (q, f) =>
    f.aiTools && !/\bhow do you validate\b|\bhave you also\b|\band (what|how|why)\b|\bexample/.test(n(q.label)) ? { kind: "value", value: f.aiTools, source: "facts" } : undefined],
  // education
  [/^(highest )?(degree|level of education|education level|highest qualification( held)?|degree obtained( in progress)?|highest degree( earned| obtained)?)$|^highest (level of )?education( achieved| completed| level)?$|^(what is|what s) (the |your )?highest (level of )?(education|degree)( (level|you have))?( (completed|obtained|achieved|earned))?$/, (q, f) => {
    const d = f.degree;
    if (!d?.level) return undefined;
    if (!q.options?.length) return { kind: "value", value: d.level, source: "facts" };
    const bachelor = /bachelor/i.test(d.level);
    // a degree option only, not "Some Bachelor's coursework (no degree)" (eighth review A7)
    const DONE = String.raw`(?!.*\b(no degree|coursework|courses|incomplete|in progress|pursuing|currently|some|partial|enrolled|working towards?|candidate)\b)`;
    const want = bachelor ? [/^bachelor s( degree)?$/, new RegExp(String.raw`^${DONE}bachelor s\b`), new RegExp(String.raw`^${DONE}(\w+ )?bachelor`), /^b ?sc$|^bs$|^b s$/]
      : /master/i.test(d.level) ? [/^master s( degree)?$/, new RegExp(String.raw`^${DONE}(\w+ )?master`), /^m ?s$/] : [new RegExp(String.raw`^${DONE}.*(doctor|phd)`)];
    const o = chooseOption(q.options, want);
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }],
  [/^(school|school name|university|college|institution|school or university|name of (school|university|institution))$/, (q, f) =>
    val(q, f.degree?.school, f.degree?.school ? [new RegExp(`^${n(f.degree.school)}$`), new RegExp(`\\b${n(f.degree.school).split(" ")[0]}\\b`), /^other\b/] : undefined)],
  [/^(discipline|major|field of study|area of study|area of study major|course of study|degree field)$/, (q, f) => val(q, f.degree?.field, f.degree?.field ? [new RegExp(`^${n(f.degree.field)}$`)] : undefined)],
  [/\bgraduation (year|date)\b|\byear of graduation\b|^(year )?graduated$/, (q, f) => (q.type === "textarea" || /\b(history|school|degree|institution)\b/.test(n(q.label)) ? undefined : val(q, f.degree?.year))],
  [/^school location\b|\bschool (city|country)\b/, (q, f) => val(q, f.degree?.city)],
  [/^did you graduate$/, (q, f) => (f.degree?.level ? yn(q, true) : undefined)],
  [/^school type$/, (q, f) => (f.degree?.level && q.options?.length ? val(q, "University", [/^universit/, /^(college|university)$/, /\buniversit/, /^college$/]) : undefined)],
  [/\b(hold|have)\b.*\bbachelor s?( degree)?\b|^bachelor s? degree in\b/, (q, f) => {
    const d = f.degree;
    if (!d?.usEquivalent || !d.level) return undefined;
    if (/\b(relevant|related|computer|engineering|information technology)\b/.test(n(q.label)) && !d.relevant && !/\b(comput|software|information|engineer)/i.test(d.field ?? "")) return undefined;
    return yn(q, true);
  }],
  // years per skill (options are year bands)
  [/./, (q, f) => years(q, f), { words: " how many years long number experience " + SKILLS.map(([re]) => ruleWords(re)).join(" ") }],
  // her industries, team lead, accessibility, mobile: only plain "do you have / have you" yes-no questions
  [/^(do you have|have you|are you)\b(?!.*\b(tax|accounting|calculations?|spreadsheets?|excel|regulations?|reconciliation|standards?|interoperability|hl7|fhir|compliance|hipaa)\b).*\b(fintech|finance|financial (services|industry|sector|institutions?|products?)|banking|insurance|health ?care|healthcare|saas|software as a service|start ?up|early stage|medical device|samd)\b/, (q, f) => {
    if (!f.industries || q.type === "text" || q.type === "textarea") return undefined;
    const k = n(q.label);
    // past work in an industry only, no number of years asked ("10+ years in healthcare"), not "do you have health insurance"
    if (/\b\d+\s*\+?\s*(years?|yrs|months?)\b|\b(at least|more than|over|minimum of) \w+ (years?|yrs)\b/.test(k) || TIME_NOW.test(k) || TIME_WINDOW.test(k) || !/\b(experience\w*|worked|working|background|industry|domain|sector|space)\b/.test(k)) return undefined;
    const twoAll = !/\bor\b/.test(k);
    const has = (re: RegExp) => f.industries!.some((i) => re.test(i));
    const asked: boolean[] = [];
    if (/\b(fintech|finance|financial|banking)\b/.test(k)) asked.push(has(/fintech/));
    // asked.length 0 when only an unrelated word matched
    if (/\binsurance\b/.test(k)) asked.push(has(/insurance/));
    if (/\bhealth ?care\b|\bhealthcare\b/.test(k) && !/\bmedical device|samd\b/.test(k)) asked.push(has(/health/));
    if (/\bsaas\b|\bsoftware as a service\b/.test(k)) asked.push(has(/saas/));
    if (/\bstart ?up\b|\bearly stage\b/.test(k)) asked.push(has(/startup/));
    if (/\bmedical device\b|\bsamd\b/.test(k)) asked.push(has(/samd/));
    return asked.length ? yn(q, twoAll ? asked.every(Boolean) : asked.some(Boolean)) : undefined;
  }, { allow: ["other"] }],
  // "hands-on testing myself" vs "planned and led test cycles for other testers"
  [/\bdirects? other testers\b|\b(led|lead|leading|directed|managed)\b.*\btesters\b/, (q, f) => {
    if (!f.ledTeams || !q.options?.length || chooseOption(q.options, YES)) return undefined;
    const o = chooseOption(q.options, f.ledTeams === "lead" ? [/\b(planned|led|lead|directed)\b/] : [/\bhands on testing myself\b/, /\bhands on\b(?!.*\b(led|lead|planned)\b)/]);
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }],
  [/\b(led|lead|leading|directed|directing|managed|managing)\b.*\b(testers|test team|qa team|team of|qa engineers|other testers)\b/, (q, f) =>
    !f.ledTeams || q.options?.some((o) => !/^(yes|no)\b/i.test(o)) ? undefined : yn(q, f.ledTeams === "lead")],
  [/^(do you have|have you)\b.*\b(wcag|section 508|accessibility)\b/, (q, f) => (f.accessibility === undefined || q.type === "textarea" || q.type === "text" || q.label.includes(",") || /\b(remediat\w*|fixing)\b/.test(n(q.label)) ? undefined : yn(q, f.accessibility))],
  [/^(do you have|have you)\b.*\bmobile (app )?test\w*\b/, (q, f) => (f.mobile ? yn(q, f.mobile !== "none") : undefined)],
  // her full address (the profile street has no house number)
  [/^(your )?(physical|legal|home|mailing|residential|permanent|current) address$|^what is your (physical|home|legal|mailing|current) address$|^full address$/, (q, f) => (f.address && !q.options?.length ? { kind: "value", value: f.address, source: "facts" } : undefined)],
  [/^(what|which) (test |testing )?(automation )?(tools|frameworks|testing frameworks|test frameworks|automation tools)( have you| do you)( primarily| mostly)? (worked with|used|use)\b|^(what|which) testing frameworks have you\b/, (q, f) => (f.tools && !q.options?.length ? { kind: "value", value: f.tools, source: "facts" } : undefined)],
  [/^(what|which) programming languages (are you|do you)\b/, (q, f) => (f.testLanguages && !q.options?.length ? { kind: "value", value: f.testLanguages, source: "facts" } : undefined)],
  [/\b(which|what) (programming )?language do you (write|use) (most|mostly)\b|\blanguage do you write most of your test code\b/, (q, f) => {
    if (!f.mainLanguage) return undefined;
    if (!q.options?.length) return { kind: "value", value: f.mainLanguage, source: "facts" };
    const want = /typescript|javascript/i.test(f.mainLanguage) ? [/\b(javascript|typescript)\b/] : [new RegExp(`^${n(f.mainLanguage)}$`), new RegExp(`\\b${n(f.mainLanguage)}\\b`)];
    const o = chooseOption(q.options, want);
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }],
  [/^(skills|key skills|top (3|three) skills|highlight your (professional |technical |professional technical )?skills|technical skills)( highlight your top (3|three) skills)?$/, (q, f) => (f.topSkills && !q.options?.length ? { kind: "value", value: f.topSkills, source: "facts" } : undefined)],
  [/^reason for leaving$|^why (are you|did you) (leaving|leave|looking)\b/, (q, f) => (f.reasonLeaving && !q.options?.length ? { kind: "value", value: f.reasonLeaving, source: "facts" } : undefined)],
  [/^(what|which) country are you (from|originally from)$|^country of (origin|birth)$/, (q, f) => val(q, f.countryFrom, f.countryFrom ? [new RegExp(`^${n(f.countryFrom)}$`), /^others?$/] : undefined)],
  [/\b(meet|satisfy) (each of |all of )?the (basic|minimum|required) qualifications\b/, (q, f) => {
    if (f.basicQuals === "yes") return yn(q, true);
    if (f.basicQuals === "unsure" && q.options?.length) { const o = chooseOption(q.options, [/\bnot sure\b|\bunsure\b/]); return o ? { kind: "value", value: o, source: "facts" } : undefined; }
    return undefined;
  }],
  [/\b(previously|ever) interviewed with\b|\binterviewed (with|at) .* (before|within|in the past)\b/, (q, f, c) => {
    if (!f.interviewedCompanies) return undefined;
    const co = n(c.job.company);
    return f.interviewedCompanies.some((x) => n(x) && (co.includes(n(x)) || n(x).includes(co))) ? undefined : yn(q, false);
  }],
  [/^(current |most recent )?(position|job title|title|current title|current job title)$/, (q, f) => (f.resumeEmployers?.length && !q.options?.length ? { kind: "value", value: "QA Automation Engineer", source: "facts" } : undefined)],
  // "Current Salary" asked as a currency and a period list
  [/\b(current|previous|present) (base )?(salary|compensation|pay)\b/, (q, f) => {
    if (!f.currentSalary || !q.options?.length) return undefined;
    const o = chooseOption(q.options, [/^(us dollar|usd|united states dollar)\b/, /\bus dollar\b|\busd\b/, /^year(ly)?$/, /^annual(ly)?$/]);
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }],
  // "Do you have 2+ years of ...", "more than 4 years of exp": her years against the number asked
  [/\b(\d+)\s*\+?\s*(years|yrs)\b|\b(at least|more than|over|minimum of) (\d+) (years|yrs)\b/, (q, f) => {
    if (!f.years || q.type === "textarea" || (q.options?.length && !chooseOption(q.options, YES))) return undefined;
    const k = n(q.label);
    if (!/^(do|have|are|did)\b/.test(k) || /\bhow many\b/.test(k)) return undefined;
    const rest = k.replace(/\b\d+\b/g, " ").split(" ").filter((w) => w && !YEAR_WORDS.has(w) && !/^(do|you|have|has|are|of|exp|experience|years|yrs|in|with|a|the|least|more|than|over|minimum|focused|on|or|and|plus|that|includes|yourself|writing|software|including|engineering)$/.test(w));
    if (rest.length) return undefined;
    const nums = [...q.label.matchAll(/(\d+)\s*\+?\s*(?:years|yrs)/gi)].map((m) => Number(m[1]));
    const need = Math.max(...nums, ...[...k.matchAll(/\b(?:at least|more than|over|minimum of) (\d+)/g)].map((m) => Number(m[1]) + (/more than|over/.test(m[0]) ? 0.01 : 0)));
    const skill = SKILLS.find(([re]) => re.test(k))?.[1] ?? "qa";
    const have = f.years[skill] ?? f.years.qa;
    return have === undefined || !Number.isFinite(need) ? undefined : yn(q, have >= need);
  }],
  [/^(have you|do you) (used|use)\b.*\b(gen ?ai|genai|generative ai|ai) (tools?|assistants?)\b.*\b(testing|development|work)\b/, (q, f) => (f.years?.ai !== undefined ? yn(q, f.years.ai > 0) : undefined)],
  [/\bexperience level with\b.*\b(selenium|playwright)\b/, (q, f) => {
    const y = Math.max(f.years?.selenium ?? 0, f.years?.playwright ?? 0);
    if (!q.options?.length || !y) return undefined;
    const o = chooseOption(q.options, y >= 2 ? [/\bdemonstrable\b/, /\bextensive\w*\b/, /\bexpert\b/] : [/\bnot extensively\b/]);
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }],
  // a contract at a stated hourly rate: yes when it is at least her rate and she takes contracts
  [/\b\d+( \d+)? (hour|hr)\b|\bper hour\b/, (q, f) => {
    const m = /\$\s?(\d+(?:\.\d+)?)\s*(?:\/|per)\s*(?:hour|hr)/i.exec(q.label);
    if (!m || !f.hourlyRate || !f.employment || !/\bcontract\b/i.test(q.label)) return undefined;
    return yn(q, Number(m[1]) >= f.hourlyRate && f.employment.includes("contract-w2"));
  }],
  // a location list with a "willing to relocate" choice (no yes/no)
  [/\b(work )?location\b|\bwhich of the following applies\b/, (q, f) => {
    if (!q.options?.length || chooseOption(q.options, YES) || f.onsiteElsewhere !== "yes" || q.options.some((o) => HOME.test(n(o)))) return undefined;
    const o = chooseOption(q.options, [/\bwilling to relocate\b/, /\bwill relocate\b/]);
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }, { allow: ["place"] }],
  // "select which office is within commuting distance of your current home address" (Akoya): the one in her own area,
  // when exactly one is. Any other wording around it does not change that, so the word gate is off.
  [/\bwhich (of (our|the|these) )?(offices?|locations?|city|cities|hubs?)\b.*\b(commuting|driving) distance\b.*\b(home|you|your)\b/, (q) => {
    const near = (q.options ?? []).filter((o) => HOME_AREA.test(n(o)) && !/\b(not|none|except)\b/.test(n(o)));
    return near.length === 1 ? { kind: "value", value: near[0]!, source: "facts" } : undefined;
  }, { off: true }],
  // "are you within driving distance of one of our hub cities?" with a "none of these" choice
  [/\b(driving|commuting) distance\b|\bwithin reason(able)? (distance|driving)\b/, (q) => {
    if (!q.options?.length || q.options.some((o) => HOME.test(n(o)))) return undefined;
    const o = chooseOption(q.options, [/\bdo not live\b|\bnot within\b|\bnone of\b|\bnot in (driving|commuting) distance\b/]);
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }],
  // multi-choice "which of these have you done QA for" with a "none of these"
  [/\b(which|select all) .*\b(have you|you have) (done|worked on|tested)\b|\bhave you done qa for\b/, (q, f) => {
    if (!f.did || !q.options?.length) return undefined;
    const picked = q.options.filter((o) => { const hits = DID.filter(([re]) => re.test(n(o))); return hits.length && hits.every(([, key]) => f.did!.includes(key)); });
    if (picked.length) return { kind: "value", value: q.type === "multiselect" || q.type === "checkbox" ? picked : picked[0]!, source: "facts" };
    if (q.options.every((o) => DID.some(([re]) => re.test(n(o))) || /\bnone\b/.test(n(o)))) { const none = chooseOption(q.options, [/\bnone\b/]); return none ? { kind: "value", value: none, source: "facts" } : undefined; }
    return undefined;
  }],
  // "have you done X" from her ticked list: every topic named must be one of hers
  [/^(do you have|have you|are you familiar|experience|hands on experience|ability to|bachelor)\b|\bexperience\b.*\?$/, (q, f) => {
    if (!f.did || q.type === "textarea" || (q.options?.length && !chooseOption(q.options, YES))) return undefined;
    const k = n(q.label);
    const hits = DID.filter(([re]) => re.test(k)).map(([, key]) => key);
    if (!hits.length) return undefined;
    if (hits.every((h) => f.did!.includes(h))) return yn(q, true);
    // "no" only when the question is about one topic alone (a list of several topics may be met in part)
    return hits.length === 1 ? yn(q, false) : undefined;
  }],
  // offices in another place: hybrid / onsite (Raleigh-area questions are yes)
  [PLACE_Q, (q, f) => {
    const k = n(q.label);
    // work permission questions belong to the authorization rules ("work authorization for the country this role is based in")
    if (/\b(authori[sz]\w*|eligib\w*|sponsor\w*|visa|work permit|right to work|citizen\w*)\b/.test(k)) return undefined;
    // "local to our office" names no place: hers only if she knows where it is (sixth review B2)
    const named = HOME.test(k) || /\b[a-z]+ (area|office|city|metro)\b/.test(k.replace(/\b(our|the|your|this|an?|any|that|its|their|company|main|local|nearest|closest|home|head) (area|office|city|metro)\b/g, " ")) || /\b(in|to|near|of) (?!(our|the|your|this|an?|any|person|office|site|hybrid|work|commute|relocate)\b)[a-z]+/.test(k);
    if (/\b(united states|u s|usa|us|america)\b/.test(k) && !/\b(office|hybrid|onsite|on site|commut)\b/.test(k)) return undefined;
    if (/^(which|what|where|how|in which|in what)\b/.test(k)) return undefined; // asks for a place, not yes/no
    const home = HOME.test(k);
    // an office abroad: her work permission is the US one, so it is hers to answer
    if (ABROAD.test(k) || /\b(accommodat\w*|interview\w*)\b/.test(k)) return undefined;
    // "able to commute to our Dallas office" while she would move for it: the answer depends on that move, hers to give
    if (!home && /\bcommut\w*\b/.test(k) && !/\b(relocat\w*|local|located|based|live|living|reside)\b/.test(k) && !(q.options ?? []).some((o) => /\brelocat/.test(n(o))) && (/\bhybrid\b/.test(k) ? f.hybridElsewhere : f.onsiteElsewhere) === "yes") return undefined;
    const reloc = q.options?.length ? chooseOption(q.options.filter((o) => !/\b(own expense|my own cost|at my expense)\b/.test(n(o))), [/\bwilling to relocate\b/, /\bwill relocate\b/, /\brelocat\w*\b(?!.*\bnot\b)/]) : null;
    // "Are you (currently) local to / based in <place>?", "currently local and commutable": where she lives now
    const livesQ = /^(are you|do you)( currently)? (local|located|based|live|living|reside|residing)\b/.test(k) || /\bcurrently (local|located|based|living|residing)\b/.test(k) || /\b(are|do) you (currently )?(live|reside|located|based)\b/.test(k);
    if (livesQ && !named) return undefined;
    if (livesQ && !home && reloc && (/\bhybrid|commut|office\b/.test(k))) {
      const v = /\bhybrid\b/.test(k) ? f.hybridElsewhere : f.onsiteElsewhere;
      return v === "yes" ? { kind: "value", value: reloc, source: "facts" } : undefined;
    }
    if (livesQ && !/\b(willing|if required)\b/.test(k)) return q.options?.length && !chooseOption(q.options, home ? YES : NO) ? undefined : yn(q, home);
    if (home) return yn(q, true);
    const v = /\bhybrid\b/.test(k) && !/\b5 days\b|\bfive days\b/.test(k) ? f.hybridElsewhere : f.onsiteElsewhere;
    if (!v || v === "ask") return undefined;
    if (v === "yes" && reloc) return { kind: "value", value: reloc, source: "facts" };
    if (q.options?.length) {
      const o = chooseOption(q.options, v === "yes" ? YES : [/^(i am )?not (able|willing)\b(?!.*\b(but|unless|if|only)\b)/, ...NO]);
      // a "yes" that says she lives there ("Yes, local to NYC") is not hers
      return o && !(v === "yes" && /\b(local|live|living|located|reside|based)\b/.test(n(o))) ? { kind: "value", value: o, source: "facts" } : undefined;
    }
    return yn(q, v === "yes");
  }, { allow: ["place"] }],
  // "information is true" / privacy / terms consent boxes
  [/\b((i |hereby |you )certify|certify that|certifying|certification of|confirm|declare|attest|affirm\w*|acknowledg\w*|i agree|agree to|consent to|i consent|i have read|i understand that|i will complete the eeo)\b|\b(process\w*|use) (of )?(my|your) personal (information|data)\b|\bdata protection\b|\bprivacy (policy|notice)\b|^affirmation$|^acknowledge(ment)?$/, (q, f) => {
    if (!f.attest || /\b(salary|compensation|pay|range|rate|expectations?)\b/.test(n(q.label)) || /\b(marketing|newsletters?|job alerts?|promotional|promotions|offers|updates about|future (job |)(opportunities|openings|roles|positions|vacancies)|retain\w*|retention|for up to \d+ (months|years)|talent (community|network|pool)|sms|text messages?)\b/.test(n(q.label))) return undefined;
    if (!f.attest || /\b(marked|safe sender|sender addresses)\b|\b(whether (or not )?you|(any|your|of|have|has|prior|previous) experience|you (currently )?(reside|live)|residing|located in|outside (of )?(the|mainland))\b|\blicen[cs]e\b|^(do|does|are|have|can|will) you (have|hold|possess)\b/.test(n(q.label))) return undefined;
    // only statements that her information is true, privacy / terms / data use (fifth review B28: "I understand this is a
    // 6-month contract with no benefits", "confirm you can work Pacific hours" and "consent to a credit check" were ticked)
    if (!CONSENT_OK.test(n(q.label))) return undefined;
    // a refusal ("I do not consent", "I decline") or a statement about her beside it ("and that I am a current employee",
    // "I confirm I am an EU applicant") is hers (sixth review B7)
    if (CONSENT_NO.test(n(q.label)) || CONSENT_ABOUT_HER.test(n(q.label)) || CONSENT_BIND.test(n(q.label))) return undefined;
    if (q.type === "checkbox") return { kind: "value", value: "true", source: "facts" };
    if (q.options?.length) {
      const o = chooseOption(q.options, [/^(yes|i agree|agree|i confirm|confirm|acknowledge|i acknowledge|accept|i accept|i certify)\b/]);
      return o ? { kind: "value", value: o, source: "facts" } : undefined;
    }
    return undefined;
  }, { allow: ["place", "if", "not", "no", "without", "other", "revoked", "two", "unless", "employer", "only", "depend"] }],
];

/** Her fact for this question, or undefined (then the next source, or her). */
export function factAnswer(q: Question, c: AnswerContext, gate = true, exactOnly = false): Answer | undefined {
  const f = c.answers.facts as Facts | undefined;
  if (!f || !Object.keys(f).length) return undefined;
  const k = n(q.label);
  for (const [re, fn, g] of FACT_RULES) {
    if (!re.test(k) || (exactOnly && !g?.off)) continue;
    const a = fn(q, f, c);
    if (!a) continue;
    // fail closed: a wording the rule was not written for leaves the box to her (gate.ts)
    return gate && a.kind === "value" && gateFail(q.label, re, "f:", g, c.job.company) ? undefined : a;
  }
  return undefined;
}

/** A full sheet of made-up facts: only used to ask "would the fact sheet answer this question?". */
// built by a call marked pure, so the extension bundle (which never asks isFactTopic) drops it instead of carrying an unused constant
export const PROBE: Facts = /* @__PURE__ */ (() => ({
  degree: { level: "Bachelor's", field: "Science", school: "Probe University", year: "2000", city: "Probe", usEquivalent: true, relevant: true },
  clearanceEligible: "yes", backgroundCheck: true, drugTest: true, legalAllNo: true, nonCompete: false, otherEmployers: [], resumeEmployers: [],
  relativesAtCompanies: "no", referred: "no", militaryOrGov5y: false, attest: true, hybridElsewhere: "yes", onsiteElsewhere: "yes", relocationAssistance: "yes",
  travelPercent: 50, employment: ["fulltime", "contract-w2", "1099", "c2c"], hourlyRate: 50, currentSalary: "1", county: "Probe County", sms: true,
  heardFrom: "LinkedIn", interviewRecording: true, pronouns: "They/Them", orientation: "Decline", english: "Native", languages: ["English"], aiTools: "Probe",
  industries: ["fintech", "insurance", "healthcare", "saas", "startup", "samd"], ledTeams: "lead", accessibility: true, mobile: "both",
  years: Object.fromEntries([...SKILLS.map(([, k]) => k), "qa", "automation", "manual", "ai"].map((k) => [k, 5])), address: "Probe", tools: "Probe",
  testLanguages: "Probe", mainLanguage: "Probe", reasonLeaving: "Probe", topSkills: "Probe", countryFrom: "Probe", basicQuals: "yes", interviewedCompanies: [],
  did: DID.map(([, k]) => k),
}))();

/**
 * Would her fact sheet answer this question? Such answers must never be learned into answers.yaml: that file is
 * in the repository, the fact sheet stays on her PC (an answer filled from facts came back through the inbox, 2026-12-25).
 */
export function isFactTopic(label: string, c: Pick<AnswerContext, "profile" | "answers">): boolean {
  const ctx = { ...c, answers: { ...c.answers, facts: PROBE as Record<string, unknown> }, job: { company: "Probe Company" } as AnswerContext["job"], now: new Date() };
  const shapes: Question[] = [
    { key: "p", label, type: "text", required: true },
    { key: "p", label, type: "select", required: true, options: ["Yes", "No"] },
  ];
  // without the gate: a fact topic in any wording is never learned into the repository
  return shapes.some((q) => factAnswer(q, ctx, false) !== undefined);
}

/** One-line list of her facts for the model mapping step (factmap.ts): id = value. */
export function factLines(f: Facts): string[] {
  const out: string[] = [];
  const walk = (prefix: string, v: unknown) => {
    if (v === undefined || v === null || v === "") return;
    if (Array.isArray(v)) out.push(`${prefix} = ${v.join(", ") || "(none)"}`);
    else if (typeof v === "object") for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(prefix ? `${prefix}.${k}` : k, x);
    else out.push(`${prefix} = ${String(v)}`);
  };
  walk("", f);
  return out;
}

/** The value of one fact by its dotted id ("degree.field", "years.selenium") as factLines writes it. */
export function factValue(f: Facts | undefined, id: string): string | undefined {
  let v: unknown = f;
  for (const p of id.split(".")) v = v && typeof v === "object" ? (v as Record<string, unknown>)[p] : undefined;
  if (v === undefined || v === null || v === "") return undefined;
  return Array.isArray(v) ? v.join(", ") || "(none)" : typeof v === "object" ? undefined : String(v);
}
