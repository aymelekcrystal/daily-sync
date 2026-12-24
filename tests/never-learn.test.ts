import { describe, expect, it } from "vitest";
import { neverLearn } from "../engine/forms/guards.js";

describe("answers that are never saved for later forms", () => {
  it("a picture code is new on every page (Zoho CAPTCHA, 2026-12-24)", () => {
    for (const l of ["CAPTCHA", "Enter the captcha", "Verification code", "Type the characters shown"]) expect(neverLearn(l)).toBe(true);
  });
  it("ordinary questions are still saved", () => {
    for (const l of ["Degree", "City", "Current Job Title"]) expect(neverLearn(l)).toBe(false);
  });
});
