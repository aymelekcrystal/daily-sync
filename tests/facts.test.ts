import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../engine/core/config.js";
import type { Question } from "../engine/core/types.js";
import { answerFor } from "../engine/forms/answers.js";
import { checkMatch, mappable, mapToFacts } from "../engine/forms/factmap.js";
import { factValue, yearBand, type Facts } from "../engine/forms/facts.js";
import { root, ScriptedLlm } from "./helpers.js";

// sample sheet for the tests (not her answers)
const FACTS: Facts = {
  degree: { level: "Bachelor's", field: "Computer Engineering", school: "Sample University", year: "2010", city: "Ankara, Turkey", usEquivalent: true },
  clearanceEligible: "yes", backgroundCheck: true, drugTest: true, legalAllNo: true, nonCompete: false, otherEmployers: [], resumeEmployers: ["Teladoc", "Allstate"],
  relativesAtCompanies: "no", referred: "no", militaryOrGov5y: false, attest: true, hybridElsewhere: "yes", onsiteElsewhere: "no", relocationAssistance: "no", travelPercent: 25,
  employment: ["fulltime", "contract-w2"], hourlyRate: 55, county: "Wake County", sms: true, heardFrom: "LinkedIn", interviewRecording: true, english: "Native", languages: ["English", "Turkish"],
  industries: ["fintech", "healthcare"], ledTeams: "mentor", accessibility: false, mobile: "both", years: { qa: 7, automation: 7, selenium: 7, playwright: 5 },
};
const base = loadConfig(root);
const cfg = { ...base, answers: { ...base.answers, facts: FACTS as Record<string, unknown>, factMap: {} } };
const job = { id: "g:a:1", ats: "greenhouse", board: "a", title: "QA", company: "Acme Corp", location: "", url: "u", posted: "", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false };
const ctx = (company = "Acme Corp") => ({ profile: cfg.profile, answers: cfg.answers, job: { ...job, company }, now: new Date("2026-12-24T12:00:00Z") });
const q = (label: string, extra: Partial<Question> = {}): Question => ({ key: "k", label, type: "select", required: true, options: ["Yes", "No"], ...extra });
const val = (a: ReturnType<typeof answerFor>) => (a.kind === "value" ? a.value : a.kind);

