import { describe, expect, it } from "vitest";
import { loadConfig } from "../engine/core/config.js";
import { answerFor, questionKey, matchOption } from "../engine/forms/answers.js";
import { midpoint, parsePay } from "../engine/forms/salary.js";
import type { Question } from "../engine/core/types.js";
import { root } from "./helpers.js";

const cfg = loadConfig(root);
const job = { id: "g:a:1", ats: "greenhouse", board: "a", title: "QA", company: "Acme", location: "", url: "u", posted: "2026-12-08", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false };
const ctx = (salary = "") => ({ profile: cfg.profile, answers: cfg.answers, job: { ...job, salary }, now: new Date("2026-12-08T12:00:00Z") });
const q = (label: string, extra: Partial<Question> = {}): Question => ({ key: "k", label, type: "text", required: true, ...extra });
const val = (a: ReturnType<typeof answerFor>) => (a.kind === "value" ? a.value : a.kind);

describe("salary from the posting", () => {
  it("parses ranges in many shapes", () => {
    expect(parsePay("$75,000 – $95,000")).toEqual({ min: 75000, max: 95000, unit: "year" });
    expect(parsePay("$185K - $230K")).toEqual({ min: 185000, max: 230000, unit: "year" });
    expect(parsePay("$100 – $150 / hour")).toEqual({ min: 100, max: 150, unit: "hour" });
    expect(parsePay("Competitive")).toBeNull();
    expect(midpoint(parsePay("$107,756.75 - $118,822.01")!)).toBe(113000);
  });
  it("uses the posting midpoint even below her range, else her range", () => {
    expect(val(answerFor(q("What are your salary expectations?"), ctx("$53,477 – $92,500")))).toBe("$73,000");
    expect(val(answerFor(q("Desired salary", { type: "number" }), ctx("")))).toBe("105000");
    expect(val(answerFor(q("Desired salary"), ctx("")))).toBe("$95,000 - $115,000");
    expect(answerFor(q("Desired salary", { type: "number" }), ctx("$100 – $150 / hour")).kind).toBe("ask");
  });
});

