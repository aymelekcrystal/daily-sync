import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { markSlot, slotStart, slotTaken } from "../engine/guards/slot.js";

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
  it("a schedule GitHub starts hours late does not redo a slot its backup run already did", () => {
    const dir = mkdtempSync(join(tmpdir(), "slot-"));
    markSlot(dir, new Date("2026-12-15T02:20:45Z")); // backup run for the 02:17 slot
    expect(slotTaken(dir, "schedule", Date.parse("2026-12-15T11:25:30Z"))).toBe(true); // 02:17 schedule, 9 h late
    expect(slotTaken(dir, "schedule", Date.parse("2026-12-15T14:18:00Z"))).toBe(false); // the next slot
    expect(slotStart(Date.parse("2026-12-15T01:00:00Z"))).toBe(Date.parse("2026-12-14T14:17:00Z"));
  });
});
