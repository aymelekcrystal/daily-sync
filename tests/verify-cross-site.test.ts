// prepare runs 6 forms at once. Two Oracle career sites ask for a one-time code at the same time: each wait takes the
// newest mail with a code from an Oracle address, whichever site it is for.
import { expect, test, vi } from "vitest";
const box: { uid: number; raw: string; at: Date }[] = [];
vi.mock("imapflow", () => ({
  ImapFlow: class {
    async connect() {}
    async getMailboxLock() { return { release() {} }; }
    async search() { return box.map((m) => m.uid); }
    async fetchOne(uid: string) { const m = box.find((x) => x.uid === Number(uid))!; return { source: Buffer.from(m.raw), internalDate: m.at }; }
    async logout() {}
  },
}));
const mail = (from: string, subject: string, body: string) => `From: ${from}\r\nTo: her@example.com\r\nSubject: ${subject}\r\nContent-Type: text/plain\r\n\r\n${body}\r\n`;
test("two sites waiting at once each get their own code", async () => {
  const { waitForVerification, extractVerification, ATS_DOMAINS } = await import("../engine/mail/verify.js");
  const since = new Date("2026-12-20T10:00:00Z");
  box.push({ uid: 1, at: new Date("2026-12-20T10:00:20Z"), raw: mail("Fortive Careers <noreply@ejta.fa.us6.oraclecloud.com>", "Your one-time code", "Your verification code is 111111.") });
  box.push({ uid: 2, at: new Date("2026-12-20T10:00:30Z"), raw: mail("Caesars Careers <noreply@edmn.fa.us2.oraclecloud.com>", "Your one-time code", "Your verification code is 222222.") });
  const [a, b] = await Promise.all([
    waitForVerification({ user: "u", pass: "p" }, "oracle", since, 1000, ["ejta.fa.us6.oraclecloud.com"]),
    waitForVerification({ user: "u", pass: "p" }, "oracle", since, 1000, ["edmn.fa.us2.oraclecloud.com"]),
  ]);
  console.log("site ejta (its code is 111111) types:", a?.code, "| site edmn (its code is 222222) types:", b?.code);
  expect([a?.code, b?.code]).toEqual(["111111", "222222"]);
  // the same for Workday: a link of another tenant is taken
  const other = extractVerification({ from: "x@myworkday.com", subject: "", date: since, text: "Verify: https://othercompany.wd5.myworkdayjobs.com/verify?token=abc", html: "" }, ATS_DOMAINS.workday!, ["thiscompany.wd1.myworkdayjobs.com"]);
  console.log("flow for thiscompany.wd1 opens:", other?.link);
  expect(other).toBeNull();
});
