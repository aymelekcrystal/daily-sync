import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { Llm } from "../engine/llm/llm.js";
import { backgroundOf, BATCH, candidateOf, fitPrompt, judgeFit, requirementsOf } from "../engine/pick/fit.js";

function fakeLlm(answers: (string | Error)[]): Llm & { prompts: string[] } {
  const prompts: string[] = [];
  let i = 0;
  return { name: "fake", usage: { calls: 0, inputTokens: 0, outputTokens: 0 }, prompts, async text(p: string) { prompts.push(p); const a = answers[Math.min(i++, answers.length - 1)]!; if (a instanceof Error) throw a; return a; } };
}

const AEROVECT = `## Who We Are
AeroVect is transforming ground handling with autonomy.
We are seeking a Systems Test Engineer to lead V&V of our self-driving vehicles.
## You Will
• Operate and monitor AVs in various driving modes
## You Have
• 5+ years of hands-on experience in vehicle testing, embedded systems, and / or robotics
• Familiarity with structured test processes (e.g., V-model, HIL/SIL testing)
## We Prefer
• Experience with DOORS, Jama`;

const t = { skipped: [{ title: "MEP Quality Assurance Agent", company: "Budderfly", gist: "" }], sent: [{ title: "QA Engineer", company: "Tiled", gist: "" }] };
const c = (id: string, title: string, desc = "") => candidateOf({ id, title, company: "Co", location: "Remote" }, desc);

describe("fit check: does the posting fit her background", () => {
  it("reads the requirements part of a posting, with the role summary", () => {
    const r = requirementsOf(AEROVECT);
    expect(r).toContain("5+ years of hands-on experience in vehicle testing");
    expect(r).toContain("self-driving vehicles");
  });
  it("her background is the resume summary and skills, not the job bullets", () => {
    const b = backgroundOf(readFileSync("profile/base_resume.txt", "utf8"));
    expect(b).toMatch(/QA Automation Engineer with/);
    expect(b).not.toMatch(/Mar 2025 to Present/);
  });
  it("the prompt has her background, her skips and sends, and each posting's requirements", () => {
    const p = fitPrompt("QA Automation Engineer, 7+ years", t, [c("a1", "Senior Systems Test Engineer", AEROVECT)]);
    expect(p).toContain("QA Automation Engineer, 7+ years");
    expect(p).toContain("MEP Quality Assurance Agent");
    expect(p).toContain("QA Engineer · Tiled");
    expect(p).toContain("[a1] Senior Systems Test Engineer");
    expect(p).toContain("vehicle testing");
    expect(p).toMatch(/vehicles, autonomous vehicles/);
  });
  it("keeps the model's verdicts for known ids only", async () => {
    const llm = fakeLlm(['```json\n{"verdicts":[{"id":"a1","fit":false,"why":"self-driving vehicle testing"},{"id":"b2","fit":true,"why":"web QA"},{"id":"zzz","fit":false}]}\n```']);
    const v = await judgeFit(llm, "bg", t, [c("a1", "Systems Test Engineer", AEROVECT), c("b2", "QA Engineer")]);
    expect(v.verdicts.get("a1")?.ok).toBe(false);
    expect(v.verdicts.get("b2")?.ok).toBe(true);
    expect(v.verdicts.has("zzz")).toBe(false);
  });
  it("judges in batches, and a failed batch gives no verdicts (picking keeps those postings)", async () => {
    const cs = Array.from({ length: BATCH + 2 }, (_, i) => c(`j${i}`, "QA Engineer"));
    const llm = fakeLlm([new Error("limit"), '{"verdicts":[{"id":"j10","fit":true,"why":"ok"},{"id":"j11","fit":"yes"}]}']);
    const v = await judgeFit(llm, "bg", t, cs);
    expect(llm.prompts).toHaveLength(2);
    expect(v.errors[0]).toMatch(/limit/);
    expect([...v.verdicts.keys()]).toEqual(["j10"]); // "yes" is not a boolean: no verdict
  });
  it("asks nothing without a model or candidates", async () => {
    expect((await judgeFit(undefined, "bg", t, [c("a", "QA")])).verdicts.size).toBe(0);
    const llm = fakeLlm(["{}"]);
    expect((await judgeFit(llm, "bg", t, [])).verdicts.size).toBe(0);
    expect(llm.prompts).toHaveLength(0);
  });
});
