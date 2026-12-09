import { describe, expect, it } from "vitest";
import { similarKey } from "../engine/forms/answers.js";

describe("answer bank", () => {
  it("finds a learned answer asked in other words", () => {
    const keys = ["are you willing to work on site in raleigh nc", "work authorization"];
    expect(similarKey("are you willing to work onsite in raleigh nc", keys)).toBeUndefined(); // "onsite" vs "on site": too different
    expect(similarKey("willing to work on site in raleigh nc", keys)).toBe("are you willing to work on site in raleigh nc");
    expect(similarKey("visa sponsorship", keys)).toBeUndefined();
  });
});