describe("form answers", () => {
  it("fills identity and contact from the profile", () => {
    expect(val(answerFor(q("First Name *"), ctx()))).toBe("Crystal");
    expect(val(answerFor(q("Last Name"), ctx()))).toBe("Aymelek");
    expect(val(answerFor(q("Phone", { type: "phone" }), ctx()))).toBe("9196355077");
    expect(val(answerFor(q("Resume/CV", { type: "file" }), ctx()))).toBe("file");
  });
  it("maps her free-text reply to the field's options and answers status pickers as US Citizen", () => {
    const opts = ["US Citizen", "Green Card", "H1B", "Canadian Citizen", "Indian Citizen", "Green Card - EAD"];
    expect(matchOption(opts, "yes. united state citizen")).toBe("US Citizen");
    expect(matchOption(opts, "green card")).toBe("Green Card");
    expect(matchOption(opts, "maybe")).toBeNull();
    expect(val(answerFor(q("Work Authorization", { type: "select", options: opts }), ctx()))).toBe("US Citizen");
  });
  it("asks about non-competes, answers location with time zone", () => {
    expect(val(answerFor(q("Do you have any non-compete, garden leave, or restrictive covenant that could affect your start date?", { type: "textarea" }), ctx()))).toBe("ask");
    expect(val(answerFor(q("What is your current country, city, and timezone?"), ctx()))).toBe("United States, Raleigh, NC, Eastern Time (ET)");
  });
  it("LinkedIn only when required, GitHub required means do it yourself", () => {
    expect(val(answerFor(q("LinkedIn Profile", { required: false }), ctx()))).toBe("skip");
    expect(val(answerFor(q("LinkedIn Profile"), ctx()))).toBe("https://www.linkedin.com/in/crystal-a-");
    expect(val(answerFor(q("GitHub URL"), ctx()))).toBe("manual");
  });
  it("work authorization, sponsorship, relocation and start date", () => {
    const yn = ["Yes", "No"];
    expect(val(answerFor(q("Are you legally authorized to work in the United States?", { options: yn }), ctx()))).toBe("Yes");
    expect(val(answerFor(q("Will you now or in the future require sponsorship for employment visa status?", { options: yn }), ctx()))).toBe("No");
    expect(val(answerFor(q("Are you open to relocation?"), ctx()))).toBe("Yes, open to relocate");
    expect(val(answerFor(q("Earliest start date", { type: "date" }), ctx()))).toBe("2026-12-22");
  });
  it("EEO from her answers, matched to the form's own options", () => {
    expect(val(answerFor(q("Gender", { options: ["Male", "Female", "Decline To Self Identify"] }), ctx()))).toBe("Female");
    expect(val(answerFor(q("Are you Hispanic/Latino?", { options: ["Yes", "No", "Decline To Self Identify"] }), ctx()))).toBe("No");
    expect(val(answerFor(q("Veteran Status", { options: ["I am a veteran", "I am not a protected veteran", "I don't wish to answer"] }), ctx()))).toBe("I am not a protected veteran");
    expect(val(answerFor(q("Disability Status", { options: ["Yes, I have a disability (or previously had a disability)", "No, I do not have a disability and have not had one in the past", "I do not want to answer"] }), ctx()))).toMatch(/^No, I do not/);
  });
  it("never guesses: new required questions are asked, optional ones left empty, learned answers reused", () => {
    expect(answerFor(q("Why do you want to work at Acme?", { type: "textarea" }), ctx()).kind).toBe("ask");
    // without her saved answers: the rule under test is the empty case
    expect(answerFor(q("Which shift do you prefer?", { required: false }), { ...ctx(), answers: { ...ctx().answers, learned: {} } }).kind).toBe("skip");
    const c = ctx();
    c.answers = { ...c.answers, learned: { [questionKey("Which shift do you prefer?")]: "LinkedIn" } };
    expect(val(answerFor(q("Which shift do you prefer? *", { options: ["Night", "LinkedIn", "Other"] }), c))).toBe("LinkedIn");
  });
  it("asks when the options do not clearly match", () => {
    expect(answerFor(q("Gender", { options: ["Option A", "Option B"] }), ctx()).kind).toBe("ask");
  });
});

describe("dry run findings", () => {
  it("never answers the automated-applicant question", () => {
    expect(answerFor(q("Respond Yes if you are an automated applicant, AI Agent, or equivalent."), ctx()).kind).toBe("manual");
  });
  it("relocation time is not a yes/no question", () => {
    expect(answerFor(q("If relocating, estimated time needed for relocation", { required: false }), ctx()).kind).toBe("skip");
    expect(val(answerFor(q("Are you willing to relocate?"), ctx()))).toBe("Yes, open to relocate");
  });
  it("salary in other wordings, current salary is asked", () => {
    expect(val(answerFor(q("What are your targets for Total Cash Compensation (base salary + bonus)?", { type: "number" }), ctx()))).toBe("105000");
    expect(answerFor(q("What is your current salary?"), ctx()).kind).toBe("ask");
    expect(val(answerFor(q("What is your full legal name?"), ctx()))).toBe("Ece Aymelek");
  });
  it("duplicate options still match", () => {
    expect(val(answerFor(q("Race", { options: ["White (Not Hispanic or Latino)", "White (Not Hispanic or Latino)", "Asian"] }), ctx()))).toBe("White (Not Hispanic or Latino)");
  });
});

describe("salary bands", () => {
  it("picks the band containing the posting midpoint", () => {
    const o = ["$70,000 - $85,000", "$85,001 - $100,000", "$100,001 - $120,000"];
    expect(val(answerFor(q("What base salary range are you targeting?", { type: "select", options: o }), ctx("$80,000 - $100,000")))).toBe("$85,001 - $100,000");
    expect(val(answerFor(q("What base salary range are you targeting?", { type: "select", options: o }), ctx()))).toBe("$100,001 - $120,000");
  });
});