describe("fact sheet answers", () => {
  it("answers the recurring yes/no questions from her facts", () => {
    expect(val(answerFor(q("Are you willing to undergo a background check, in compliance with applicable laws?"), ctx()))).toBe("Yes");
    expect(val(answerFor(q("Have you agreed to any post-employment restrictions, such as non-competition or non-solicitation restrictions?"), ctx()))).toBe("No");
    expect(val(answerFor(q("We may use SMS during the hiring process. Do you give us permission to text you?"), ctx()))).toBe("Yes");
    expect(val(answerFor(q("Have you ever been convicted in any court of a felony?"), ctx()))).toBe("No");
    expect(val(answerFor(q("Do you have any relatives, spouses, partners or in-laws currently employed at Acme?"), ctx()))).toBe("No");
    expect(val(answerFor(q("Eligibility to obtain and maintain a U.S. personnel security clearance."), ctx()))).toBe("Yes");
    expect(val(answerFor(q("Do you hold a security clearance?", { options: ["None", "Secret", "Top Secret"] }), ctx()))).toBe("None");
  });
  it("a worked-here-before question is No, unless the company is one of hers", () => {
    expect(val(answerFor(q("Have you ever been employed by Acme or any of its subsidiaries?"), ctx()))).toBe("No");
    expect(answerFor(q("Have you previously worked for Teladoc?"), ctx("Teladoc Health")).kind).toBe("ask");
    expect(val(answerFor(q("If you were referred by a current Acme employee, please type their name here.", { type: "text", options: undefined }), ctx()))).toBe("N/A");
    expect(answerFor(q("Referral code from a current employee", { type: "text", options: undefined, required: false }), ctx()).kind).toBe("skip");
  });
  it("offices elsewhere: hybrid follows her choice, living there is No, a relocate option wins", () => {
    expect(val(answerFor(q("This is a hybrid position in our Chicago office. Are you available for hybrid work?"), ctx()))).toBe("Yes");
    expect(val(answerFor(q("Are you able to commute to our office in Los Angeles 5 days a week?"), ctx()))).toBe("No");
    expect(val(answerFor(q("Are you currently based in the San Francisco Bay Area?"), ctx()))).toBe("No");
    expect(val(answerFor(q("Are you CURRENTLY local and commutable to Harrisburg PA?"), ctx()))).toBe("No");
    expect(val(answerFor(q("Are you located in one of the following states: GA, NC, VA?"), ctx()))).toBe("Yes");
    const nyc = ["Yes, local to NYC", "No, but willing to relocate to NYC", "No, not able to relocate"];
    expect(val(answerFor(q("Are you local to NYC and able to commute in for a Hybrid work schedule?", { options: nyc }), ctx()))).toBe("No, but willing to relocate to NYC");
    expect(answerFor(q("Which town or city are you currently based in?", { type: "text", options: undefined }), ctx()).kind).not.toBe("ask");
  });
  it("years per skill: number, band, and never for a skill she did not list", () => {
    expect(val(answerFor(q("How many years you have experience with Playwright?", { type: "text", options: undefined }), ctx()))).toBe("5");
    expect(val(answerFor(q("How many years of experience building and maintaining test automation in production?", { options: ["Less than 1 year", "1-2 years", "More than 2 years"] }), ctx()))).toBe("More than 2 years");
    expect(answerFor(q("How many years of experience do you have testing WebRTC or other real-time audio/video applications?", { type: "text", options: undefined }), ctx()).kind).toBe("ask");
    expect(yearBand(["None", "Less than 1 year", "1 - 2 years", "3-4 years", "5+ years"], 7)).toBe("5+ years");
    expect(yearBand(["0", "<1", "1", "2", "10+"], 0)).toBe("0");
  });
  it("education, how she heard, consent boxes", () => {
    expect(val(answerFor(q("Degree", { options: ["High School Diploma/GED", "Bachelor's Degree", "Master's Degree"] }), ctx()))).toBe("Bachelor's Degree");
    expect(val(answerFor(q("School Name", { type: "text", options: undefined }), ctx()))).toBe("Sample University");
    expect(val(answerFor(q("How did you hear about this job?", { options: ["Indeed", "LinkedIn", "Other"] }), ctx()))).toBe("LinkedIn");
    expect(val(answerFor(q("I certify that my answers are true and complete to the best of my knowledge.", { type: "checkbox", options: undefined }), ctx()))).toBe("true");
    expect(answerFor(q("I understand that next steps will be sent via email and I have marked the sender addresses above as safe.", { type: "checkbox", options: undefined }), ctx()).kind).not.toBe("value");
  });
  it("without a fact sheet nothing changes", () => {
    const c0 = { ...ctx(), answers: { ...cfg.answers, facts: undefined } };
    expect(answerFor(q("Do you accept a background check?"), c0).kind).toBe("ask");
  });
});

describe("model matching of new wordings", () => {
  it("keeps only matches to an existing fact with an existing option", () => {
    expect(checkMatch(FACTS, { options: ["Yes", "No"] }, { fact: "interviewRecording", answer: "Yes" })).toEqual({ fact: "interviewRecording", answer: "Yes", from: "true" });
    expect(checkMatch(FACTS, { options: ["Yes", "No"] }, { fact: "madeUp", answer: "Yes" })).toBeUndefined();
    expect(checkMatch(FACTS, { options: ["Yes", "No"] }, { fact: "sms", answer: "Maybe" })).toBeUndefined();
    expect(factValue(FACTS, "years.selenium")).toBe("7");
    expect(mappable({ label: "Are you applying via an automated script?", type: "radio" })).toBe(false);
    expect(mappable({ label: "What is your expected salary?", type: "text" })).toBe(false);
  });
  it("saves a match to answers.yaml and answers the same wording in code afterwards", async () => {
    const dir = mkdtempSync(join(tmpdir(), "facts-"));
    cpSync(join(root, "profile"), dir, { recursive: true });
    const c = { ...cfg, profileDir: dir, answers: { ...cfg.answers, factMap: {} } };
    const llm = new ScriptedLlm([[/FACT SHEET/, () => ({ answers: [{ q: 1, fact: "interviewRecording", answer: "Yes" }, { q: 2, fact: null }] })]]);
    const qs = [q("Are you OK being on camera and recorded during our calls with the panel?"), q("Have you used our product before?")];
    const m = await mapToFacts(llm, c, qs);
    expect(m.size).toBe(1);
    expect(readFileSync(join(dir, "answers.yaml"), "utf8")).toMatch(/factMap:[\s\S]*interviewRecording/);
    expect(val(answerFor(qs[0]!, { ...ctx(), answers: c.answers }))).toBe("Yes");
    // her fact changes: the old match no longer applies
    const changed = { ...c.answers, facts: { ...FACTS, interviewRecording: false } as Record<string, unknown> };
    expect(answerFor(qs[0]!, { ...ctx(), answers: changed }).kind).toBe("ask");
  });
});

