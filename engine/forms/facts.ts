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

export type YesNoAsk = "yes" | "no" | "ask";

export interface Facts {
  degree?: { level?: string; field?: string; school?: string; year?: string; city?: string; usEquivalent?: boolean };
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
}

const n = questionKey;
const YES = [/^yes\b/, /^y$/, /^true$/];
const NO = [/^no\b/, /^n$/, /^false$/];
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
  const fits: [string, number][] = [];
  for (const o of options) {
    const k = n(o);
    let lo: number | undefined, hi: number | undefined;
    let m: RegExpExecArray | null;
    if (/^(none|no experience|0)$/.test(k) || /^none\b/.test(k)) [lo, hi] = [0, 0];
    else if ((m = /\b(less than|under|fewer than|below) (\d+)/.exec(k)) || (m = /^<\s*(\d+)/.exec(o.trim()))) [lo, hi] = [0, Number(m[m.length - 1]) - 0.01];
    else if ((m = /\b(more than|over|above) (\d+)/.exec(k))) [lo, hi] = [Number(m[2]) + 0.01, Infinity];
    else if ((m = /^(\d+)\s*\+/.exec(o.trim())) || (m = /\b(\d+) (or more|and above|plus)\b/.exec(k))) [lo, hi] = [Number(m[1]), Infinity];
    else if ((m = /\b(\d+)\s*(?:-|to)\s*(\d+)\b/.exec(o.replace(/–/g, "-")))) [lo, hi] = [Number(m[1]), Number(m[2]) + 0.99];
    else if ((m = /^(\d+)( years?)?$/.exec(k))) [lo, hi] = [Number(m[1]), Number(m[1]) + 0.99];
    if (lo === undefined || hi === undefined) continue;
    if (years >= lo && years <= hi) fits.push([o, hi - lo]);
  }
  fits.sort((a, b) => a[1] - b[1]);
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
    "jenkins pipeline pipelines manual ai gen genai llm web ui end to e2e e integration regression functional").split(" "),
);
function years(q: Question, f: Facts): Answer | undefined {
  const k = n(q.label);
  if (!/\b(how many years|years of|how long have you|number of years|years experience)\b/.test(k) && !/^(years of experience|experience in years|experience years)$/.test(k)) return undefined;
  if (!f.years) return undefined;
  if (k.split(" ").some((w) => w && !YEAR_WORDS.has(w) && !/^\d+$/.test(w))) return undefined;
  const skill = SKILLS.find(([re]) => re.test(k))?.[1] ?? "qa";
  const y = f.years[skill];
  if (y === undefined) return undefined;
  if (q.options?.length) {
    const o = yearBand(q.options, y);
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }
  return { kind: "value", value: String(y), source: "facts" };
}

const LANGS = ["english", "turkish", "spanish", "french", "german", "portuguese", "italian", "russian", "ukrainian", "polish", "dutch", "arabic", "hindi", "chinese", "mandarin", "cantonese", "japanese", "korean", "vietnamese", "hebrew", "greek"];

/** A place in the question that is hers (Raleigh / NC / the Triangle): then a "can you come to our office" is yes. */
const HOME = /\b(raleigh|durham|cary|chapel hill|research triangle|triangle area|north carolina|nc)\b/;
const PLACE_Q = /\b(office|onsite|on site|in person|in office|hybrid|commut\w*|local to|located in|based in|live in|living in|reside in|area)\b/;

type FactRule = [RegExp, (q: Question, f: Facts, c: AnswerContext) => Answer | undefined];

