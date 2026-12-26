import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../engine/core/config.js";
import { JobStore } from "../engine/core/store.js";
import { tailorStep, loadTailorAssets } from "../engine/steps/tailor.js";
import { retailorStep } from "../engine/steps/retailor.js";
import { eligible, names, parsePool, POOL_RULES, poolSkills, poolTailor, settleCoverage, settlePicks, settleSummary } from "../engine/tailor/pool.js";
import { extractText } from "../engine/tailor/pdfcheck.js";
import { ScriptedLlm, base, fx, learned, root } from "./helpers.js";

const pool = () => parsePool(readFileSync(join(root, "profile/bullet_pool.yaml"), "utf8"));
const JD = fx("jd-topstep.txt");
const header = { name: "Crystal Aymelek", location: "Raleigh, NC", phone: "(919) 635-5077", email: "x@example.com" };
const GOOD_SUMMARY =
  "Junior SDET with 7+ years of experience in test automation for web applications and APIs, covering UI, API and end to end testing. Builds maintainable automation frameworks, writes regression tests in code and validates service responses. Integrates testing into CI/CD pipelines and works with developers from requirements through release.";

describe("bullet pool file", () => {
  it("has her 37 bullets plus the 8 Teladoc tool bullets, all approved, each for a real job", () => {
    const p = pool();
    expect(p.bullets).toHaveLength(45);
    expect(p.bullets.filter((b) => b.approved === false)).toHaveLength(0);
    const jobs = new Set(base().jobs.map((j) => j.company));
    for (const b of p.bullets) expect(jobs.has(b.company)).toBe(true);
    expect(p.bullets.filter((b) => b.needs?.length).every((b) => b.company === "Teladoc")).toBe(true);
  });

  it("never lists skills she removed twice or tools she did not confirm", () => {
    const all = pool().skills.join(", ") + JSON.stringify(pool().extraSkills);
    for (const t of ["Selenium Grid", "Maven", "Traceability", "Azure DevOps", "Jest", "Puppeteer", "Rails", "Confluence", "Scrum"]) expect(all).not.toContain(t);
  });
});

describe("picking", () => {
  it("reads tools from the requirements, never from the hiring or benefits text", () => {
    const p = pool();
    expect(eligible(p, base(), JD)[0]!.some((x) => x.id === "N4")).toBe(false);
    const jd = "About the role\nYou test our app.\nRequirements\n- Python\n- Playwright\nBenefits\n- Docker desk lamps";
    const ids = eligible(p, base(), jd)[0]!.map((x) => x.id);
    expect(ids).toContain("N1");
    expect(ids).not.toContain("N7");
  });

  it("matches whole words only", () => {
    expect(names("We use JavaScript", "Java")).toBe(false);
    expect(names("Java, Python or Go", "Java")).toBe(true);
    expect(names("federal laws apply", "AWS")).toBe(false);
  });

  it("uses a tool bullet only when the posting names the tool, and then first under Teladoc", () => {
    const p = pool();
    const b = base();
    const without = eligible(p, b, "Playwright and TypeScript tests");
    expect(without[0]!.some((x) => x.id === "N1")).toBe(false);
    const jd = "Requirements: Python, Playwright, REST APIs";
    const el = eligible(p, b, jd);
    const picks = settlePicks(p, b, el, jd, { jobs: { Teladoc: ["T1", "T3", "T4", "T5", "T6"] } });
    expect(picks[0]![0]!.id).toBe("N1");
    expect(picks[0]!.length).toBeLessThanOrEqual(6);
  });

  it("drops unknown or other-job ids, repeats, and fills up to the counts", () => {
    const p = pool();
    const b = base();
    const el = eligible(p, b, JD);
    const picks = settlePicks(p, b, el, JD, { jobs: { Teladoc: ["T1", "T1", "A1", "Z9"], Allstate: ["A4", "a1"], Pendo: [], Affirm: ["F1", "F2", "F3", "F4"] } });
    // the posting asks for GitHub Actions, which only her Skills show: that bullet leads, then the model's order
    expect(picks[0]!.map((x) => x.id).slice(0, 2)).toEqual(["N6", "T1"]);
    expect(picks[0]!.length).toBe(6);
    expect(picks[1]!.slice(0, 2).map((x) => x.id)).toEqual(["A4", "A1"]);
    expect(picks[1]!.length).toBe(4);
    expect(picks[2]!.length).toBe(4);
    expect(picks[3]!.map((x) => x.id)).toEqual(["F1", "F2", "F3"]);
    for (const [ji, list] of picks.entries()) for (const x of list) expect(x.company).toBe(b.jobs[ji]!.company);
  });

  it("puts the posting's terms first in each skills line and adds confirmed extras only when named", () => {
    const lines = poolSkills(pool(), "You know Docker, Python and Playwright");
    expect(lines[0]!.startsWith("Python,")).toBe(true);
    expect(lines[1]!.startsWith("Playwright,")).toBe(true);
    expect(lines[2]).toContain("Docker");
    expect(poolSkills(pool(), "Playwright")[2]).not.toContain("Docker");
  });
});