describe("second round (2026-12-24 evening)", () => {
  const more: Facts = { ...FACTS, did: ["frameworks", "strategy", "apiUi", "cicd"], tools: "Playwright, Selenium", mainLanguage: "JavaScript or TypeScript", address: "1 Sample St, Raleigh, NC 27616", byQuestion: { "are you a collector": "No" }, years: { qa: 7, automation: 7, ai: 2 } };
  const c2 = (company = "Acme Corp") => ({ ...ctx(company), answers: { ...cfg.answers, facts: more as Record<string, unknown> } });
  it("profile-only wordings: status pickers, US work, Eastern hours, monthly pay, pay type", () => {
    expect(val(answerFor(q("What is your current immigration status in the United States? (Select the option that best describes your status.)", { options: ["Green Card holder", "US Citizen", "H-1B"] }), c2()))).toBe("US Citizen");
    expect(val(answerFor(q("Are you authorized to work lawfully in the United States?", { options: ["Yes, but I will require sponsorship", "Yes, and I will not require sponsorship now or in the future.", "No"] }), c2()))).toBe("Yes, and I will not require sponsorship now or in the future.");
    expect(val(answerFor(q("Are you able to work in the United States?"), c2()))).toBe("Yes");
    expect(val(answerFor(q("Can you work at least 3 to 4 hours a day overlapping with U.S. Eastern business hours?"), c2()))).toBe("Yes");
    expect(val(answerFor(q("What is your monthly expected compensation? Please express it in USD.", { type: "number", options: undefined }), c2()))).toBe("8750");
    expect(val(answerFor(q("Desired Salary Type", { options: ["--", "Hourly", "Yearly"] }), c2()))).toBe("Yearly");
  });
  it("thresholds, ticked list, exact questions", () => {
    expect(val(answerFor(q("Do you have at least 2 years of experience in software QA or testing?"), c2()))).toBe("Yes");
    expect(val(answerFor(q("Do you have more than 10 years of exp?"), c2()))).toBe("No");
    expect(val(answerFor(q("Do you have experience designing, building and leading test automation frameworks?"), c2()))).toBe("Yes");
    expect(val(answerFor(q("Do you have experience with cloud platforms such as AWS, Azure, or GCP."), c2()))).toBe("No");
    expect(val(answerFor(q("Are you a collector?"), c2()))).toBe("No");
    expect(val(answerFor(q("What is your physical address?", { type: "textarea", options: undefined }), c2()))).toBe("1 Sample St, Raleigh, NC 27616");
    expect(val(answerFor(q("In which language do you write most of your test code?", { options: ["Python", "Java", "JavaScript or TypeScript"] }), c2()))).toBe("JavaScript or TypeScript");
    expect(answerFor(q("Do you have the required license/certification required to perform this position?"), c2()).kind).toBe("ask");
  });
});

