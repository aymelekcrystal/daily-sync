import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { JobStore } from "../engine/core/store.js";
import type { FeedJob } from "../engine/core/types.js";
import type { Llm } from "../engine/llm/llm.js";
import { herSkip, judgeTaste, tasteFrom, tastePrompt } from "../engine/pick/taste.js";

const job = (id: string, title: string): FeedJob => ({ id, ats: "greenhouse", board: "a", title, company: "Co " + id, location: "Remote", url: "u" + id, posted: "2026-12-12T00:00:00Z", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false });

function fakeLlm(answer: string | Error): Llm & { prompts: string[] } {
  const prompts: string[] = [];
  return { name: "fake", usage: { calls: 0, inputTokens: 0, outputTokens: 0 }, prompts, async text(p: string) { prompts.push(p); if (answer instanceof Error) throw answer; return answer; } };
}

function storeWith(skips: number) {
  const store = new JobStore(join(mkdtempSync(join(tmpdir(), "taste-")), "state"));
  for (let i = 0; i < skips; i++) store.move(store.create(job(`s${i}`, `Salesforce QA Engineer ${i}`), "Salesforce CPQ testing"), "skipped", "Atla");
  store.move(store.create(job("closed", "QA Engineer"), ""), "skipped", "the posting is closed");
  store.move(store.create(job("react", "Hardware Test Technician"), ""), "skipped", "skipped by her");
  return store;
}

describe("her taste from Atla", () => {
  it("counts only her own skips (Atla, ❌), not closed postings", () => {
    const store = storeWith(2);
    const t = tasteFrom(store.all());
    expect(t.skipped.map((x) => x.title).sort()).toEqual(["Hardware Test Technician", "Salesforce QA Engineer 0", "Salesforce QA Engineer 1"]);
    expect(store.all().filter(herSkip)).toHaveLength(3);
  });
  it("asks nothing with fewer than 3 skips", async () => {
    const llm = fakeLlm('{"skip":[{"id":"c1","why":"x"}]}');
    const v = await judgeTaste(llm, tasteFrom(storeWith(1).all().filter((r) => r.id !== "react")), [job("c1", "Salesforce QA")], {});
    expect(v.asked).toBe(false);
    expect(v.drop.size).toBe(0);
    expect(llm.prompts).toHaveLength(0);
  });
  it("drops only candidates the model names, ignores unknown ids", async () => {
    const llm = fakeLlm('```json\n{"skip":[{"id":"c1","why":"Salesforce testing like her skips"},{"id":"zzz","why":"?"}]}\n```');
    const v = await judgeTaste(llm, tasteFrom(storeWith(3).all()), [job("c1", "Salesforce QA Analyst"), job("c2", "SDET")], { c1: "Salesforce" });
    expect([...v.drop.keys()]).toEqual(["c1"]);
    expect(llm.prompts[0]).toContain("[c2] SDET");
    expect(llm.prompts[0]).toContain("Salesforce QA Engineer 0");
  });
  it("a failed call drops nothing", async () => {
    const v = await judgeTaste(fakeLlm(new Error("limit")), tasteFrom(storeWith(3).all()), [job("c1", "Salesforce QA")], {});
    expect(v.drop.size).toBe(0);
    expect(v.error).toMatch(/limit/);
    const bad = await judgeTaste(fakeLlm("no idea"), tasteFrom(storeWith(3).all()), [job("c1", "Salesforce QA")], {});
    expect(bad.drop.size).toBe(0);
  });
  it("the prompt tells the model to keep plain QA postings when unsure", () => {
    expect(tastePrompt({ skipped: [], sent: [] }, [])).toMatch(/When in doubt, do not mark it/);
  });
});
