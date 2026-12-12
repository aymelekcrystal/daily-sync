import { describe, expect, it } from "vitest";
import { tailor } from "../engine/tailor/tailor.js";
import { extractText } from "../engine/tailor/pdfcheck.js";
import { Session } from "../engine/tailor/session.js";
import { ScriptedLlm, base, bank, fx, learned } from "./helpers.js";

const M = JSON.parse(fx("topstep-model.json"));
const JD = fx("jd-topstep.txt");
const header = { name: "Crystal Aymelek", location: "Raleigh, NC. US Citizen", phone: "(919) 635-5077", email: "aymelek.crystal@gmail.com" };

function llm() {
  return new ScriptedLlm([
    [/^Analyze this job posting/, () => M.analysis],
    [/^You write the 3 sentence summary/, () => M.summary],
    [/^You are tailoring the experience bullets/, () => M.bullets],
    [/^Fix this resume summary/, () => M.summary.final],
    [/^You are polishing a tailored resume/, () => ({ fixes: [] })],
    [/^Rewrite each listed resume bullet/, () => ({ bullets: [] })],
  ]);
}

describe("analysis filter (8.9)", () => {
  it("keeps only real posting terms, drops alternatives she does not know", () => {
    const A = Session.vetAnalysis(M.analysis, JD, base(), learned());
    expect(A.title).toBe("Junior SDET");
    expect(A.dropped).toContain("cypress"); // "Playwright, Cypress, Selenium, or similar": she knows Playwright and Selenium
    expect(A.dropped).not.toContain("selenium");
    expect(A.must).toContain("Playwright");
    expect(A.must).not.toContain("REST APIs"); // not a tool name and not a QA method word: Skills only via the scan
  });
});

