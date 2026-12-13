import { describe, expect, it } from "vitest";
import { copyFileSync, mkdtempSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../engine/core/config.js";
import { JobStore } from "../engine/core/store.js";
import type { FeedJob } from "../engine/core/types.js";
import { Ledger } from "../engine/pick/ledger.js";
import { pick } from "../engine/pick/pick.js";
import { experienceScore, requiredYears, titleLevel } from "../engine/pick/years.js";
import { companyCountsFor } from "../engine/steps/pick.js";
import { onePerCompanyStep } from "../engine/steps/review.js";
import type { Slack } from "../engine/slack/client.js";
import { root } from "./helpers.js";

const NOW = new Date("2026-12-13T12:00:00Z");
const job = (id: string, title: string, company = "Acme", o: Partial<FeedJob> = {}): FeedJob => ({ id, ats: "greenhouse", board: "a", title, company, location: "Remote", url: "https://x/" + id, posted: "2026-12-12T00:00:00Z", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false, ...o });

describe("years of experience a posting asks for", () => {
  it("reads common shapes and ignores company age", () => {
    expect(requiredYears("5+ years of experience in software QA")).toBe(5);
    expect(requiredYears("In business for 25 years. Requires 2-4 years experience testing.")).toBe(2);
    expect(requiredYears("Minimum of three (3) years of professional QA experience")).toBe(3);
    expect(requiredYears("7 years experience preferred, 3 years required with Selenium experience")).toBe(3);
    expect(requiredYears("Founded 10 years ago")).toBeUndefined();
    expect(requiredYears("no number")).toBeUndefined();
  });
  it("falls back to the title's level", () => {
    expect(titleLevel("QA & Release Leader")).toBe(3);
    expect(titleLevel("Junior QA Analyst")).toBe(1);
    expect(experienceScore("Senior QA Engineer", "")).toBeGreaterThan(experienceScore("QA Engineer", "2 years of experience"));
  });
});

describe("pick: one opening per company, the one asking for the fewest years", () => {
  const ledger = new Ledger(join(mkdtempSync(join(tmpdir(), "l-")), "ledger.json"));
  const base = { kinds: ["ok"], maxAgeDays: 45, room: 10, known: new Set<string>(), ledger, extraApplied: [], now: NOW, perCompany: 1 };
  const desc: Record<string, string> = { a1: "8+ years of experience", a2: "2 years of experience", a3: "5 years of experience", b1: "" };
  const score = (j: FeedJob) => experienceScore(j.title, desc[j.id] ?? "");
  it("takes the least-experience role of a company even when another is newer", () => {
    const jobs = [job("a1", "Senior QA Engineer", "Acme", { posted: "2026-12-12T10:00:00Z" }), job("a2", "QA Engineer", "Acme Inc.", { posted: "2026-12-01T00:00:00Z" }), job("a3", "QA Lead", "Acme"), job("b1", "SDET", "Beta")];
    const r = pick(jobs, { ...base, score });
    expect(r.picked.map((j) => j.id).sort()).toEqual(["a2", "b1"]);
    expect(r.reasons["fewer years at the same company"]).toBe(1);
  });
  it("never swaps a remote role for one that needs relocating", () => {
    const jobs = [job("a1", "Senior QA Engineer"), job("a2", "QA Engineer", "Acme", { kind: "move" })];
    expect(pick(jobs, { ...base, kinds: ["ok", "move"], score }).picked.map((j) => j.id)).toEqual(["a1"]);
  });
});

describe("company counts: sent or waiting, and her applied lists", () => {
  it("counts waiting and sent jobs and list entries in the window, not skipped ones or old ones", () => {
    const store = new JobStore(join(mkdtempSync(join(tmpdir(), "s-")), "state"));
    store.create(job("w", "QA", "Waiting Co"), "", NOW);
    store.move(store.create(job("s", "QA", "Skipped Co"), "", NOW), "skipped", "Atla");
    const c = companyCountsFor(store, [
      { company: "Listed Co", title: "QA", appliedAt: "2026-11-01T00:00:00Z", source: "manual" },
      { company: "Old Co", title: "QA", appliedAt: "2026-01-01T00:00:00Z", source: "manual" },
      { id: "w", company: "Waiting Co", title: "QA", appliedAt: "2026-12-13T00:00:00Z", source: "autoapply" },
    ], 180, NOW);
    expect(c.get("waiting")).toBe(1);
    expect(c.get("listed")).toBe(1);
    expect(c.has("skipped")).toBe(false);
    expect(c.has("old")).toBe(false);
  });
});

describe("waiting reviews: one per company", () => {
  function setup() {
    const tmp = mkdtempSync(join(tmpdir(), "aa-"));
    mkdirSync(join(tmp, "profile"));
    copyFileSync(join(root, "profile/answers.yaml"), join(tmp, "profile/answers.yaml"));
    const real = loadConfig(root);
    const cfg = { ...real, root: tmp, profileDir: join(tmp, "profile"), profile: { ...real.profile, slack: { applications: "C0APP", interviews: "C0INT", owner: "U0ME" }, limits: { ...real.profile.limits, perCompany: 1, perCompanyDays: 180 } } };
    const store = new JobStore(join(tmp, "profile/state"));
    const add = (id: string, title: string, company: string, d: string) => {
      const r = store.create(job(id, title, company), d, NOW);
      for (const st of ["tailored", "prepared", "posted"] as const) store.move(r, st, undefined, NOW);
      r.slack = { channel: "C0APP", ts: id };
      store.save(r);
      return r;
    };
    return { cfg, store, add };
  }
  const slack = (touched: string[] = []) => {
    const updates: string[] = [];
    const s = {
      message: async (_c: string, ts: string) => ({ ts, reactions: touched.includes(ts) ? [{ name: "eyes", users: ["U0ME"], count: 1 }] : [] }),
      replies: async () => [],
      update: async (_c: string, ts: string) => { updates.push(ts); },
    } as unknown as Slack;
    return { s, updates };
  };
  it("keeps the least-experience review of a company and closes the others", async () => {
    const { cfg, store, add } = setup();
    add("a1", "Senior QA Engineer", "Acme", "7+ years of experience");
    add("a2", "QA Engineer", "Acme", "2+ years of experience");
    add("b1", "SDET", "Beta", "");
    const f = slack();
    expect(await onePerCompanyStep(cfg, store, f.s, NOW)).toBe(1);
    expect(store.get("a1")!.state).toBe("skipped");
    expect(store.get("a2")!.state).toBe("posted");
    expect(store.get("b1")!.state).toBe("posted");
    expect(f.updates).toEqual(["a1"]);
  });
  it("drops a picked job (no resume yet) when the company already has a waiting review", async () => {
    const { cfg, store, add } = setup();
    add("a1", "QA Engineer", "Acme", "3 years of experience");
    store.create(job("a2", "QA Lead", "Acme"), "6 years of experience", NOW);
    expect(await onePerCompanyStep(cfg, store, slack().s, NOW)).toBe(1);
    expect(store.get("a2")!.state).toBe("skipped");
  });
  it("closes waiting reviews of a company she already applied to, but never one she is working on", async () => {
    const { cfg, store, add } = setup();
    const sent = store.create(job("s1", "QA Analyst", "Gamma"), "", NOW);
    for (const st of ["tailored", "prepared", "posted", "approved", "submitting", "submitted"] as const) store.move(sent, st, undefined, NOW);
    add("g1", "QA Engineer", "Gamma LLC", "");
    add("g2", "QA Lead", "Gamma", "");
    const f = slack(["g2"]);
    expect(await onePerCompanyStep(cfg, store, f.s, NOW)).toBe(1);
    expect(store.get("g1")!.state).toBe("skipped");
    expect(store.get("g2")!.state).toBe("posted");
  });
});

describe("nothing useless stays in Slack (2026-12-13)", () => {
  it("a QA-titled role of another field is still another profession", async () => {
    const { otherProfession } = await import("../engine/pick/pick.js");
    const real = loadConfig(root);
    const ex = real.profile.feed.titleExclude.map((p) => new RegExp(p, "i"));
    const al = real.profile.feed.titleExcludeAlways.map((p) => new RegExp(p, "i"));
    for (const t of ["Utilization Management QA RN", "ADAS Vehicle Integration Test Engineer", "Business Professional - Enterprise AI Agent Testing", "U.S. Gov. SME - AI Evaluator | T1", "Systems Administrator Quality Assurance"])
      expect(otherProfession(t, ex, al), t).toBe(true);
    for (const t of ["QA Engineer", "Research Engineer, AI Evals", "SDET, Agentic AI (Desktop Apps)", "Senior QA Automation Engineer - C++", "Performance Test Engineer"])
      expect(otherProfession(t, ex, al), t).toBe(false);
  });
  it("a closed review is deleted with its thread files, not left as 'Closed'", async () => {
    const { closeReview } = await import("../engine/steps/review.js");
    const store = new JobStore(join(mkdtempSync(join(tmpdir(), "c-")), "state"));
    const r = store.create(job("x", "QA"), "", NOW);
    for (const st of ["tailored", "prepared", "posted"] as const) store.move(r, st, undefined, NOW);
    r.slack = { channel: "C0APP", ts: "1.1" };
    store.save(r);
    const calls: string[] = [];
    const s = { removeThread: async (_c: string, ts: string) => { calls.push("rm " + ts); }, update: async () => { calls.push("update"); } } as unknown as Slack;
    await closeReview(store, s, r, NOW);
    expect(calls).toEqual(["rm 1.1"]);
    expect(store.get("x")!.state).toBe("skipped");
    expect(store.get("x")!.slack?.removed).toBe(true);
  });
});