describe("summary", () => {
  it("keeps a summary that follows the rules and puts the posting title first", () => {
    const [v, why] = settleSummary(pool(), "Junior SDET", GOOD_SUMMARY.replace("Junior SDET", "QA Engineer"));
    expect(why).toBe("");
    expect(v.startsWith("Junior SDET with 7+ years")).toBe(true);
  });

  it("falls back to her fixed summary when a tool is named or it reads like a letter", () => {
    expect(settleSummary(pool(), "QA Engineer", GOOD_SUMMARY.replace("validates service responses", "validates APIs with Postman"))[1]).toContain("Postman");
    expect(settleSummary(pool(), "QA Engineer", GOOD_SUMMARY + " I am excited to join your team.")[1]).not.toBe("");
    const [v] = settleSummary(pool(), "QA Engineer", undefined);
    expect(v.startsWith("QA Engineer with 7+ years")).toBe(true);
  });
});

describe("coverage", () => {
  it("counts only bullets that are on the page, plus skills and summary", () => {
    const c = settleCoverage(
      {
        requirements: [
          { item: "Playwright", by: ["T1"] },
          { item: "API testing", by: ["skills"] },
          { item: "Go", by: [] },
          { item: "mobile", by: ["P11"] },
        ],
      },
      new Set(["T1"]),
    );
    expect(c).toEqual({ pct: 50, missing: ["Go", "mobile"] });
  });
});

describe("pool resume", () => {
  const llm = () =>
    new ScriptedLlm([
      [
        /^You prepare one resume/,
        () => ({
          requirements: [
            { item: "Playwright", by: ["T1"] },
            { item: "CI/CD", by: ["T4"] },
          ],
          jobs: { Teladoc: ["T1", "T3", "T4", "T5", "T12"], Allstate: ["A5", "A4", "A3", "A1"], Pendo: ["P7", "P8", "P1", "P2"], Affirm: ["F5", "F3", "F6"] },
          summary: GOOD_SUMMARY,
        }),
      ],
    ]);

  it("is one call, keeps her real job titles and every bullet word for word, on one page", async () => {
    const l = llm();
    const r = await poolTailor(l, { jd: JD, title: "Junior SDET, Trading Platform", company: "Topstep", base: base(), pool: pool(), learn: learned(), header });
    expect(l.usage.calls).toBe(1);
    expect(r.problems).toEqual([]);
    expect(r.resume.jobs.map((j) => j.title)).toEqual(base().jobs.map((j) => j.title));
    const texts = new Set(pool().bullets.map((b) => b.text));
    for (const j of r.resume.jobs) for (const t of j.bullets) expect(texts.has(t)).toBe(true);
    expect(r.coverage).toEqual({ pct: 100, missing: [] });
    const text = (await extractText(r.pdf)).text;
    // her own fixed title under her name and in the summary, never the posting's (her rule, 2026-12-26)
    expect(text).not.toContain("Junior SDET");
    expect(text).not.toContain("Trading Platform");
    expect(r.resume.summary.startsWith("QA Automation Engineer with 7+ years")).toBe(true);
    expect(text).toContain("Teladoc | QA Automation Engineer");
    expect(text).not.toMatch(/EDUCATION|linkedin/i);
  });

  it("works without a model: code order and her fixed summary", async () => {
    const l = llm();
    const r = await poolTailor(l, { jd: JD, title: "Junior SDET", company: "Topstep", base: base(), pool: pool(), learn: learned(), header, noModel: true });
    expect(l.usage.calls).toBe(0);
    expect(r.summaryFallback).toBe("no summary");
    expect(r.resume.jobs[0]!.bullets.length).toBeGreaterThanOrEqual(5);
  });
});