describe("full tailoring with a scripted model", () => {
  it("produces a one page PDF with the posting title, her header and checked text", async () => {
    const m = llm();
    const r = await tailor(m, { jd: JD, company: "Topstep", title: "Junior SDET", base: base(), learn: learned(), bank: bank(), header, usePlan: false });
    expect(r.fastPath).toBe(false);
    // two writing calls run together, analysis and repairs are "quick"
    expect(m.prompts.filter((p) => p.tier === "write").length).toBeGreaterThanOrEqual(2);
    expect(m.prompts[0]!.tier).toBe("quick");
    expect(r.resume.jobs[0]!.title).toBe("Junior SDET"); // 3.12
    expect(r.resume.jobs.map((j) => j.bullets.length)).toEqual([6, 5, 6, 4]);
    expect(r.resume.skills).toHaveLength(4);
    // 7.14 blocked skills never appear (Selenium Grid, Maven, Cypress, Traceability ...)
    const sk = r.resume.skills.join(", ");
    for (const b of ["Selenium Grid", "Maven", "Cypress", "Traceability"]) expect(sk).not.toContain(b);
    // 7.4 posting tools added word for word
    expect(sk).toContain("GitHub Actions");
    const { pages, text } = await extractText(r.pdf);
    expect(pages).toBe(1);
    expect(text).toContain("Raleigh, NC | (919) 635-5077 | aymelek.crystal@gmail.com | US Citizen");
    expect(text).not.toMatch(/EDUCATION|Hacettepe/);
    expect(r.problems.filter((p) => /PDF/.test(p))).toEqual([]);
  });

  it("one-call variant asks for bullets and summary in a single writing call", async () => {
    const m = new ScriptedLlm([
      [/^Analyze this job posting/, () => M.analysis],
      [/SECOND TASK IN THE SAME REPLY/, () => ({ ...M.bullets, summary: M.summary })],
      [/^Fix this resume summary/, () => M.summary.final],
      [/^You are polishing a tailored resume/, () => ({ fixes: [] })],
      [/^Rewrite each listed resume bullet/, () => ({ bullets: [] })],
    ]);
    const r = await tailor(m, { jd: JD, company: "Topstep", title: "Junior SDET", base: base(), learn: learned(), bank: bank(), header, usePlan: true, oneCall: true });
    expect(m.prompts.filter((p) => /^You write the 3 sentence summary/.test(p.prompt))).toHaveLength(0);
    expect(r.resume.summary).toMatch(/^Junior SDET with 7\+ years/);
  });

  it("a repair round that makes things worse is undone", async () => {
    let bad = "";
    const m = new ScriptedLlm([
      [/^Analyze this job posting/, () => M.analysis],
      [/^You write the 3 sentence summary/, () => M.summary],
      [/^You are tailoring the experience bullets/, () => M.bullets],
      [/^Fix this resume summary/, () => M.summary.final],
      [/^You are polishing a tailored resume/, (p) => {
        // copy bullet 0 over bullets 1..3: more repeats than before
        const first = /\n0: \[[^\]]*\] (.*)/.exec(p)![1]!;
        bad = first;
        return { fixes: [1, 2, 3].map((i) => ({ i, text: first })) };
      }],
      [/^Rewrite each listed resume bullet/, () => ({ bullets: [] })],
    ]);
    const r = await tailor(m, { jd: JD, company: "Topstep", title: "Junior SDET", base: base(), learn: learned(), bank: bank(), header, usePlan: false });
    const teladoc = r.resume.jobs[0]!.bullets;
    expect(bad).not.toBe("");
    expect(teladoc.filter((b) => b === teladoc[0]).length).toBe(1);
  });

  it("wording polish: a repeated phrase is reworded, a rewording that brings a new repeat is refused and tried again", async () => {
    const good = "Performed regression testing on payment and loan application flows to confirm existing behavior after each application change.";
    const repeat = "Performed regression testing on payment and loan application flows, covering edge and error cases after each application change.";
    const worse = "Performed regression testing on payment and loan application flows, covering edge and error cases with clear reproduction steps.";
    const bullets = JSON.parse(JSON.stringify(M.bullets));
    bullets.jobs[3][1] = { new: repeat }; // "covering edge and error cases" is already in an Allstate bullet
    const asked: string[] = [];
    const m = new ScriptedLlm([
      [/^Analyze this job posting/, () => M.analysis],
      [/^You write the 3 sentence summary/, () => M.summary],
      [/^You are tailoring the experience bullets/, () => bullets],
      [/^Fix this resume summary/, () => M.summary.final],
      [/^You are polishing a tailored resume/, () => ({ fixes: [] })],
      [/^Rewrite each listed resume bullet/, () => ({ bullets: [] })],
      [/^Reword the listed resume bullets/, (p) => {
        asked.push(p.slice(p.indexOf("BULLETS TO REWORD")));
        const i = Number(/\n(\d+): Performed regression testing on payment/.exec(asked[asked.length - 1]!)![1]);
        return { fixes: [{ i, text: asked.length === 1 ? worse : good }] };
      }],
    ]);
    const r = await tailor(m, { jd: JD, company: "Topstep", title: "Junior SDET", base: base(), learn: learned(), bank: bank(), header, usePlan: false });
    expect(asked.length).toBe(2);
    expect(asked[0]).toMatch(/Performed regression testing on payment[^\n]*\n   notes: repeats the phrase/);
    expect(asked[1]).toMatch(/Performed regression testing on payment[^\n]*\n   notes: [^\n]*\n   your last try was not accepted: /);
    expect(r.resume.jobs[3]!.bullets).toContain(good);
    expect(r.problems.filter((x) => /payment and loan application flows/.test(x))).toEqual([]);
  });

  it("a rate limit stops the tailoring and is thrown to the caller", async () => {
    const { RateLimited } = await import("../engine/llm/llm.js");
    const m = new ScriptedLlm([[/./, () => { throw new RateLimited(); }]]);
    await expect(tailor(m, { jd: JD, company: "Topstep", title: "Junior SDET", base: base(), learn: learned(), bank: [], header, usePlan: false })).rejects.toBeInstanceOf(RateLimited);
  });
});

describe("bullet and summary checks", () => {
  const s = new Session(base(), JD, Session.vetAnalysis(M.analysis, JD, base(), learned()), learned());
  s.r.title = "Junior SDET";
  s.r.company = "Topstep";
  it("flags the rule breaks the page flags", () => {
    expect(s.bulletRuleIssues("Used Selenium to test 5 flows.", 1).join(" | ")).toMatch(/number|weak verb|too thin/);
    expect(s.bulletRuleIssues("Built a robust Jenkins pipeline for releases, ensuring quality across many squads and every single product team in the company today.", 1).join(" | ")).toMatch(/pipelines|AI sounding|purpose clause/);
    expect(s.bulletRuleIssues("Built Playwright API testing suites for quoting flows with fixtures, page objects, API helpers, schema checks and seeded test data across browsers.", 1).join(" ")).toMatch(/glues a test type/);
  });
  it("summary rules: 3 sentences, title start, no tool names, no company", () => {
    const bad = "QA Engineer with 7+ years in Playwright. Works at Topstep.";
    const issues = s.summaryIssues(bad).join(" | ");
    expect(issues).toMatch(/needs exactly 3/);
    expect(issues).toMatch(/must start with "Junior SDET with 7\+ years of experience"/);
    expect(issues).toMatch(/names tools/);
    expect(issues).toMatch(/names the company/);
    expect(s.summaryIssues(M.summary.final)).toEqual([]);
  });
});