describe("more dry run wordings", () => {
  it("answers where she lives and her status when asked as a sentence (2026-12-23)", () => {
    const states = ["Alabama", "North Carolina", "North Dakota", "South Carolina"];
    expect(val(answerFor(q("Which state do you currently reside in?", { options: states }), ctx()))).toBe("North Carolina");
    expect(val(answerFor(q("Please select your current state of residence.", { options: states }), ctx()))).toBe("North Carolina");
    expect(val(answerFor(q("Which state do you permanently reside in?", { options: states }), ctx()))).toBe("North Carolina");
    expect(val(answerFor(q("What state do you currently reside in?"), ctx()))).toBe("NC");
    expect(val(answerFor(q("What city do you currently reside in?"), ctx()))).toBe("Raleigh");
    expect(val(answerFor(q("In what City, State do you currently reside?"), ctx()))).toBe("Raleigh, NC");
    expect(val(answerFor(q("What is your current immigration status in the United States?", { options: ["US Citizen", "Green Card", "H1B"] }), ctx()))).toBe("US Citizen");
    expect(val(answerFor(q("Will you now, or in the future, require immigration support for employment?", { options: ["Yes", "No"] }), ctx()))).toBe("No");
    expect(val(answerFor(q("Which U.S. State are you located in?"), ctx()))).toBe("NC");
    expect(val(answerFor(q("Which town or city are your currently based in?"), ctx()))).toBe("Raleigh"); // the form's own typo ("are your")
    expect(val(answerFor(q("Which town or city are you currently based in?"), ctx()))).toBe("Raleigh");
    expect(val(answerFor(q("Current city & state"), ctx()))).toBe("Raleigh, NC");
    expect(val(answerFor(q("Are you located in the US?", { options: ["Yes", "No"] }), ctx()))).toBe("Yes");
    expect(val(answerFor(q("Your email address"), ctx()))).toBe(cfg.profile.person.email);
    expect(val(answerFor(q("Valid Email *"), ctx()))).toBe(cfg.profile.person.email);
    expect(val(answerFor(q("Retype Valid Email *"), ctx()))).toBe(cfg.profile.person.email);
    expect(val(answerFor(q("Confirm email address"), ctx()))).toBe(cfg.profile.person.email);
    expect(val(answerFor(q("Name and Surname"), ctx()))).toBe("Crystal Aymelek");
    expect(val(answerFor(q("Zipcode"), ctx()))).toBe(cfg.profile.person.zip);
    expect(val(answerFor(q("Current Company"), ctx()))).toBe("Teladoc Health");
    // a state she does not live in is never chosen, and an unknown list is asked
    expect(answerFor(q("Which state do you currently reside in?", { options: ["Texas", "Ohio"] }), ctx()).kind).toBe("ask");
  });
  it("reads grouped address boxes as what they are (2026-12-23)", () => {
    expect(val(answerFor(q("City - Address line 2"), ctx()))).toBe("Raleigh");
    expect(val(answerFor(q("Zip Code - Address line 2"), ctx()))).toBe(cfg.profile.person.zip);
    expect(val(answerFor(q("Country - Address line 2"), ctx()))).toBe("United States");
    expect(answerFor(q("County - Address line 2"), ctx()).kind).toBe("ask");
    expect(answerFor(q("Address line 2", { required: false }), ctx()).kind).toBe("skip");
  });
  it("answers residence and name variants from her profile", () => {
    expect(val(answerFor(q("Where do you currently reside? (City/State)?"), ctx()))).toBe("Raleigh, NC");
    expect(val(answerFor(q("Do you currently reside full time in the United States?", { options: ["Yes", "No"] }), ctx()))).toBe("Yes");
    expect(val(answerFor(q("What is your full legal name as it appears on a government-issued ID?"), ctx()))).toBe("Ece Aymelek");
    expect(val(answerFor(q("What is your preferred name?"), ctx()))).toBe("Crystal");
    expect(val(answerFor(q("cResume", { type: "file" }), ctx()))).toBe("file");
  });
});

describe("answers found missing on waiting reviews (2026-12-09)", () => {
  const yn = { type: "radio" as const, options: ["Yes", "No"] };
  it("answers age, US location, legal name and current employer", () => {
    expect(val(answerFor(q("Are you over the age of 18 ?", yn), ctx()))).toBe("Yes");
    expect(val(answerFor(q("Are you located in either Canada or the United States?", yn), ctx()))).toBe("Yes");
    expect(answerFor(q("Are you located in California?", yn), ctx()).kind).toBe("ask");
    expect(val(answerFor(q("Legal Name (First and Last)"), ctx()))).toBe("Ece Aymelek");
    expect(val(answerFor(q("Current or most recent employer"), ctx()))).toBe("Teladoc Health");
  });
});

