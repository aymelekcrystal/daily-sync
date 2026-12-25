import { defineConfig } from "vitest/config";

// only for scripts/build-vocab.ts: the tests run with the gate recording instead of checking
export default defineConfig({ test: { setupFiles: ["scripts/vocab-record.setup.ts"], exclude: ["tests/gate-examples.test.ts", "node_modules/**"] } });
