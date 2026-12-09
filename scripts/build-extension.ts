/**
 * Builds extension/read.js from the engine's own form reader (engine/forms/dom.ts), so the Chrome extension sees
 * a form exactly like the cloud does. Run: npx tsx scripts/build-extension.ts
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { readInPage } from "../engine/forms/dom.js";

const out = join(import.meta.dirname, "..", "extension", "read.js");
writeFileSync(
  out,
  `// Generated from engine/forms/dom.ts by scripts/build-extension.ts. Do not edit.\n` +
    `self.__dsRead = function () { var __name = function (f) { return f; }; return (${readInPage.toString()})(); };\n`,
);
console.log("wrote", out);
