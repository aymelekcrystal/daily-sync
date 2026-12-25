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
    writeFileSync(join(state, "autolog", "a.json"), JSON.stringify({ at: "2026-12-24T21:19:00Z", job: "careerplug:1", text: "Submit pressed, no confirmation seen: the tab was left open for you" }));
    writeFileSync(join(state, "autolog", "log.json"), JSON.stringify([{ id: "workable:2", text: "not sent: 2 required box(es) empty" }]));
    expect([...pressedIds(state)]).toEqual(["careerplug:1"]);
    const m1 = mail("notifications@careerplug.com", "Thank You For Your Application", "position with Stealth Solutions, Inc.");
    const m2 = mail("noreply@candidates.workablemail.com", "Thanks for applying to Ace IT Careers", "the Associate QA Tester job");
    expect(confirmByMail(state, [m1, m1, m2], waiting)).toEqual(["careerplug:1"]);
    expect(readdirSync(join(state, "inbox", "answers")).length).toBe(1);
  });

  it("review 2026-12-25 (3rd): 'finish your application' and 'account created' mails confirm nothing", () => {
    const state = mkdtempSync(join(tmpdir(), "ds-mc-"));
    mkdirSync(join(state, "autolog"));
    writeFileSync(join(state, "autolog", "a.json"), JSON.stringify({ at: "2026-12-24T21:19:00Z", job: "careerplug:1", text: "Submit pressed, no confirmation seen: the tab was left open for you" }));
    const unfinished = mail("notifications@careerplug.com", "Finish your application at Stealth Solutions, Inc.", "Thank you for your interest in Stealth Solutions, Inc. Your application is not complete yet.");
    const account = mail("notifications@careerplug.com", "Welcome to Stealth Solutions, Inc. careers", "Thank you for your interest. Your candidate account was created.");
    expect(confirmByMail(state, [unfinished, account], waiting)).toEqual([]);
  });

  it("a mail from before the press, or about her other application at that company, confirms nothing", () => {
    const state = mkdtempSync(join(tmpdir(), "ds-mc-"));
    mkdirSync(join(state, "autolog"));
    writeFileSync(join(state, "autolog", "a.json"), JSON.stringify({ at: "2026-12-24T22:00:00Z", job: "workable:3", text: "not sent: Submit was already pressed once for this job" }));
    expect([...pressedIds(state)]).toEqual(["workable:3"]);
    const about2 = mail("noreply@candidates.workablemail.com", "Thanks for applying to Ace IT Careers", "Your application for the Associate QA Tester job was submitted successfully.");
    // 21:19 mail, press at 22:00: too early; and it names the other posting's title
    expect(confirmByMail(state, [about2], waiting)).toEqual([]);
    const late = { ...about2, date: new Date("2026-12-24T22:03:00Z") };
    expect(confirmByMail(state, [late], waiting)).toEqual([]);
    const right = { ...mail("noreply@candidates.workablemail.com", "Thanks for applying to Ace IT Careers", "Your application for the QA Lead job was submitted successfully."), date: new Date("2026-12-24T22:03:00Z") };
    expect(confirmByMail(state, [right], waiting)).toEqual(["workable:3"]);
    expect(confirmedBy(mail("x@y.com", "Thanks", "the QA Tester job at Ace IT Careers"), [{ id: "a", company: "Ace IT Careers", title: "QA Tester" }], [{ id: "a", company: "Ace IT Careers", title: "QA Tester" }, { id: "b", company: "Ace IT Careers", title: "Associate QA Tester" }])).toBe("a");
  });
});
