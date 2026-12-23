/**
 * Builds apps-script/Code.js: the mail sorting rules (engine/mail/sort.ts) bundled as `DS`, then the Gmail sorter
 * itself (apps-script/sorter.js). She pastes Code.js into a Google Apps Script project once (apps-script/README.md).
 * Run: npx tsx scripts/build-mail-sorter.ts
 */
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const rootDir = join(import.meta.dirname, "..");
const rules = await build({
  stdin: {
    contents: `export { bulkSender, classify, interviewText, maybePersonal, sharedSender } from "./engine/mail/sort.ts";`,
    resolveDir: rootDir,
    loader: "ts",
  },
  bundle: true,
  format: "iife",
  globalName: "DS",
  platform: "neutral",
  target: "es2020", // Apps Script's V8 runtime
  write: false,
  logLevel: "warning",
});
const out = join(rootDir, "apps-script", "Code.js");
writeFileSync(
  out,
  `// Generated from engine/mail/sort.ts and apps-script/sorter.js by scripts/build-mail-sorter.ts. Do not edit.\n` +
    rules.outputFiles[0]!.text +
    "\n" +
    readFileSync(join(rootDir, "apps-script", "sorter.js"), "utf8"),
);
console.log("wrote", out);
