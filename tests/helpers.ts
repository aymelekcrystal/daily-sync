import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { Llm, LlmUsage, Tier } from "../engine/llm/llm.js";
import { parseBank, parseResume } from "../engine/tailor/resume.js";
import type { Learned } from "../engine/tailor/session.js";

export const root = join(import.meta.dirname, "..");
export const fx = (f: string) => readFileSync(join(import.meta.dirname, "fixtures", f), "utf8");
export const base = () => parseResume(readFileSync(join(root, "profile/base_resume.txt"), "utf8"));
export const bank = () => parseBank(readFileSync(join(root, "profile/bullet_bank.tsv"), "utf8"));
export const learned = (): Learned => parse(readFileSync(join(root, "profile/learned.yaml"), "utf8")) as Learned;

/** A model that answers by matching the prompt: [test, reply] pairs, first match wins. */
export class ScriptedLlm implements Llm {
  readonly name = "scripted";
  usage: LlmUsage = { calls: 0, inputTokens: 0, outputTokens: 0 };
  prompts: { tier: Tier; prompt: string }[] = [];
  constructor(private script: [RegExp, (p: string) => unknown][]) {}
  async text(prompt: string, tier: Tier): Promise<string> {
    this.usage.calls++;
    this.prompts.push({ tier, prompt });
    for (const [re, reply] of this.script) {
      if (re.test(prompt)) {
        const r = reply(prompt);
        return typeof r === "string" ? r : JSON.stringify(r);
      }
    }
    throw new Error("no scripted answer for prompt: " + prompt.slice(0, 80));
  }
}

/** A PDF as the engine makes it: text drawn on the page, with the names the tests use in it. */
export const TEST_PDF = `%PDF-1.3\n1 0 obj\n<<>>\nstream\n${"(Crystal Aymelek Ada Test QA Automation Engineer with tests) Tj\n".repeat(30)}endstream\nendobj\n%%EOF`;
