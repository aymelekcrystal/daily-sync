/** Vitest setup for scripts/build-vocab.ts: records every plain rule answer the tests make (VOCAB_OUT = file to append to). */
import { appendFileSync } from "node:fs";
import { afterAll } from "vitest";
import { setGateMode } from "../engine/forms/gate.js";

const seen: Record<string, string[]> = {};
setGateMode({ record: (id, words) => void (seen[id] = [...(seen[id] ?? []), ...words]) });
afterAll(() => {
  if (process.env.VOCAB_OUT) appendFileSync(process.env.VOCAB_OUT, JSON.stringify(seen) + "\n");
});
