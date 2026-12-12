import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { markSlot, slotTaken } from "../engine/guards/slot.js";

describe("slot guard", () => {
  it("a late scheduled run does not take a second batch; a manual run always does", () => {
    const dir = mkdtempSync(join(tmpdir(), "slot-"));
    const t = Date.parse("2026-12-11T08:58:00Z");
    expect(slotTaken(dir, "schedule", t)).toBe(false); // nothing recorded yet
    markSlot(dir, new Date(t));
    expect(slotTaken(dir, "schedule", t + 76 * 60_000)).toBe(true); // the 10:14 late start
    expect(slotTaken(dir, "workflow_dispatch", t + 76 * 60_000)).toBe(false);
    expect(slotTaken(dir, "schedule", t + 11 * 3_600_000 + 19 * 60_000)).toBe(false); // the evening slot
  });
});