const FACT_RULES: FactRule[] = [
  // legal history (one employer asked eleven of these): all No when she said so
  [/\b(convicted|felony|misdemeanor|fugitive|indictment|court order|restraining|dishonorabl\w*|mental (defective|institution)|unlawful user|addicted|debarred|excluded by the oig|illegally or unlawfully)\b/,
    (q, f) => (f.legalAllNo ? yn(q, false) : undefined)],
  [/\badmitted to the (united states|u s) under a nonimmigrant visa\b/, (q) => yn(q, false)], // US citizen (profile)
  // SMS before consent boxes
  [/\bsms\b|\btext messag\w*|\btext you\b|\btexting\b|\bvia text\b|\bcontacted by text\b/, (q, f) => (f.sms === undefined ? undefined : yn(q, f.sms))],
  [/\bhow did you (first |initially )?(hear|learn|find out|find)\b|\bwhere did you (first )?(hear|find|learn|see)\b|^(job |referral )?source$|^how did you hear/, (q, f) => {
    if (!f.heardFrom) return undefined;
    const want: Record<string, RegExp[]> = {
      LinkedIn: [/^linked ?in$/, /\blinked ?in\b/],
      "Company website": [/\b(company|careers?) (web ?site|page|site)\b/, /\bcareers? page\b/, /\bwebsite\b/],
      "Job board": [/^indeed\b/, /\bindeed\b/, /\bjob (site|board|search)\b/],
    };
    if (!q.options?.length) return { kind: "value", value: f.heardFrom, source: "facts" };
    const o = chooseOption(q.options, [...want[f.heardFrom]!, ...Object.values(want).flat(), /^other\b/]);
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }],
  // background check / drug test
  [/\bbackground (check|screen\w*|investigation)\b|\breference checks?\b|\bcheck of (their|your) background\b/, (q, f) => (f.backgroundCheck === undefined ? undefined : yn(q, f.backgroundCheck))],
  [/\bdrug (test\w*|screen\w*)\b/, (q, f) => (f.drugTest === undefined ? undefined : yn(q, f.drugTest))],
  // security clearance
  [/\bclassified environment\b/, (q, f) => (f.clearanceEligible === undefined ? undefined : q.options?.length ? val(q, "0", [/^0$/, /^none$/, /^0 years?$/]) : { kind: "value", value: "0", source: "facts" })],
  [/\bclearance\b/, (q, f) => {
    const k = n(q.label);
    const opts = q.options ?? [];
    // "do you hold / have an active clearance": she holds none (her saved answer)
    if (/\b(do you (currently )?(hold|have)|active|current(ly)? hold|what level)\b/.test(k) && !/\beligib|obtain\b/.test(k))
      return opts.length ? val(q, "None", [/^none$/, /^no active clearance$/, /\bno (active )?clearance\b/, /^no$/]) : { kind: "value", value: "None", source: "facts" };
    if (!f.clearanceEligible || f.clearanceEligible === "ask") return undefined;
    const yes = f.clearanceEligible === "yes";
    if (opts.length) {
      const o = chooseOption(opts, yes ? [/\bi am eligible\b/, /^yes\b(?!.*\bhold\b)/] : [/\bineligible\b/, /^no\b/]);
      return o ? { kind: "value", value: o, source: "facts" } : undefined;
    }
    return yn(q, yes);
  }],
  // non-compete and other agreements that restrict her
  [/\bnon ?compet\w*|\brestrictive covenants?\b|\bnon ?solicit\w*|\bpost employment restrictions\b|\b(agreements?|obligations?|commitments?|covenants?)\b.*\b(restrict|imped|interfer|preclud|limit|prohibit)\w*|\bbound by any agreements?\b/,
    (q, f) => (f.nonCompete === undefined ? undefined : yn(q, f.nonCompete))],
  // worked for this company before
  [/\b(worked|work|been employed|employed|been an employee)\b.*\b(for|at|by|with)\b|\b(previous|former|current) .*\bemployee\b|\bunder a different name\b|\bas a contractor\b/, (q, f, c) => {
    const k = n(q.label);
    const co = n(c.job.company).split(" ").filter((w) => w.length > 2 && !/^(inc|llc|ltd|corp|the|company|group|technologies|services)$/.test(w))[0];
    const aboutThem = (co && new RegExp(`\\b${co}\\b`).test(k)) || /\b(us|our company|this company|subsidiar\w*|affiliat\w*|a .* company)\b/.test(k);
    if (!aboutThem || /\bhave you (ever )?(previously )?(applied|interviewed)\b|\breferr|\brelat(ed|ive)|\bfamily\b/.test(k)) return undefined;
    if (f.otherEmployers === undefined) return undefined;
    const mine = [...(f.resumeEmployers ?? []), ...f.otherEmployers].map((e) => n(e));
    if (mine.some((e) => e && (n(c.job.company).includes(e) || e.includes(n(c.job.company))))) return undefined; // hers: she answers
    if (/\bcontractor\b/.test(k) && q.options?.length) return val(q, "No", [/^no$/]);
    return yn(q, false);
  }],
  [/\b(relat(ed|ive|ives)|family|spouses?|in ?laws?|close personal relationships?)\b.*\b(work\w*|employ\w*|employees?|staff)\b/, (q, f) => {
    if (f.relativesAtCompanies !== "no") return undefined;
    if (!q.options?.length && q.type !== "checkbox" && /\b(name|specify|list)\b/.test(n(q.label))) return q.required ? { kind: "value", value: "N/A", source: "facts" } : { kind: "skip", reason: "no relatives there (facts)" };
    return yn(q, false);
  }],
  [/\breferr(ed|al)\b/, (q, f) => {
    if (f.referred !== "no") return undefined;
    if (!q.options?.length && q.type !== "checkbox" && /\b(name|who)\b/.test(n(q.label))) return q.required ? { kind: "value", value: "N/A", source: "facts" } : { kind: "skip", reason: "not referred (facts)" };
    return yn(q, false);
  }],
  [/\b(armed forces|reserves|national guard|military)\b|\bemployed by any (u s |us )?(federal|state)\b/, (q, f) => (f.militaryOrGov5y === undefined ? undefined : yn(q, f.militaryOrGov5y))],
  [/\binterview\b.*\brecord\w*|\brecord\w*\b.*\binterview\b/, (q, f) => (f.interviewRecording === undefined ? undefined : yn(q, f.interviewRecording))],
  // relocation assistance (the relocation rule in answers.ts leaves these out)
  [/\brelocation (assistance|package|support|help|benefits?)\b/, (q, f) => tri(q, f.relocationAssistance)],
  [/\btravel\b/, (q, f) => {
    if (f.travelPercent === undefined || q.options?.some((o) => /%/.test(o))) return undefined;
    const p = /(\d{1,3})\s*%/.exec(q.label);
    return yn(q, f.travelPercent > 0 && (!p || Number(p[1]) <= f.travelPercent));
  }],
  // employment type
  [/\bw ?2\b/, (q, f) => (f.employment ? yn(q, f.employment.some((e) => e === "fulltime" || e === "contract-w2")) : undefined)],
  [/\bc2c\b|\bcorp to corp\b/, (q, f) => (f.employment ? yn(q, f.employment.includes("c2c")) : undefined)],
  [/\b1099\b|\bindependent contractor\b|\bindividual contractor\b/, (q, f) => {
    if (!f.employment) return undefined;
    if (q.options?.length) return val(q, "Individual contractor", f.employment.includes("1099") ? [/\bindividual\b/, /\bindependent\b/] : [/^no$/]);
    return yn(q, f.employment.includes("1099"));
  }],
  [/\b(expected|desired|target) (hourly )?rate\b|\bhourly rate\b|\brate in usd\b/, (q, f) =>
    f.hourlyRate ? { kind: "value", value: q.type === "number" ? String(f.hourlyRate) : `$${f.hourlyRate} per hour`, source: "facts" } : undefined],
  [/\b(current|previous|last|present) (base )?(salary|compensation|pay)\b/, (q, f) => {
    if (!f.currentSalary) return undefined;
    const digits = f.currentSalary.replace(/[^0-9]/g, "");
    return q.type === "number" ? (digits ? { kind: "value", value: digits, source: "facts" } : undefined) : q.options?.length ? undefined : { kind: "value", value: f.currentSalary, source: "facts" };
  }],
  [/^county$|\bcounty of residence\b|\b(what|which) county\b|^county - address/, (q, f) => val(q, f.county, f.county ? [new RegExp(`^${n(f.county)}$`), new RegExp(`^${n(f.county).replace(/ county$/, "")}( county)?$`)] : undefined)],
  // EEO extras
  [/\bpronouns?\b/, (q, f) => (q.options?.length ? (() => { const o = chooseOption(q.options, f.pronouns ? [/^she ?her$/, /\bshe ?her\b/] : DECLINE); return o ? ({ kind: "value", value: o, source: "facts" } as Answer) : undefined; })() : f.pronouns ? { kind: "value", value: f.pronouns, source: "facts" } : undefined)],
  [/\bsexual orientation\b/, (q, f) => (q.options?.length ? (() => { const o = chooseOption(q.options, f.orientation ? [new RegExp(`^${n(f.orientation)}$`), /^straight\b/] : DECLINE); return o ? ({ kind: "value", value: o, source: "facts" } as Answer) : undefined; })() : undefined)],
  // languages
  [/\benglish\b.*\b(proficien\w*|level|fluen\w*)|\b(proficien\w*|level|fluen\w*)\b.*\benglish\b/, (q, f) => val(q, f.english, f.english ? [new RegExp(`^${n(f.english)}`), new RegExp(`\\b${n(f.english)}\\b`)] : undefined)],
  [/\b(languages?)\b.*\b(speak|fluent\w*|fluently)\b|\bwhat languages\b/, (q, f) => (f.languages?.length && !q.options?.length ? { kind: "value", value: f.languages.join(", "), source: "facts" } : undefined)],
  [new RegExp(`\\b(proficien\\w*|fluen\\w*|speak)\\b.*\\b(${LANGS.join("|")})\\b`), (q, f) => {
    if (!f.languages?.length || q.options?.length && !chooseOption(q.options, YES)) return undefined;
    const asked = LANGS.filter((l) => new RegExp(`\\b${l}\\b`).test(n(q.label)) && l !== "english");
    if (!asked.length) return undefined;
    const mine = f.languages.map((l) => n(l));
    return yn(q, asked.some((l) => mine.includes(l)));
  }],
  [/\b(what|which) ai (tools?|development tools?|assistants?)\b|\bai tools? (do|have) you (use|used)\b/, (q, f) =>
    f.aiTools && !/\bhow do you validate\b|\bhave you also\b|\band (what|how|why)\b|\bexample/.test(n(q.label)) ? { kind: "value", value: f.aiTools, source: "facts" } : undefined],
  // education
  [/^(highest )?(degree|level of education|education level|highest qualification( held)?|degree obtained( in progress)?|highest degree( earned| obtained)?)$/, (q, f) => {
    const d = f.degree;
    if (!d?.level) return undefined;
    if (!q.options?.length) return { kind: "value", value: d.level, source: "facts" };
    const bachelor = /bachelor/i.test(d.level);
    const want = bachelor ? [/^bachelor s( degree)?$/, /\bbachelor/, /^b ?sc$|^bs$|^b s$/] : /master/i.test(d.level) ? [/^master s( degree)?$/, /\bmaster/, /^m ?s$/] : [/doctor|phd/];
    const o = chooseOption(q.options, want);
    return o ? { kind: "value", value: o, source: "facts" } : undefined;
  }],
  [/^(school|school name|university|college|institution|school or university|name of (school|university|institution))$/, (q, f) => val(q, f.degree?.school, f.degree?.school ? [new RegExp(`^${n(f.degree.school)}$`), new RegExp(`\\b${n(f.degree.school).split(" ")[0]}\\b`)] : undefined)],
  [/^(discipline|major|field of study|area of study|area of study major|course of study|degree field)$/, (q, f) => val(q, f.degree?.field)],
  [/\bgraduation (year|date)\b|\byear of graduation\b|^(year )?graduated$/, (q, f) => val(q, f.degree?.year)],
  [/^school location\b|\bschool (city|country)\b/, (q, f) => val(q, f.degree?.city)],
  [/^did you graduate$/, (q, f) => (f.degree?.level ? yn(q, true) : undefined)],
  [/^school type$/, (q, f) => (f.degree?.level && q.options?.length ? val(q, "University", [/^universit/, /^(college|university)$/, /^college$/]) : undefined)],
  [/\b(hold|have)\b.*\bbachelor s?( degree)?\b/, (q, f) => {
    const d = f.degree;
    if (!d?.usEquivalent || !d.level) return undefined;
    if (/\brelevant|related|computer|engineering\b/.test(n(q.label)) && !/\b(comput|software|information|engineer)/i.test(d.field ?? "")) return undefined;
    return yn(q, true);
  }],
  // years per skill (options are year bands)
  [/./, (q, f) => years(q, f)],
  // her industries, team lead, accessibility, mobile: only plain "do you have / have you" yes-no questions
  [/^(do you have|have you|are you)\b.*\b(fintech|finance|financial|banking|insurance|health ?care|healthcare|saas|software as a service|start ?up|early stage|medical device|samd)\b/, (q, f) => {
    if (!f.industries || q.type === "text" || q.type === "textarea") return undefined;
    const k = n(q.label);
    const has = (re: RegExp) => f.industries!.some((i) => re.test(i));
    const asked: boolean[] = [];
    if (/\b(fintech|finance|financial|banking)\b/.test(k)) asked.push(has(/fintech/));
    if (/\binsurance\b/.test(k)) asked.push(has(/insurance/));
    if (/\bhealth ?care\b|\bhealthcare\b/.test(k) && !/\bmedical device|samd\b/.test(k)) asked.push(has(/health/));
    if (/\bsaas\b|\bsoftware as a service\b/.test(k)) asked.push(has(/saas/));
    if (/\bstart ?up\b|\bearly stage\b/.test(k)) asked.push(has(/startup/));
    if (/\bmedical device\b|\bsamd\b/.test(k)) asked.push(has(/samd/));
    return asked.length ? yn(q, asked.some(Boolean)) : undefined;
  }],
  [/\b(led|lead|leading|directed|directing|managed|managing)\b.*\b(testers|test team|qa team|team of|qa engineers|other testers)\b/, (q, f) =>
    !f.ledTeams || q.options?.some((o) => !/^(yes|no)\b/i.test(o)) ? undefined : yn(q, f.ledTeams === "lead")],
  [/^(do you have|have you)\b.*\b(wcag|section 508|accessibility)\b/, (q, f) => (f.accessibility === undefined || /\b(remediat\w*|fixing)\b/.test(n(q.label)) ? undefined : yn(q, f.accessibility))],
  [/^(do you have|have you)\b.*\bmobile (app )?test\w*\b/, (q, f) => (f.mobile ? yn(q, f.mobile !== "none") : undefined)],
  // offices in another place: hybrid / onsite (Raleigh-area questions are yes)
  [PLACE_Q, (q, f) => {
    const k = n(q.label);
    if (/\b(united states|u s|usa|us|america)\b/.test(k) && !/\b(office|hybrid|onsite|on site|commut)\b/.test(k)) return undefined;
    if (/^(which|what|where|how|in which|in what)\b/.test(k)) return undefined; // asks for a place, not yes/no
    const home = HOME.test(k);
    const reloc = q.options?.length ? chooseOption(q.options, [/\bwilling to relocate\b/, /\bwill relocate\b/, /\brelocat\w*\b(?!.*\bnot\b)/]) : null;
    // "Are you (currently) local to / based in <place>?", "currently local and commutable": where she lives now
    const livesQ = /^(are you|do you)( currently)? (local|located|based|live|living|reside|residing)\b/.test(k) || /\bcurrently (local|located|based|living|residing)\b/.test(k);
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
      const o = chooseOption(q.options, v === "yes" ? YES : [/\bnot (able|willing)\b/, /^no\b/]);
      // a "yes" that says she lives there ("Yes, local to NYC") is not hers
      return o && !(v === "yes" && /\b(local|live|living|located|reside|based)\b/.test(n(o))) ? { kind: "value", value: o, source: "facts" } : undefined;
    }
    return yn(q, v === "yes");
  }],
  // "information is true" / privacy / terms consent boxes
  [/\b(certify|confirm|declare|attest|affirm\w*|acknowledg\w*|i agree|agree to|consent to|i consent|i have read|i understand that)\b|\b(process\w*|use) (of )?(my|your) personal (information|data)\b|\bdata protection\b|\bprivacy (policy|notice)\b|^affirmation$|^acknowledge(ment)?$/, (q, f) => {
    if (!f.attest || /\b(marked|safe sender|sender addresses)\b/.test(n(q.label))) return undefined;
    if (q.type === "checkbox") return { kind: "value", value: "true", source: "facts" };
    if (q.options?.length) {
      const o = chooseOption(q.options, [/^(yes|i agree|agree|i confirm|confirm|acknowledge|i acknowledge|accept|i accept|i certify)\b/]);
      return o ? { kind: "value", value: o, source: "facts" } : undefined;
    }
    return undefined;
  }],
];

/** Her fact for this question, or undefined (then the next source, or her). */
export function factAnswer(q: Question, c: AnswerContext): Answer | undefined {
  const f = c.answers.facts as Facts | undefined;
  if (!f || !Object.keys(f).length) return undefined;
  const k = n(q.label);
  for (const [re, fn] of FACT_RULES) {
    if (!re.test(k)) continue;
    const a = fn(q, f, c);
    if (a) return a;
  }
  return undefined;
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
