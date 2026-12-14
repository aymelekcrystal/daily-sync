import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { JobStore } from "../engine/core/store.js";
import type { FeedJob } from "../engine/core/types.js";
import { herSkip, tasteFrom } from "../engine/pick/taste.js";

const job = (id: string, title: string): FeedJob => ({ id, ats: "greenhouse", board: "a", title, company: "Co " + id, location: "Remote", url: "u" + id, posted: "2026-12-12T00:00:00Z", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false });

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
});
