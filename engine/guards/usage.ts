/**
 * Claude usage per run, kept in state/usage.json (she cannot watch her plan's meter: other projects share it).
 * One row per run that called Claude: calls, tokens, the API-equivalent cost the CLI reports (a steady measure of
 * how much of the plan a run used) and how often the plan refused a call. Read it to size tailorPerRun / parallel.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LlmUsage } from "../llm/llm.js";

export interface UsageRow {
  at: string;
  step: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  limited: number;
  [extra: string]: unknown;
}

export function recordUsage(stateDir: string, step: string, usages: LlmUsage[], extra: Record<string, unknown> = {}): UsageRow | null {
  const sum = (f: (u: LlmUsage) => number | undefined) => usages.reduce((a, u) => a + (f(u) ?? 0), 0);
  const row: UsageRow = {
    at: new Date().toISOString(),
    step,
    calls: sum((u) => u.calls),
    inputTokens: sum((u) => u.inputTokens),
    outputTokens: sum((u) => u.outputTokens),
    costUsd: Math.round(sum((u) => u.costUsd) * 100) / 100,
    limited: sum((u) => u.limited),
    ...extra,
  };
  if (!row.calls && !row.limited) return null;
  const file = join(stateDir, "usage.json");
  let rows: UsageRow[] = [];
  try {
    if (existsSync(file)) rows = JSON.parse(readFileSync(file, "utf8")) as UsageRow[];
  } catch {
    rows = [];
  }
  rows.push(row);
  writeFileSync(file, JSON.stringify(rows.slice(-400), null, 1) + "\n");
  return row;
}
