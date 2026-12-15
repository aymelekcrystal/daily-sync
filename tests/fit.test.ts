import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { Llm } from "../engine/llm/llm.js";
import { backgroundOf, BATCH, candidateOf, FIT_VERSION, fitPrompt, judged, judgeFit, requirementsOf } from "../engine/pick/fit.js";
import { tasteFrom } from "../engine/pick/taste.js";
import type { JobRecord } from "../engine/core/types.js";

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
const LONG = "Plain software QA role testing web applications with Playwright, API tests in CI/CD. ".repeat(5);
const c = (id: string, title: string, desc = LONG) => candidateOf({ id, title, company: "Co", location: "Remote" }, desc);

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
    const llm = fakeLlm([new Error("limit"), `{"verdicts":[{"id":"j${BATCH}","fit":true,"why":"ok"},{"id":"j${BATCH + 1}","fit":"yes"}]}`]);
    const v = await judgeFit(llm, "bg", t, cs);
    expect(llm.prompts).toHaveLength(4); // two batches, then what is still missing is asked once more
    expect([...v.verdicts.keys()]).toEqual([`j${BATCH}`]); // "yes" is not a boolean: no verdict
    expect(v.verdicts.get(`j${BATCH}`)?.v).toBe(FIT_VERSION);
  });
  it("keeps the posting's own words behind a NO", async () => {
    const llm = fakeLlm(['{"verdicts":[{"id":"a","quote":"5+ years of vehicle testing","fit":false,"why":"vehicle testing required"},{"id":"b","quote":"","fit":true,"why":"web QA"}]}']);
    const v = await judgeFit(llm, "bg", t, [c("a", "Test Engineer"), c("b", "QA")]);
    expect(v.verdicts.get("a")?.why).toBe('vehicle testing required ("5+ years of vehicle testing")');
    expect(v.verdicts.get("b")?.why).toBe("web QA");
  });
  it("reads twice when asked: a disagreement makes the posting unsure, kept and not for automatic sending", async () => {
    const llm = fakeLlm(['{"verdicts":[{"id":"a","fit":true,"why":"web QA"},{"id":"b","fit":false,"why":"vehicle testing"}]}', '{"verdicts":[{"id":"a","quote":"Web3 required","fit":false,"why":"needs Web3"},{"id":"b","fit":false,"why":"vehicles"}]}']);
    const v = await judgeFit(llm, "bg", t, [c("a", "QA"), c("b", "Test Engineer")], "write", new Date(), { twice: true });
    expect(llm.prompts).toHaveLength(2);
    expect(llm.prompts[1]!.indexOf("[b]")).toBeLessThan(llm.prompts[1]!.indexOf("[a]")); // other order the second time
    expect(v.verdicts.get("a")).toMatchObject({ ok: true, unsure: true, why: 'borderline: needs Web3 ("Web3 required")' });
    expect(v.verdicts.get("b")).toMatchObject({ ok: false, why: "vehicle testing" });
    expect(v.verdicts.get("b")?.unsure).toBeUndefined();
    const failing = fakeLlm(['{"verdicts":[{"id":"a","fit":false,"why":"x"}]}', new Error("limit")]);
    const w = await judgeFit(failing, "bg", t, [c("a", "QA")], "write", new Date(), { twice: true });
    expect(w.verdicts.get("a")).toMatchObject({ ok: false });
  });
  it("asks nothing without a model or candidates", async () => {
    expect((await judgeFit(undefined, "bg", t, [c("a", "QA")])).verdicts.size).toBe(0);
    const llm = fakeLlm(["{}"]);
    expect((await judgeFit(llm, "bg", t, [])).verdicts.size).toBe(0);
    expect(llm.prompts).toHaveLength(0);
  });
  it("asks once more for a batch that failed or an id the model left out", async () => {
    const llm = fakeLlm(['{"verdicts":[{"id":"a","fit":true,"why":"ok"}]}', '{"verdicts":[{"id":"b","fit":false,"why":"vehicle testing"}]}']);
    const v = await judgeFit(llm, "bg", t, [c("a", "QA"), c("b", "Test Engineer")]);
    expect(v.verdicts.get("a")?.ok).toBe(true);
    expect(v.verdicts.get("b")?.ok).toBe(false);
    expect(llm.prompts[1]).not.toContain("[a]");
    const failed = fakeLlm([new Error("limit"), '{"verdicts":[{"id":"a","fit":true,"why":"ok"},{"id":"b","fit":true,"why":"ok"}]}']);
    const w = await judgeFit(failed, "bg", t, [c("a", "QA"), c("b", "QA")]);
    expect(w.errors).toEqual([]);
    expect(w.verdicts.size).toBe(2);
  });
  it("a posting with almost no text is kept but marked thin, without asking the model", async () => {
    const llm = fakeLlm(["{}"]);
    const v = await judgeFit(llm, "bg", t, [c("p", "QA/Test Engineer", "TIAG is hiring an experienced Software Test Automation Engineer...")]);
    expect(v.verdicts.get("p")).toMatchObject({ ok: true, thin: true });
    expect(llm.prompts).toHaveLength(0);
  });
  it("reads a long posting's requirements wherever they stand: location, language, clearance, management years", () => {
    const filler = (w: string) => `${w} we build great software together and value every teammate. `.repeat(30);
    const long = [
      "Senior QA Automation Engineer. Experience the future of design with us.",
      filler("Intro"),
      "Location: Hannover - Germany",
      filler("Duties"),
      "Minimum Qualifications: 5+ years of management experience in Quality Engineering. Proficiency in Python.",
      filler("Benefits"),
      "Languages: Russian and English (working proficiency).",
      "An active final Secret clearance on your start date.",
      filler("Legal"),
    ].join("\n");
    const r = requirementsOf(long);
    expect(r.length).toBeLessThan(5200);
    for (const must of ["Experience the future", "Hannover - Germany", "5+ years of management experience", "Languages: Russian", "active final Secret clearance"]) expect(r).toContain(must);
    expect(requirementsOf("short posting")).toBe("short posting");
  });
  it("the rules name what the first version missed", () => {
    const p = fitPrompt("bg", t, [c("a", "QA")]);
    for (const must of [/people-management experience/, /outside the United States/, /language other than English/, /North Carolina/, /penetration testing/]) expect(p).toMatch(must);
  });
  it("only her own sends are examples: not automatic sends, not jobs judged unfit", () => {
    const rec = (id: string, note: string, fit?: boolean): JobRecord => ({ id, state: "submitted", job: { id, title: id, company: "Co", url: "u", location: "", posted: "" } as JobRecord["job"], description: "", history: [{ state: "posted", at: "1" }, { state: "submitted", at: "2", note }], ...(fit === undefined ? {} : { fit: { ok: fit, why: "", at: "" } }) });
    const taste = tasteFrom([rec("hers", "sent by her (extension)"), rec("auto", "sent automatically (extension)"), rec("cloud", "sent automatically"), rec("unfit", "sent by her (extension)", false)]);
    expect(taste.sent.map((x) => x.title)).toEqual(["hers"]);
  });
  it("a verdict from older rules counts as not judged", () => {
    const r = { fit: { ok: true, why: "", at: "" } } as JobRecord;
    expect(judged(r)).toBe(false);
    r.fit!.v = FIT_VERSION;
    expect(judged(r)).toBe(true);
    expect(judged({} as JobRecord)).toBe(false);
  });
});

describe("model answers with extra text", () => {
  it("takes the first complete JSON object when text or a second object follows", async () => {
    const llm = fakeLlm(['{"verdicts":[{"id":"a1","fit":true,"why":"web QA {mobile}"}]}\n\n{"note":"second"}']);
    const { json } = await import("../engine/llm/llm.js");
    expect(await json(llm, "p", "write")).toEqual({ verdicts: [{ id: "a1", fit: true, why: "web QA {mobile}" }] });
  });
});
