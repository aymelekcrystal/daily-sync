/**
 * The fifth whole-program review (2026-12-25, audit-2026-12-25/review5-full-findings.md B1-B39, X5-X10): every
 * wording a rule answered wrongly. Each must now come out right or be left to her ("empty"); "manual" = the job
 * goes to her (automation / authorship questions). These labels are kept out of the gate's vocabulary on purpose.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../engine/core/config.js";
import type { Question } from "../engine/core/types.js";
import { answerFor, matchOption, questionKey } from "../engine/forms/answers.js";
import type { Facts } from "../engine/forms/facts.js";
import { neverLearn } from "../engine/forms/guards.js";
import { root } from "./helpers.js";

interface Example { id: string; label: string; ok: string[]; type?: Question["type"]; options?: string[] | null; facts?: "none" | Partial<Facts>; job?: Record<string, string> }
const EXAMPLES = JSON.parse(readFileSync(join(root, "tests/fixtures/gate-examples.json"), "utf8")) as Example[];

// sample sheet for the tests (not her answers)
const FACTS: Facts = {
  degree: { level: "Bachelor's", field: "Computer Engineering", school: "Sample University", year: "2010", city: "Ankara, Turkey", usEquivalent: true },
  clearanceEligible: "yes", backgroundCheck: true, drugTest: true, legalAllNo: true, nonCompete: false, otherEmployers: [], resumeEmployers: ["Teladoc", "Allstate"],
  relativesAtCompanies: "no", referred: "no", militaryOrGov5y: false, attest: true, hybridElsewhere: "yes", onsiteElsewhere: "no", relocationAssistance: "no", travelPercent: 25,
  employment: ["fulltime", "contract-w2"], hourlyRate: 55, county: "Wake County", sms: true, heardFrom: "LinkedIn", interviewRecording: true, english: "Native", languages: ["English", "Turkish"],
  industries: ["fintech", "healthcare"], ledTeams: "mentor", accessibility: false, mobile: "both", years: { qa: 7, automation: 7, selenium: 7, playwright: 5 },
};
const cfg = loadConfig(root);
const job = { id: "g:a:1", ats: "greenhouse", board: "a", title: "QA", company: "Acme Corp", location: "", url: "u", posted: "", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false };

function run(e: Example) {
  const facts = e.facts === "none" ? undefined : ({ ...FACTS, ...(e.facts ?? {}) } as Record<string, unknown>);
  const q: Question = { key: "k", label: e.label, type: e.type ?? "select", required: true, ...(e.options === null ? {} : { options: e.options ?? (e.type && e.type !== "select" && e.type !== "radio" ? undefined : ["Yes", "No"]) }) };
  if (!q.options) delete q.options;
  const a = answerFor(q, { profile: cfg.profile, answers: { ...cfg.answers, facts, factMap: {}, learned: {} }, job: { ...job, ...(e.job ?? {}) }, now: new Date("2026-12-25T12:00:00Z") });
  return a.kind === "value" ? String(a.value) : a.kind === "manual" ? "manual" : a.kind === "file" ? "file" : "empty";
}

describe("fifth and sixth review: rules answer only what they were written for", () => {
  for (const e of EXAMPLES) it(`${e.id}: ${e.label.slice(0, 90)}`, () => expect(e.ok).toContain(run(e)));
});

describe("eighth review A3: her reply is an option only when it says that option", () => {
  it("one word in a sentence is not the option", () => {
    expect(matchOption(["Yes", "No"], "Sure, no problem")).toBeNull();
    expect(matchOption(["Yes", "No", "N/A"], "I have tested a few")).toBeNull();
    expect(matchOption(["Yes", "No"], "Not yet, but yes by January")).toBeNull();
    expect(matchOption(["Yes", "No"], "US citizen, no sponsorship needed")).toBeNull();
    expect(matchOption(["A", "B", "C"], "I have a B")).toBeNull();
  });
  it("a plain reply still counts", () => {
    expect(matchOption(["Yes", "No"], "yes, I can")).toBe("Yes");
    expect(matchOption(["Yes", "No"], "No")).toBe("No");
    expect(matchOption(["US Citizen", "Green Card"], "yes, US citizen")).toBe("US Citizen");
  });
});

describe("seventh review B12, X6: a saved answer only for the same question", () => {
  const ask = (label: string, learned: Record<string, string>) => {
    const a = answerFor({ key: "k", label, type: "select", required: true, options: ["Yes", "No"] }, { profile: cfg.profile, answers: { ...cfg.answers, facts: undefined, factMap: {}, learned }, job, now: new Date("2026-12-25T12:00:00Z") });
    return a.kind === "value" ? a.value : "empty";
  };
  it("word order and joiners count", () => {
    expect(ask("Do you prefer automation testing to manual testing?", { "do you prefer manual testing to automation testing": "No" })).toBe("empty");
    expect(ask("Do you have experience with Java or Python?", { "do you have experience with java and python": "Yes" })).toBe("empty");
    expect(ask("Do you have experience with Java and Python?", { "do you have experience with java and python": "Yes" })).toBe("Yes");
  });
  it("C++, C# and .NET are not C and NET", () => {
    expect(questionKey("Do you have professional experience with C++?")).not.toBe(questionKey("Do you have professional experience with C#?"));
    expect(questionKey("Years of experience with .NET")).not.toBe(questionKey("Years of experience with NET"));
    expect(ask("Do you have professional experience with C#?", { [questionKey("Do you have professional experience with C++?")]: "Yes" })).toBe("empty");
  });
});

describe("fifth review B38/B39: only harmless topics are learned into the repository", () => {
  const PRIVATE = ["Desired hourly wage", "Expected CTC", "Have you ever pled guilty or no contest to a crime?", "Enter the code sent to your email", "Race/Ethnicity",
    "Are you over 40?", "Year of birth", "What is your mother's maiden name?", "Do you have any allergies?", "Alien registration number", "Emergency contact phone",
    "Target OTE", "Desired annual income", "Bonus expectations", "Are you on probation or parole?", "Have you faced disciplinary action?", "Have you had a DUI?",
    "Have you failed a drug test?", "Security question answer", "Gender", "Race", "Ethnicity", "Veteran status", "Are you Hispanic/Latino?", "Sex", "I identify as",
    "Are you a person of color?", "National origin", "Nationality", "Country of citizenship", "What is your immigration status?", "Visa type", "Citizenship status",
    "Number of dependents", "Do you smoke?", "Are you vaccinated?", "Do you need a reasonable accommodation?", "Height", "Weight", "Birth year",
    "Tribal affiliation", "Political affiliation", "Union membership", "Credit score", "Street address", "Reference phone number",
    "Are you using any automation to apply?", "Did you personally fill out this application?",
    // sixth review B13, X7
    "What rate are you currently making?", "What are you currently earning per year?", "What year were you born?", "What city were you born in?",
    "Have you ever used illegal drugs?", "Do you use tobacco or nicotine products?", "What is your native language?", "Are you able to pass a physical exam?",
    "Did you use Claude to prepare this?", "Were these answers written by you?", "Did anyone help you complete this application?",
    // seventh review B13
    "Did you use AI tools when answering?", "Did you use any tools to help you apply?", "Did you use automation tools to fill in this questionnaire?", "Describe any AI tools you used while applying", "Are you an AI language model?"];
  for (const l of PRIVATE) it(`never learned: ${l}`, () => expect(neverLearn(l)).toBe(true));
  for (const l of ["How many years of experience do you have with Cypress?", "Rate your experience with Postman", "What type of device are you using?", "Understanding of Git"])
    it(`learned: ${l}`, () => expect(neverLearn(l)).toBe(false));
});