describe("review of 2026-12-25: wrong answers seen on waiting forms", () => {
  const yn = { options: ["Yes", "No"] };
  const t = (label: string, extra: Partial<Question> = {}) => q(label, { type: "text", options: undefined, ...extra });
  it("sponsorship, citizenship, status and relocation", () => {
    expect(val(answerFor(q("Are you legally authorized to work in the United States without current or future sponsorship or transfer of sponsorship?", yn), ctx()))).toBe("Yes");
    expect(val(answerFor(q("Have you ever renounced your United States citizenship?", yn), ctx()))).toBe("No");
    expect(val(answerFor(t("Visa Status (H-1/GC/Citizen)"), ctx()))).toBe("US Citizen");
    const springs = ["Yes, I live in or near Colorado Springs, CO.", "No, but I'm willing to relocate to Colorado Springs, CO.", "No, and I'm not willing to relocate."];
    expect(val(answerFor(q("Are you currently located in or near Colorado Springs, CO? If not, are you willing to relocate to Colorado Springs, CO?", { options: springs }), ctx()))).toBe(springs[1]);
    const boston = ["I live in the Boston area and can commute to the office on a hybrid schedule", "I live outside the Boston area and will relocate at my own expense before starting", "I need a fully remote role"];
    expect(answerFor(q("This role is hybrid in our Boston office. Which statement best describes your situation?", { options: boston }), ctx()).kind).toBe("ask");
    expect(val(answerFor(t("If yes, what type of sponsorship (i.e. H1B, TN, etc)?", { required: false }), ctx()))).toBe("skip");
    expect(val(answerFor(t("If yes, please specify name and relationship"), ctx()))).toBe("N/A");
  });
  it("her phone only in a phone box", () => {
    expect(val(answerFor(t("Mobile Number"), ctx()))).toBe(cfg.profile.person.phone.display);
    expect(answerFor(t("Describe a mobile app you tested on both Android and iOS.", { type: "textarea" }), ctx()).kind).not.toBe("value");
    expect(answerFor(t("Company Phone Number", { required: false }), ctx()).kind).toBe("skip");
    expect(answerFor(t("Work Phone", { required: false }), ctx()).kind).toBe("skip");
    expect(val(answerFor(q("Mobile", { options: ["United States +1", "United Kingdom +44", "Canada +1"] }), ctx()))).toBe("United States +1");
    expect(val(answerFor(t("Our interview process typically consists of phone, Zoom, and/or in-person interviews. Are there any accommodations you would like to request at this time?"), ctx()))).toBe("No");
    expect(answerFor(q("First Name", { options: ["-None-", "Mr.", "Mrs.", "Ms."] }), ctx()).kind).toBe("ask");
  });
  it("addresses, dates and an employment-history section", () => {
    const pay = { ...ctx(), job: { ...job, ats: "paylocity" } };
    expect(answerFor(t("Starting Salary", { required: false }), pay).kind).toBe("skip");
    expect(answerFor(t("Start Date", { required: false }), pay).kind).toBe("skip");
    expect(val(answerFor(t("Start Date & End Date (or Expected Graduation)", { required: false }), ctx()))).toBe("skip");
    expect(val(answerFor(t("Provide your current address (including street, city, state, ZIP, and country)."), ctx()))).toContain(`${cfg.profile.person.zip}, United States`);
    expect(val(answerFor(t("Location (city, state or zip code)"), ctx()))).toBe("Raleigh, NC");
    expect(val(answerFor(t("City"), ctx()))).toBe("Raleigh");
    expect(val(answerFor(q("Notice Period", { options: ["Immediately", "10 days", "20 days", "30 days"] }), ctx()))).toBe("20 days");
    expect(val(answerFor(q("Soonest start date - Month", { options: ["Month", "January", "February"] }), ctx()))).toBe("January");
  });
  it("pay in the unit asked, year bands, how she heard, consent and offices", () => {
    expect(val(answerFor(t("What is your expected rate in USD? Please include whether it's hourly, monthly, or per project.", { type: "textarea" }), ctx()))).toBe("$95,000 - $115,000 per year");
    expect(val(answerFor(t("Requested Salary/Hrly (W2)"), ctx()))).toBe("$55 per hour");
    expect(answerFor(t("Expected Salary / Day Rate"), ctx()).kind).toBe("ask");
    expect(val(answerFor(q("Years of Experience", { options: ["No experience", "1+ year", "5+ year", "7+ year", "8+ year"] }), ctx()))).toBe("7+ year");
    expect(answerFor(q("How did you hear about us?", { options: ["Ad on Website", "Indeed", "Other"] }), ctx()).kind).toBe("ask");
    expect(answerFor(t("I consent to Acme retaining my personal information for consideration for future job opportunities for up to 24 months.", { type: "checkbox", required: false }), ctx()).kind).toBe("skip");
    expect(answerFor(q("Are you open to working in person in our London office 2-3 times a week?", { ...yn, required: false }), ctx()).kind).toBe("skip");
  });
  it("test-automation experience is not an automated-applicant question", () => {
    expect(answerFor(q("Do you have at least 5 years of hands-on experience designing, developing, and maintaining automated software tests?", yn), ctx()).kind).not.toBe("manual");
    expect(answerFor(q("Are you a person of transgender experience?", { options: ["I CHOOSE NOT TO DISCLOSE", "NO", "YES"] }), ctx()).kind).not.toBe("manual");
    expect(answerFor(q("Are you applying via an automated tool?", yn), ctx()).kind).toBe("manual");
  });
});