describe("pool in the steps", () => {
  const job = (n: number) => ({ id: `greenhouse:topstep:${n}`, ats: "greenhouse", board: "topstep", title: "Junior SDET", company: "Topstep", location: "Remote", url: `https://x/${n}`, posted: "2026-12-08T00:00:00Z", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false });
  function setup() {
    const tmp = mkdtempSync(join(tmpdir(), "aa-"));
    const real = loadConfig(root);
    const cfg = { ...real, root: tmp, profileDir: join(tmp, "profile"), profile: { ...real.profile, limits: { ...real.profile.limits, tailorPerRun: 5 }, tailor: { ...real.profile.tailor, mode: "pool" as const, parallel: 1 } } };
    return { cfg, store: new JobStore(join(cfg.profileDir, "state")) };
  }
  const assets = () => loadTailorAssets(join(root, "profile"));
  const reply = new ScriptedLlm([[/^You prepare one resume/, () => ({ jobs: {}, summary: GOOD_SUMMARY, requirements: [{ item: "Playwright", by: ["T1"] }] })]]);

  it("tailors new jobs with one call each and marks them pool", async () => {
    const { cfg, store } = setup();
    store.create(job(1), JD);
    const r = await tailorStep(cfg, store, reply, assets());
    expect(r.done).toBe(1);
    const rec = store.inState("tailored")[0]!;
    expect(rec.tailor?.mode).toBe("pool");
    expect(rec.tailor?.coverage?.pct).toBe(100);
  });

  it("rebuilds waiting reviews from the old flow, over the same PDF path, and leaves pool ones alone", async () => {
    const { cfg, store } = setup();
    const a = store.create(job(1), JD);
    a.tailor = { pdfPath: "profile/state/pdf/a/Crystal_Aymelek_Resume.pdf", fastPath: false, checksPassed: true, problems: [] };
    a.state = "posted";
    store.save(a);
    const b = store.create(job(2), JD);
    b.tailor = { pdfPath: "profile/state/pdf/b/Crystal_Aymelek_Resume.pdf", fastPath: false, checksPassed: true, problems: [], mode: "pool", rules: POOL_RULES };
    b.state = "posted";
    store.save(b);
    const r = await retailorStep(cfg, store, reply, undefined, { assets: assets(), noModel: true });
    expect(r).toMatchObject({ done: 1, failed: 0, left: 0 });
    const got = store.inState("posted").find((x) => x.id === a.id)!;
    expect(got.tailor?.mode).toBe("pool");
    expect(got.tailor?.pdfPath).toBe("profile/state/pdf/a/Crystal_Aymelek_Resume.pdf");
    expect(readFileSync(join(cfg.root, got.tailor!.pdfPath)).length).toBeGreaterThan(1000);
    expect(got.tailor?.noModel).toBe(true);
    // once a model can be reached, the code-only rebuild is done again with the model's pick and summary
    const m = await retailorStep(cfg, store, reply, undefined, { assets: assets() });
    expect(m).toMatchObject({ done: 1, left: 0 });
    expect(store.inState("posted").find((x) => x.id === a.id)!.tailor?.noModel).toBeUndefined();
  });
});
