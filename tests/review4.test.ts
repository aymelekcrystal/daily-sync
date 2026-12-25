import { describe, expect, it } from "vitest";
import { mergeState } from "../engine/core/merge.js";
import { SENSITIVE } from "../engine/steps/private-topics.js";

describe("fourth review: state merge and private topics", () => {
  it("merges two equally long versions of a job file field by field", () => {
    const base = { id: "x:1", state: "posted", history: [{ state: "picked" }, { state: "posted" }], slack: { channel: "C", ts: "100.000001" } };
    const up = { ...base, fit: { ok: true, why: "fits", at: "2026-12-25T10:00:00Z" }, form: { items: [{ n: 1, label: "Notice period?", answer: "Two weeks", byHer: true }, { n: 2, label: "City", answer: "Raleigh" }] } };
    const ours = { ...base, checkedAt: "2026-12-25T11:00:00Z", form: { items: [{ n: 1, label: "Notice period?" }, { n: 2, label: "City", answer: "Raleigh" }] } };
    const out = JSON.parse(mergeState("profile/state/jobs/x-1.json", JSON.stringify(up), JSON.stringify(ours)));
    expect(out.form.items[0].answer).toBe("Two weeks");
    expect(out.fit.ok).toBe(true);
    expect(out.checkedAt).toBe("2026-12-25T11:00:00Z");
  });
  it("still lets the longer history win", () => {
    const a = { id: "x:1", state: "manual", history: [1, 2, 3] };
    const b = { id: "x:1", state: "posted", history: [1, 2] };
    expect(JSON.parse(mergeState("profile/state/jobs/x-1.json", JSON.stringify(a), JSON.stringify(b))).state).toBe("manual");
  });
  it("knows private topics by wording", () => {
    for (const l of ["How would you describe your sexual orientation?", "Do you identify as transgender?", "Have you ever been terminated from a job?", "Enter the 6-digit code we emailed you", "National ID number", "Passcode", "Bank account number for payroll", "Do you have a medical condition we should know of?"]) expect(SENSITIVE.test(l), l).toBe(true);
    for (const l of ["How many years of Playwright experience do you have?", "What is your notice period?", "Preferred start date"]) expect(SENSITIVE.test(l), l).toBe(false);
  });
});