describe("work permission for another country (automatic send 2026-12-13)", () => {
  const yn = { type: "select" as const, options: ["Yes", "No"] };
  it("answers No for Canada-only authorization and Yes for sponsorship there, US questions stay Yes/No", () => {
    expect(val(answerFor(q("Are you authorized to work for any employer in Canada?", yn), ctx()))).toBe("No");
    expect(val(answerFor(q("Will you require sponsorship to work in the UK?", yn), ctx()))).toBe("Yes");
    expect(val(answerFor(q("Are you authorized to work in US or Canada?", yn), ctx()))).toBe("Yes");
    expect(val(answerFor(q("Are you legally authorized to work in the United States?", yn), ctx()))).toBe("Yes");
    expect(val(answerFor(q("Will you now or in the future require work authorization sponsorship?", yn), ctx()))).toBe("No");
  });
});

describe("fixed rules before learned answers, honesty (independent review 2026-12-09)", () => {
  const learnedCtx = (learned: Record<string, string>) => ({ ...ctx(), answers: { ...cfg.answers, learned } });
  it("a learned answer never overrides her rules or the automation question", () => {
    expect(answerFor(q("Website", { required: false }), learnedCtx({ website: "https://linkedin.com/in/x" })).kind).toBe("skip");
    expect(answerFor(q("Are you using an automated tool to apply?"), learnedCtx({ "are you using an automated tool to apply": "No" })).kind).toBe("manual");
    expect(answerFor(q("Street address"), learnedCtx({ "street address": "Old Coach Road" }))).toEqual({ kind: "value", value: "Old Coach Road", source: "profile" });
    expect(answerFor(q("Favourite test tool"), learnedCtx({ "favourite test tool": "Playwright" }))).toEqual({ kind: "value", value: "Playwright", source: "learned" });
  });
  it("AI-written-application questions go to her; AI experience questions do not", () => {
    for (const l of ["Did you use AI tools (such as ChatGPT) to complete this application? Please explain.", "Was your resume written by AI?", "Was this application completed by a human?", "Are you a real person?"])
      expect(answerFor(q(l, { type: "textarea" }), ctx()).kind).toBe("manual");
    expect(answerFor(q("Describe your experience applying AI to test automation", { type: "textarea" }), ctx()).kind).toBe("ask");
  });
  it("a learned answer is reused only for the same question, not a near one", async () => {
    const { similarKey } = await import("../engine/forms/answers.js");
    expect(similarKey("years of test automation using python", ["years of test automation using java"])).toBeUndefined();
    expect(similarKey("what are your years of test automation using java", ["years of test automation using java"])).toBe("years of test automation using java");
  });
});

