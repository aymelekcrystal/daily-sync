import { describe, expect, it } from "vitest";
import { ATS_DOMAINS, extractVerification } from "../engine/mail/verify.js";

const mail = (from: string, text: string, html = "") => ({ from, subject: "Verify your account", date: new Date(), text, html });

describe("verification mail guard", () => {
  it("takes the Workday verification link from a Workday sender", () => {
    const r = extractVerification(mail("Acme <acme@myworkday.com>", "Click https://acme.wd5.myworkdayjobs.com/en-US/careers/activate/abc123 to verify"), ATS_DOMAINS.workday!);
    expect(r).toEqual({ link: "https://acme.wd5.myworkdayjobs.com/en-US/careers/activate/abc123" });
  });
  it("ignores links to other sites, even in a real-looking mail", () => {
    expect(extractVerification(mail("Workday <noreply@myworkday.com>", "Verify here https://myworkday.com.evil.io/verify?t=1"), ATS_DOMAINS.workday!)).toBeNull();
  });
  it("trusts a bare code only from the ATS's own sender", () => {
    expect(extractVerification(mail("no-reply@oraclecloud.com", "Your verification code is 482913."), ATS_DOMAINS.oracle!)).toEqual({ code: "482913" });
    expect(extractVerification(mail("someone@gmail.com", "Your verification code is 482913."), ATS_DOMAINS.oracle!)).toBeNull();
  });
});
