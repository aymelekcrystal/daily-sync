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
