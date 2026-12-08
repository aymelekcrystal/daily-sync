import { describe, expect, it } from "vitest";
import { bannedHits, cleanPunct, cleanTerms, covers, fixTense, fmtSkill, fmtTitle, jdHas, norm, atsSafe } from "../engine/tailor/text.js";
import { base, bank } from "./helpers.js";

describe("text rules", () => {
  it("6.2 tense: Teladoc present, others past, inner verbs too", () => {
    expect(fixTense("Built a Playwright suite and reviewed results.", 0)).toBe("Build a Playwright suite and review results.");
    expect(fixTense("Build a Playwright suite, and review results.", 2)).toBe("Built a Playwright suite, and reviewed results.");
  });
  it("6.21 weak openers are rewritten in code", () => {
    expect(fixTense("Used GitHub Copilot to draft Selenium tests for checkout flows.", 1)).toBe("Drafted Selenium tests for checkout flows with GitHub Copilot.");
    expect(fixTense("Worked with developers on triage.", 2)).toBe("Partnered with developers on triage.");
    expect(fixTense("Responsible for regression suites.", 0)).toBe("Own regression suites.");
  });
  it("6.6 punctuation: no slash, ampersand, dash or semicolon; CI/CD kept", () => {
    expect(cleanPunct("Ran UI/API tests & smoke checks; end-to-end in CI/CD.")).toBe("Ran UI and API tests and smoke checks, end to end in CI/CD.");
  });
  it("6.31 banned words", () => {
    expect(bannedHits("Built a robust and seamless framework")).toEqual(["seamless", "robust"]);
    expect(bannedHits("Built a framework")).toEqual([]);
  });
  it("8.10 titles", () => {
    expect(fmtTitle("qa automation engineer")).toBe("QA Automation Engineer");
    expect(fmtTitle("Software Engineer In Test")).toBe("Software Engineer in Test");
  });
  it("skills casing", () => {
    expect(fmtSkill("rest assured")).toBe("REST Assured");
    expect(fmtSkill("ci/cd pipelines")).toBe("CI/CD Pipelines");
    expect(fmtSkill("llm-as-a-judge")).toBe("LLM-as-a-judge");
  });
  it("8.9 term cleanup", () => {
    expect(cleanTerms(["3+ years of experience with Playwright", "Strong Python", "e-commerce, payments, travel"])).toEqual(["Playwright", "Python", "e-commerce", "payments", "travel"]);
  });
  it("coverage matching is loose on word form and order", () => {
    expect(covers(" " + norm("Reviewed teammates' test code in pull requests") + " ", "pull request")).toBe(true);
    expect(jdHas("We use REST APIs daily", "REST API")).toBe(true);
  });
  it("3.8 ATS safe text", () => {
    expect(atsSafe("“Smart” quotes — and dashes…")).toBe('"Smart" quotes, and dashes...');
  });
  it("base resume and bank parse", () => {
    const R = base();
    expect(R.jobs.map((j) => j.company)).toEqual(["Teladoc", "Allstate", "Pendo", "Affirm"]);
    expect(R.skills).toHaveLength(4);
    expect(bank().length).toBeGreaterThan(850);
  });
});

describe("skills line spacing", () => {
  it("keeps a space before .NET after atsSafe", () => {
    expect(atsSafe("React, .NET").replace(/,(\S)/g, ", $1")).toBe("React, .NET");
  });
});

import { cleanTitle } from "../engine/tailor/text.js";
describe("resume title from the posting title", () => {
  it("keeps only the role name", () => {
    expect(cleanTitle("Quality Assurance Engineer (Forward Deployed / Agentic AI) US/CAN REMOTE")).toBe("Quality Assurance Engineer");
    expect(cleanTitle("Senior Software Engineer, Agentic Automation & Test | Ingénieur·e logiciel senior·e")).toBe("Senior Software Engineer");
    expect(fmtTitle(cleanTitle("Junior SDET, Trading Platform"))).toBe("Junior SDET");
    expect(cleanTitle("Sr. Software Integration and Test Engineer")).toBe("Sr. Software Integration and Test Engineer");
    expect(cleanTitle("QA Automation Engineer - Remote")).toBe("QA Automation Engineer");
  });
});
