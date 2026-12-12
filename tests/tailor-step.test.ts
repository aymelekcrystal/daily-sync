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
  it("a job waiting for a writing slot is analysed once, and the full run reuses that analysis", async () => {
    const { cfg, store } = setup(0);
    const fixed = { ai: "{title} with 7+ years of experience in AI testing.", noAi: "{title} with 7+ years of experience." };
    const m1 = good();
    await tailorStep(cfg, store, m1, { ...assets(), fixed });
    expect(m1.usage.calls).toBe(2); // one analysis per job, no writing call
    expect(store.inState("picked").every((r) => r.needsFull && r.analysis)).toBe(true);
    const m2 = good();
    await tailorStep(cfg, store, m2, { ...assets(), fixed });
    expect(m2.usage.calls).toBe(0); // nothing is asked again while the jobs wait
    const big = { ...cfg, profile: { ...cfg.profile, limits: { ...cfg.profile.limits, tailorPerRun: 5 } } };
    const m3 = good();
    const r = await tailorStep(big, store, m3, { ...assets(), fixed });
    expect(r.done).toBe(2);
    expect(m3.prompts.some((x) => /^Analyze this job posting/.test(x.prompt))).toBe(false);
    expect(store.inState("tailored").every((t) => !t.analysis && !t.needsFull)).toBe(true);
  });
  it("a rate limit leaves every job picked for the next run", async () => {
    const { cfg, store } = setup(5);
    const m = new ScriptedLlm([[/./, () => { throw new RateLimited(); }]]);
    const r = await tailorStep(cfg, store, m, assets());
    expect(r.stoppedByLimit).toBe(true);
    expect(store.inState("picked")).toHaveLength(2);
  });
  it("one at a time: stops at the first limit, no second job tried", async () => {
    const { cfg, store } = setup(5);
    const one = { ...cfg, profile: { ...cfg.profile, tailor: { ...cfg.profile.tailor, parallel: 1 } } };
    let n = 0;
    const m = new ScriptedLlm([[/./, () => { n++; throw new RateLimited(); }]]);
    await tailorStep(one, store, m, assets());
    expect(n).toBe(1);
  });
  it("writes several resumes at once and keeps each job's own call count", async () => {
    const { cfg, store } = setup(5);
    let inFlight = 0, most = 0;
    const slow = good();
    const text = slow.text.bind(slow);
    slow.text = async (p, t) => {
      inFlight++; most = Math.max(most, inFlight);
      await new Promise((ok) => setTimeout(ok, 5));
      try { return await text(p, t); } finally { inFlight--; }
    };
    const r = await tailorStep(cfg, store, slow, assets());
    expect(r.done).toBe(2);
    expect(most).toBeGreaterThan(1);
    const notes = store.inState("tailored").map((t) => t.history.at(-1)!.note);
    expect(notes.every((n) => Number(/(\d+) model calls/.exec(n ?? "")?.[1]) < slow.usage.calls)).toBe(true);
  });

  it("a posting found closed is skipped before any model call", async () => {
    const { cfg, store } = setup(5);
    const llm = good();
    const r = await tailorStep(cfg, store, llm, assets(), { isClosed: async (url) => url.endsWith("/1") });
    expect(r.closed).toBe(1);
    expect(store.get("greenhouse:topstep:1")?.state).toBe("skipped");
    expect(store.get("greenhouse:topstep:1")?.form?.closed).toBe(true);
    expect(store.get("greenhouse:topstep:2")?.state).toBe("tailored");
  });

  it("a burst limit while writing many at once: waits, goes on two at a time, and finishes", async () => {
    const { cfg, store } = setup(5);
    const many = { ...cfg, profile: { ...cfg.profile, tailor: { ...cfg.profile.tailor, parallel: 10 } } };
    const m = good();
    const text = m.text.bind(m);
    let first = true;
    m.text = async (p, t) => {
      if (first) { first = false; throw new RateLimited(); }
      return text(p, t);
    };
    const r = await tailorStep(many, store, m, assets(), { limitWaitMs: 1 });
    expect(r.stoppedByLimit).toBe(false);
    expect(r.done).toBe(2);
  });
});
