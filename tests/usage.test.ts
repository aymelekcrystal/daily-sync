import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { recordUsage } from "../engine/guards/usage.js";

describe("usage log", () => {
  it("adds one row per run that used Claude and skips runs that did not", () => {
    const dir = mkdtempSync(join(tmpdir(), "aa-"));
    expect(recordUsage(dir, "quick", [{ calls: 0, inputTokens: 0, outputTokens: 0 }])).toBeNull();
    recordUsage(dir, "run", [{ calls: 3, inputTokens: 100, outputTokens: 50, costUsd: 0.123 }, { calls: 1, inputTokens: 10, outputTokens: 5, limited: 1 }], { minutes: 12 });
    const rows = JSON.parse(readFileSync(join(dir, "usage.json"), "utf8"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ step: "run", calls: 4, inputTokens: 110, outputTokens: 55, costUsd: 0.12, limited: 1, minutes: 12 });
  });
});