describe("a date in three boxes", () => {
  it("gives the part of the start date, asks for dates it does not know", () => {
    const label = "If we were to move forward, when would be your earliest availability to start?";
    const y = answerFor(q(`${label} - year`), ctx());
    const m = answerFor(q(`${label} - month`), ctx());
    const d = answerFor(q(`${label} - day`), ctx());
    expect([y.kind, m.kind, d.kind]).toEqual(["value", "value", "value"]);
    expect(`${(y as { value: string }).value}-${(m as { value: string }).value}-${(d as { value: string }).value}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(answerFor(q("When did you graduate? - month"), ctx()).kind).toBe("ask");
    expect(answerFor(q("Are you 18 years or older?", { type: "select", options: ["Yes", "No"] }), ctx())).toMatchObject({ kind: "value", value: "Yes" });
  });
});

describe("audit of 2026-12-24: wordings that were answered the wrong way round", () => {
  const yn = (label: string) => val(answerFor(q(label, { type: "select", options: ["Yes", "No"] }), ctx()));
  it("work authorization without sponsorship, restrictions", () => {
    expect(yn("Are you legally authorized to work in the United States without sponsorship?")).toBe("Yes");
    expect(yn("Can you work in the US without visa sponsorship?")).toBe("Yes");
    expect(yn("Do you have any restrictions on your right to work in the US?")).toBe("No");
  });
  it("other citizenships are hers to answer; non-US citizen is no", () => {
    expect(answerFor(q("Are you a Canadian citizen?", { type: "select", options: ["Yes", "No"] }), ctx()).kind).toBe("ask");
    expect(answerFor(q("Do you have dual citizenship?", { type: "select", options: ["Yes", "No"] }), ctx()).kind).toBe("ask");
    expect(yn("Are you a non-US citizen?")).toBe("No");
    expect(yn("Are you a U.S. citizen?")).toBe("Yes");
  });
  it("essential functions, pronouns, phone country code", () => {
    expect(yn("Can you perform the essential functions of this job with or without reasonable accommodation?")).toBe("Yes");
    expect(answerFor(q("What are your gender pronouns?", { type: "select", options: ["She/Her", "He/Him"] }), ctx()).kind).not.toBe("value");
    expect(val(answerFor(q("Phone country code", { type: "select", options: ["United States (+1)", "Canada (+1)"] }), ctx()))).toBe("United States (+1)");
    expect(val(answerFor(q("Phone Country Code"), ctx()))).toBe("+1");
  });
});

describe("prepared answers follow fixed rules (2026-12-25)", () => {
  it("replaces a stale rule answer, keeps hers and the drafts", async () => {
    const { refreshItems } = await import("../engine/steps/prepare.js");
    const label = "Are you legally authorized to work in the United States without current or future sponsorship?";
    const rec = {
      job, form: {
        questions: [{ key: "a", label, type: "select", required: true, options: ["Yes", "No"] }, { key: "b", label: "Shift?", type: "text", required: true }, { key: "c", label: "Why us?", type: "textarea", required: true }],
        items: [
          { n: 1, type: "select", label, required: true, answer: "No" },
          { n: 2, type: "text", label: "Shift?", required: true, answer: "Nights", byHer: true },
          { n: 3, type: "textarea", label: "Why us?", required: true, answer: "Because ...", drafted: true },
        ],
      },
    } as unknown as Parameters<typeof refreshItems>[1];
    expect(refreshItems(cfg, rec, new Date("2026-12-25T12:00:00Z"))).toBe(1);
    expect(rec.form!.items.map((i) => i.answer)).toEqual(["Yes", "Nights", "Because ..."]);
  });
  it("review 2026-12-25 (3rd): two boxes with the same words keep their own answers, and a box the preview could not fill is answered again", async () => {
    const { refreshItems, questionFor } = await import("../engine/steps/prepare.js");
    const auth = "Are you legally authorized to work in the United States without current or future sponsorship?";
    const rec = {
      job, form: {
        questions: [
          { key: "a", label: "Country", type: "select", required: true, options: ["United States +1", "Canada +1"] },
          { key: "b", label: "Country", type: "select", required: true, options: ["Afghanistan", "United States"] },
          { key: "c", label: auth, type: "select", required: true, options: ["Yes", "No"] },
        ],
        items: [
          { n: 1, type: "select", label: "Country", required: true, answer: "United States +1" },
          { n: 2, type: "select", label: "Country", required: true, answer: "United States +1" },
          { n: 3, type: "select", label: auth, required: true, answer: "No", fillFailed: true },
        ],
      },
    } as unknown as Parameters<typeof refreshItems>[1];
    expect(questionFor(rec, rec.form!.items[1]!)!.key).toBe("b");
    refreshItems(cfg, rec, new Date("2026-12-25T12:00:00Z"));
    expect(rec.form!.items.map((i) => i.answer)).toEqual(["United States +1", "United States", "Yes"]);
  });
});

describe("posting pay in other shapes (2026-12-25)", () => {
  it("reads a k on the second number and monthly ranges", () => {
    expect(parsePay("$60 - $80k")).toEqual({ min: 60000, max: 80000, unit: "year" });
    expect(parsePay("$8,000 - $10,000 per month")).toEqual({ min: 96000, max: 120000, unit: "year" });
  });
});
