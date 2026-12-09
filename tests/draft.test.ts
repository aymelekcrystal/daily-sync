import { describe, expect, it } from "vitest";
import { draftAnswers, isDraftable } from "../engine/forms/draft.js";
import type { Llm } from "../engine/llm/llm.js";

describe("open-ended answers", () => {
  it("drafts only motivation / fit questions, never factual ones", () => {
    expect(isDraftable({ label: "Why do you want to work at Acme?", type: "textarea" })).toBe(true);
    expect(isDraftable({ label: "What interests you about this role?", type: "textarea" })).toBe(true);
    expect(isDraftable({ label: "Tell us about yourself", type: "textarea" })).toBe(true);
    expect(isDraftable({ label: "Years of experience with Playwright", type: "text" })).toBe(false);
    expect(isDraftable({ label: "Why do you want to work here?", type: "select" })).toBe(false);
  });
  it("parses the model's JSON array and drops unusable entries", async () => {
    const llm: Llm = { name: "fake", usage: { calls: 0, inputTokens: 0, outputTokens: 0 }, text: async () => 'Here:\n["I like how Acme builds tools for nurses — it matters to me.", ""]' };
    const r = await draftAnswers(llm, ["Why Acme?", "Why this role?"], "Acme", "QA", "jd", "resume");
    expect(r[0]).toBe("I like how Acme builds tools for nurses, it matters to me.");
    expect(r[1]).toBeUndefined();
  });
});

describe("which written questions are drafted", () => {
  it("drafts qualification and experience essays, never facts", async () => {
    const { isDraftable } = await import("../engine/forms/draft.js");
    expect(isDraftable({ label: "Describe how your skills, education, and professional experience meets the minimum qualifications described in this job posting", type: "textarea" })).toBe(true);
    expect(isDraftable({ label: "Tell us about a time you found a critical bug", type: "textarea" })).toBe(true);
    expect(isDraftable({ label: "Why do you want to work here?", type: "text" })).toBe(true);
    expect(isDraftable({ label: "Address", type: "textarea" })).toBe(false);
    expect(isDraftable({ label: "Salary expectations", type: "textarea" })).toBe(false);
    expect(isDraftable({ label: "Will you require visa sponsorship? Please explain", type: "textarea" })).toBe(false);
    expect(isDraftable({ label: "City", type: "text" })).toBe(false);
  });
});

describe("story follow-ups", () => {
  it("drafts the short parts of a story question", () => {
    for (const l of ["What was the problem?", "What did you specifically do?", "What measurable outcome did it produce?", "Provide any evidence of exceptional ability"])
      expect(isDraftable({ label: l, type: "textarea" })).toBe(true);
    expect(isDraftable({ label: "What was the problem?", type: "text" })).toBe(false);
  });
});

describe("never drafted", () => {
  it("questions about AI-written applications", () => {
    expect(isDraftable({ label: "Did you use AI tools (such as ChatGPT) to write your application? Please explain.", type: "textarea" })).toBe(false);
    expect(isDraftable({ label: "Describe how you use AI tools in your testing work", type: "textarea" })).toBe(true);
  });
});
