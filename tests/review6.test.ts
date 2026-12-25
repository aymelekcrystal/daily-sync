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
