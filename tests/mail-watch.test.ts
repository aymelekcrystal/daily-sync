import { describe, expect, it } from "vitest";
import { classify } from "../engine/mail/watch.js";

describe("mail sorting", () => {
  it("finds interview invites", () => {
    expect(classify({ subject: "Interview with Acme", text: "We'd like to schedule a call." })).toBe("interview");
    expect(classify({ subject: "Next steps for QA Engineer", text: "Please pick a time: https://calendly.com/acme/30min" })).toBe("interview");
  });
  it("rejections win even when they say next steps", () => {
    expect(classify({ subject: "Your application", text: "Unfortunately we have decided to move forward with other candidates. Next steps: none." })).toBe("rejection");
  });
  it("application received is not an interview", () => {
    expect(classify({ subject: "Thank you for applying", text: "We have received your application. Next steps: our team will review it." })).toBe("received");
  });
  it("verification mails are their own kind", () => {
    expect(classify({ subject: "Verify your email", text: "Your verification code is 123456" })).toBe("verification");
  });
});

describe("Gmail link in #interviews", () => {
  it("links the conversation in the application account", async () => {
    const { gmailLink, interviewText } = await import("../engine/mail/watch.js");
    expect(gmailLink("a.b@gmail.com", "1784928374659012345")).toBe(`https://mail.google.com/mail/u/?authuser=a.b%40gmail.com#all/${BigInt("1784928374659012345").toString(16)}`);
    expect(gmailLink("a@gmail.com", undefined, "<x1@mail.acme.com>")).toBe("https://mail.google.com/mail/u/?authuser=a%40gmail.com#search/rfc822msgid%3Ax1%40mail.acme.com");
    const t = interviewText({ uid: 1, from: "Acme <r@acme.com>", subject: "Interview", date: new Date(), text: "hi", link: "https://mail.google.com/mail/u/?authuser=a#all/1" });
    expect(t).toContain("<https://mail.google.com/mail/u/?authuser=a#all/1|:envelope_with_arrow: Open in Gmail to reply>");
  });
});
