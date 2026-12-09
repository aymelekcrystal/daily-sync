import { describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../engine/core/config.js";
import { JobStore } from "../engine/core/store.js";
import { tidyStep } from "../engine/steps/tidy.js";
import { root } from "./helpers.js";

const job = (id: string) => ({ id, ats: "greenhouse", board: "", title: "QA", company: "Acme", location: "", url: "u", posted: "2026-12-08T00:00:00Z", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false });

describe("tidy", () => {
  it("removes old inbox files and the PDFs of jobs skipped long ago, nothing else", () => {
    const dir = mkdtempSync(join(tmpdir(), "tidy-"));
    const cfg = { ...loadConfig(root), root: dir, profileDir: join(dir, "profile") };
    const state = join(dir, "profile", "state");
    const done = join(state, "inbox", "done");
    mkdirSync(done, { recursive: true });
    writeFileSync(join(done, "2026-11-01T10-00-00-000Z-old.json"), "{}");
    writeFileSync(join(done, "2026-12-08T10-00-00-000Z-new.json"), "{}");
    const store = new JobStore(state);
    const pdf = (id: string) => {
      const p = join("profile", "state", "pdf", id, "R.pdf");
      mkdirSync(join(dir, "profile", "state", "pdf", id), { recursive: true });
      writeFileSync(join(dir, p), "%PDF");
      return p;
    };
    const old = store.create(job("greenhouse:a:1"), "d");
    old.tailor = { pdfPath: pdf("a1"), fastPath: false, checksPassed: true, problems: [] };
    store.move(old, "skipped", "Atla", new Date("2026-11-01T00:00:00Z"));
    const recent = store.create(job("greenhouse:a:2"), "d");
    recent.tailor = { pdfPath: pdf("a2"), fastPath: false, checksPassed: true, problems: [] };
    store.move(recent, "skipped", "Atla", new Date("2026-12-08T00:00:00Z"));
    const waiting = store.create(job("greenhouse:a:3"), "d");
    waiting.tailor = { pdfPath: pdf("a3"), fastPath: false, checksPassed: true, problems: [] };
    store.save(waiting);

    expect(tidyStep(cfg, store, new Date("2026-12-09T12:00:00Z"))).toBe(2);
    expect(existsSync(join(done, "2026-11-01T10-00-00-000Z-old.json"))).toBe(false);
    expect(existsSync(join(done, "2026-12-08T10-00-00-000Z-new.json"))).toBe(true);
    expect(existsSync(join(dir, "profile/state/pdf/a1"))).toBe(false);
    expect(existsSync(join(dir, "profile/state/pdf/a2"))).toBe(true);
    expect(existsSync(join(dir, "profile/state/pdf/a3"))).toBe(true);
  });
});
