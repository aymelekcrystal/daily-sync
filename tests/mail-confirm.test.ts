import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { confirmByMail, confirmedBy, pressedIds } from "../engine/steps/mailconfirm.js";

const mail = (from: string, subject: string, text: string) => ({ uid: 1, from, subject, text, date: new Date("2026-12-24T21:19:53Z") });
const waiting = [
  { id: "careerplug:1", company: "Stealth Solutions, Inc.", title: "Web Application QA Tester" },
  { id: "workable:2", company: "Ace IT Careers", title: "Associate QA Tester" },
  { id: "workable:3", company: "Ace IT Careers", title: "QA Lead" },
  { id: "x:4", company: "Go", title: "Tester" },
];

describe("a company's confirmation mail settles a send the page never confirmed (2026-12-24)", () => {
  it("matches one company, needs the title when a company has several, never a short or absent name", () => {
    expect(confirmedBy(mail("notifications@careerplug.com", "Thank You For Your Application", "Crystal, Thank you for your interest in the Web Application QA Tester position with Stealth Solutions, Inc.. We have received"), waiting)).toBe("careerplug:1");
    expect(confirmedBy(mail("Workable <noreply@candidates.workablemail.com>", "Thanks for applying to Ace IT Careers", "Your application for the Associate QA Tester job was submitted successfully."), waiting)).toBe("workable:2");
    expect(confirmedBy(mail("Workable <noreply@candidates.workablemail.com>", "Thanks for applying to Ace IT Careers", "Your application was submitted successfully."), waiting)).toBeNull();
    expect(confirmedBy(mail("a@b.com", "Thanks for applying", "We go through every application."), waiting)).toBeNull();
  });

  it("only postings on which Submit was pressed are recorded, each once", () => {
    const state = mkdtempSync(join(tmpdir(), "ds-mc-"));
    mkdirSync(join(state, "autolog"));
    writeFileSync(join(state, "autolog", "a.json"), JSON.stringify({ at: "x", job: "careerplug:1", text: "Submit pressed, no confirmation seen: the tab was left open for you" }));
    writeFileSync(join(state, "autolog", "log.json"), JSON.stringify([{ id: "workable:2", text: "not sent: 2 required box(es) empty" }]));
    expect([...pressedIds(state)]).toEqual(["careerplug:1"]);
    const m1 = mail("notifications@careerplug.com", "Thank You For Your Application", "position with Stealth Solutions, Inc.");
    const m2 = mail("noreply@candidates.workablemail.com", "Thanks for applying to Ace IT Careers", "the Associate QA Tester job");
    expect(confirmByMail(state, [m1, m1, m2], waiting)).toEqual(["careerplug:1"]);
    expect(readdirSync(join(state, "inbox", "answers")).length).toBe(1);
  });
});
