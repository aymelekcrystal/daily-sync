import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { MinutesGuard } from "../engine/guards/minutes.js";

describe("minutes guard", () => {
  it("counts whole minutes per month, resets next month, warns once", () => {
    const d = mkdtempSync(join(tmpdir(), "aa-"));
    const g = new MinutesGuard(d, new Date("2026-12-08T10:00:00Z"));
    g.add(61_000);
    g.add(1);
    expect(new MinutesGuard(d, new Date("2026-12-20T10:00:00Z")).used).toBe(3);
    expect(new MinutesGuard(d, new Date("2027-01-01T10:00:00Z")).used).toBe(0);
    const h = new MinutesGuard(d, new Date("2026-12-21T10:00:00Z"));
    expect(h.shouldWarn(3)).toBe(true);
    expect(h.shouldWarn(3)).toBe(false);
  });
});
