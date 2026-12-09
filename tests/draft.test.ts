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
