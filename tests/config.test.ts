import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../engine/core/config.js";

const root = join(import.meta.dirname, "..");

describe("config", () => {
  it("her profile is valid", () => {
    const c = loadConfig(root);
    expect(c.profile.person.lastName).toBe("Aymelek");
    expect(c.answers.salary.single).toBe(105000);
  });
  it("a missing value fails loudly with its path", () => {
    const d = mkdtempSync(join(tmpdir(), "aa-"));
    copyFileSync(join(root, "profile/answers.yaml"), join(d, "answers.yaml"));
    writeFileSync(join(d, "profile.yaml"), "person: {firstName: X}\n");
    expect(() => loadConfig(root, d)).toThrow(/person\.lastName/);
  });
});
