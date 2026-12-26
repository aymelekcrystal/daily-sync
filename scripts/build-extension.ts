/**
 * Builds extension/read.js from the engine's own form reader (engine/forms/dom.ts), so the Chrome extension sees
 * a form exactly like the cloud does. Run: npx tsx scripts/build-extension.ts
 */
import { build } from "esbuild";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { readInPage } from "../engine/forms/dom.js";

const rootDir = join(import.meta.dirname, "..");
const out = join(rootDir, "extension", "read.js");
// the engine's answer rules too (work authorization, sponsorship, age, EEO, start date, salary...) and which
// questions get a written draft, so a box the cloud never saw is handled exactly like the cloud would
const rules = await build({
  stdin: {
    contents: `import { answerFor, questionKey, similarKey } from "./engine/forms/answers.ts"; import { isDraftable } from "./engine/forms/draftable.ts"; import { neverLearn, privateTopic } from "./engine/forms/guards.ts"; self.__dsAnswer = answerFor; self.__dsDraftable = isDraftable; self.__dsNeverLearn = neverLearn; self.__dsPrivate = privateTopic; self.__dsKey = questionKey; self.__dsSimilar = similarKey;`,
    resolveDir: rootDir,
    loader: "ts",
  },
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "chrome120",
  write: false,
  logLevel: "warning",
});
writeFileSync(
  out,
  `// Generated from engine/forms/dom.ts and engine/forms/answers.ts by scripts/build-extension.ts. Do not edit.\n` +
    `self.__dsRead = function () { var __name = function (f) { return f; }; return (${readInPage.toString()})(); };\n` +
    rules.outputFiles[0]!.text,
);
console.log("wrote", out);
