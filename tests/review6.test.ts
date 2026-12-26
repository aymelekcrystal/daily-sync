import { describe, expect, it } from "vitest";
import { classify } from "../engine/mail/watch.js";
import { corrections } from "../engine/slack/review.js";

const mail = (from: string, subject: string, text: string) => ({ from, subject, text }) as Parameters<typeof classify>[0];

describe("review 6: mail sorting", () => {
  it("an invitation that holds a rejection-like phrase is still an interview", () => {
    expect(classify(mail("jane@acme.com", "Your application", "Thanks for applying. We are reaching out to candidates whose experience lines up with the role. Are you available for a 30 minute phone screen this week?"))).toBe("interview");
    expect(classify(mail("jane@acme.com", "Your application", "We have decided to pursue your candidacy further. Please pick a time for a call here."))).toBe("interview");
  });
  it("a real rejection stays one", () => {
    expect(classify(mail("jane@acme.com", "Your application", "Thank you for applying. We have decided to pursue other candidates whose experience more closely matches the role."))).toBe("rejection");
  });
  it("a system mail that sets up an interview is shown", () => {
    expect(classify(mail("no-reply@ashbyhq.com", "Delta: Schedule your interview", "Please select a time for your interview with Delta. You are receiving this email because you applied to Delta. Unsubscribe"))).toBe("interview");
  });
});

const reply = (text: string) => [...corrections([{ ts: "2", user: "U1", text } as never], "U1", "1")];
describe("review 6: thread replies", () => {
  it("a clock time or a duration is not a correction", () => {
    expect(reply("9:30'da bakarım buna")).toEqual([]);
    expect(reply("12:00 gibi gönder")).toEqual([]);
    expect(reply("1 - 2 hafta")).toEqual([]);
    expect(reply("15. Mart'ta başlayabilirim")).toEqual([]);
  });
  it("a real correction still is", () => {
    expect(reply("3: Yes")).toEqual([[3, "Yes"]]);
  });
});

describe("review 7: mail sorting, Slack replies, summary words", () => {
  it("an invitation with 'unfortunately' in another clause is shown", () => {
    expect(classify(mail("jane@acme.com", "QA Engineer at Acme", "Thanks for your application. Unfortunately our hiring manager is out this week, but we want to talk with you. Can you do a call next Monday at 2pm?"))).toBe("interview");
    expect(classify(mail("jane@acme.com", "Your application", "Unfortunately we will not be moving forward with your application."))).toBe("rejection");
  });
  it("a recruiter's relayed message and a test invitation are shown", () => {
    expect(classify(mail("Jane Doe via LinkedIn <inmail-hit-reply@linkedin.com>", "QA role", "I saw your application. I'd like to schedule a phone interview with you this week."))).toBe("interview");
    expect(classify(mail("noreply@hackerrank.com", "Acme has invited you to take a test", "Acme has invited you to take a test for the QA Engineer role."))).toBe("interview");
  });
  it("a rejection under an interview subject is a rejection", () => {
    expect(classify(mail("jane@acme.com", "Your interview with Acme", "Thank you for your time. We are not able to offer you the position."))).toBe("rejection");
  });
  it("Slack's wire form is turned back into what she typed", () => {
    expect(reply("5: Procter &amp; Gamble")).toEqual([[5, "Procter & Gamble"]]);
    expect(reply("6: <https://example.com/sample.pdf>")).toEqual([[6, "https://example.com/sample.pdf"]]);
    expect(reply("2:5 years")).toEqual([[2, "5 years"]]);
    expect(reply("9:30'da bakarım buna")).toEqual([]);
    expect(reply("2-3 weeks")).toEqual([]);
  });
});

import { readFileSync } from "node:fs";
import { parsePool, settleSummary } from "../engine/tailor/pool.js";
describe("review 7: summary guard", () => {
  const pool = parsePool(readFileSync(new URL("../profile/bullet_pool.yaml", import.meta.url), "utf8"));
  it("refuses a field or a duty her approved text does not have", () => {
    const bad = "QA Automation Engineer with 7+ years of experience building test automation for medical devices, embedded firmware and avionics systems. Skilled in regression testing and API testing across web applications. Works closely with developers to improve release quality in every cycle of delivery.";
    expect(settleSummary(pool, "QA Automation Engineer", bad)[1]).not.toBe("");
  });
  it("still accepts her own fixed summary's words", () => {
    const fixed = pool.summary.replace("{title}", "QA Automation Engineer");
    const r = settleSummary(pool, "QA Automation Engineer", fixed);
    expect(r[1] === "" || !/approved text/.test(r[1])).toBe(true);
  });
});
