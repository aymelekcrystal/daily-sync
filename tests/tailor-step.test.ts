import { describe, expect, it } from "vitest";
import { existsSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../engine/core/config.js";
import { JobStore } from "../engine/core/store.js";
import { RateLimited } from "../engine/llm/llm.js";
import { tailorStep } from "../engine/steps/tailor.js";
import { ScriptedLlm, base, bank, fx, learned, root } from "./helpers.js";

const M = JSON.parse(fx("topstep-model.json"));
const JD = fx("jd-topstep.txt");
const job = (n: number) => ({ id: `greenhouse:topstep:${n}`, ats: "greenhouse", board: "topstep", title: "Junior SDET", company: "Topstep", location: "Remote", url: `https://x/${n}`, posted: "2026-12-08T00:00:00Z", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false });

function setup(perRun: number) {
  const tmp = mkdtempSync(join(tmpdir(), "aa-"));
  const real = loadConfig(root);
  const cfg = { ...real, root: tmp, profileDir: join(tmp, "profile"), profile: { ...real.profile, limits: { ...real.profile.limits, tailorPerRun: perRun } } };
  const store = new JobStore(join(cfg.profileDir, "state"));
  store.create(job(1), JD);
  store.create(job(2), JD);
  return { cfg, store };
}
const assets = () => ({ base: base(), bank: bank(), learn: learned() });
const good = () =>
  new ScriptedLlm([
    [/^Analyze this job posting/, () => M.analysis],
    [/^You write the 3 sentence summary/, () => M.summary],
    [/^You are tailoring the experience bullets/, () => M.bullets],
    [/^Fix this resume summary/, () => M.summary.final],
    [/^You are polishing a tailored resume/, () => ({ fixes: [] })],
    [/^Rewrite each listed resume bullet/, () => ({ bullets: [] })],
  ]);

describe("tailor step", () => {
  it("respects the per-run cap and writes the PDF next to the job", async () => {
    const { cfg, store } = setup(1);
    const r = await tailorStep(cfg, store, good(), assets());
    expect(r.done).toBe(1);
    expect(store.inState("picked")).toHaveLength(1);
    const t = store.inState("tailored")[0]!;
    expect(t.tailor!.pdfPath).toMatch(/^profile\/state\/pdf\/greenhouse_topstep_1\/Crystal_Aymelek_Resume\.pdf$/);
    expect(existsSync(join(cfg.root, t.tailor!.pdfPath))).toBe(true);
  });
  it("a rate limit leaves every job picked for the next run", async () => {
    const { cfg, store } = setup(5);
    const m = new ScriptedLlm([[/./, () => { throw new RateLimited(); }]]);
    const r = await tailorStep(cfg, store, m, assets());
    expect(r.stoppedByLimit).toBe(true);
    expect(m.usage.calls).toBe(1); // stops at the first limit, no second job tried
    expect(store.inState("picked")).toHaveLength(2);
  });
});
