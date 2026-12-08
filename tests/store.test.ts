import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { JobStore } from "../engine/core/store.js";

const j = { id: "greenhouse:acme:1", ats: "greenhouse", board: "", title: "QA", company: "Acme", location: "", url: "u", posted: "2026-12-08T00:00:00Z", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false };

describe("job store", () => {
  it("creates, moves along legal paths, refuses illegal ones", () => {
    const s = new JobStore(mkdtempSync(join(tmpdir(), "aa-")));
    const r = s.create(j, "desc");
    expect(() => s.create(j, "desc")).toThrow(/exists/);
    s.move(r, "tailored");
    expect(() => s.move(r, "submitted")).toThrow(/illegal/);
    expect(s.get(j.id)!.state).toBe("tailored");
    expect(s.inState("tailored")).toHaveLength(1);
  });
  it("submitting can never go back to approved (no double submit)", () => {
    const s = new JobStore(mkdtempSync(join(tmpdir(), "aa-")));
    const r = s.create(j, "d");
    for (const st of ["tailored", "prepared", "posted", "approved", "submitting"] as const) s.move(r, st);
    expect(() => s.move(r, "approved")).toThrow();
    expect(() => s.move(r, "submitting")).toThrow();
  });
});
