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

describe("mail sorting leans toward showing her a mail", () => {
  const c = (subject: string, text: string, from = "Dana <dana@acme.com>") => classify({ subject, text, from });
  it("an invitation inside a thank-you mail is an invitation", () => {
    expect(c("Thank you for applying to Acme", "Thank you for applying. We were impressed and would like to schedule a phone screen. Are you available this week?")).toBe("interview");
    expect(c("Your application to Acme", "Thanks for your interest! Please pick a time here: https://calendly.com/acme/intro")).toBe("interview");
  });
  it("a promise in a confirmation is not an invitation", () => {
    expect(c("Thank you for applying", "We received your application. If your qualifications match our needs, a recruiter will contact you to schedule an interview.")).toBe("received");
    expect(c("Application received", "Thank you for your interest. Our interview process usually has three rounds. Should you be selected, we will reach out to schedule a call.")).toBe("received");
  });
  it("'unfortunately' alone is not a rejection", () => {
    expect(c("Re: QA Engineer", "Unfortunately Tuesday no longer works on our side. Are you available Wednesday at 2pm instead?")).toBe("interview");
    expect(c("Update on your application", "Unfortunately we will not be moving forward at this time. We would love to connect in the future.")).toBe("rejection");
  });
  it("tests, calendar invitations and offers", () => {
    expect(c("Acme QA Engineer: next step", "Please complete the assessment within 5 days: https://app.codility.com/test/abc")).toBe("interview");
    expect(c("Invitation: Acme / Crystal intro @ Tue Dec 15, 2026 2pm", "", "Dana <dana@acme.com>")).toBe("interview");
    expect(c("Good news", "We are happy to extend you an offer for the QA Engineer role.")).toBe("interview");
    expect(c("Quick question", "We reviewed your resume and would love to interview you for the SDET role.")).toBe("interview");
  });
  it("real shapes from her inbox (texts shortened)", () => {
    // a required extra step hidden in a confirmation
    expect(c("Application Status and Next Steps for the QA Specialist position", "Thank you for applying to Acme. We have received your application.\n\nTo make your application stand out, we invite you to complete our Fun Challenge.\n\nIf you have not heard from us within 14 days, please consider your application unsuccessful.", "Acme <noreply@applytojob.com>")).toBe("interview");
    // a chaser from an automated address
    expect(c("Your acme application: still interested?", "We're just checking in about your application for the SDET role. We've tried to get in touch but haven't heard back. If you're still interested, please let us know you're availability so we can arrange a suitable time for a call.", "Ashley from acme <notifications@recruitment.acme.com>")).toBe("interview");
    expect(c("Crystal, you're invited to an interview with Acme!", "Thanks for submitting your application to us! We wanted to invite you to share more about yourself. Will you be available for a video call? Please schedule 30 mins with me here: https://calendar.app.google/abc")).toBe("interview");
    expect(c("Acme - Software System Tester- HR Phone Screen", "Okay great! Let's get you on the schedule for Tuesday at 1:30pm. I'll give you a call. Please reply to confirm.", "Amanda <recruiting+1@applytojob.com>")).toBe("interview");
    expect(c("Reminder: Complete the Next Steps for Acme", "You have an assessment waiting.", "Criteria <do-not-reply@criteriacorp.com>")).toBe("interview");
    // staffing pitches
    expect(c("Excellent Opportunity for the position of API Testing Engineer - Remote Work", "Hope you are doing well. Job Title: API Testing Engineer\nLocation: Remote\nDuration: 12 months. Please share your updated resume and we can schedule a call.", "N <n@staffing.com>")).toBe("other");
    expect(c("Remote II QA Automation Engineer II Full time", "Role: QA Automation Engineer\nLocation: Remote\nClient: Direct client\nLet me know a good time to schedule a call.", "M <m@staffing.com>")).toBe("other");
    expect(c("Thank you for applying to the Senior QA Engineer role at Acme", "We received your application. If your background is a match, we will reach out to schedule an interview.", "Acme <no-reply@acme.com>")).toBe("received");
  });
  it("pitches, job alerts and newsletters stay out", () => {
    expect(c("QA Tester || Remote || Contract position", "We have an urgent requirement. Would like to schedule a call.", "Raj <raj@staffing.com>")).toBe("other");
    expect(c("New jobs for you", "Interview tips and 12 new QA jobs", "LinkedIn <jobs-noreply@linkedin.com>")).toBe("other");
  });
});

describe("mail step", () => {
  it("follows a conversation, asks the model about personal mail, keeps Spam apart", async () => {
    const { mkdtempSync, mkdirSync, readFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { mailStep } = await import("../engine/steps/mail.js");
    const dir = mkdtempSync(join(tmpdir(), "mail-"));
    mkdirSync(join(dir, "state"));
    const posts: string[] = [];
    const slack = { post: async (_c: string, t: string) => void posts.push(t) } as never;
    const cfg = { profileDir: dir, profile: { slack: { interviews: "C1" } } } as never;
    const mail = (uid: number, subject: string, text: string, extra: object = {}) => ({ uid, from: "Dana <dana@acme.com>", subject, text, date: new Date(2026, 11, 1, 0, uid), thread: "t1", ...extra });
    const asked: string[] = [];
    const kinds = await mailStep(
      cfg,
      [
        mail(1, "Interview with Acme", "We'd like to schedule a call."),
        mail(2, "Re: Interview with Acme", "See you then, I sent the details.", { from: "Sam <sam@acme.com>" }),
        mail(3, "Re: your resume", "Could you send me your updated resume for the position?", { from: "Kim <kim@other.com>", thread: "t2" }),
        mail(4, "Hello", "About the position: nothing needed.", { from: "Lee <lee@third.com>", thread: "t3" }),
        mail(5, "Interview invitation", "We would like to schedule an interview, pick a time.", { from: "X <x@scam.biz>", thread: "t4", spam: true }),
      ],
      slack,
      false,
      async (m) => (asked.push(m.subject), m.uid === 3),
    );
    expect(kinds.interview).toBe(4);
    expect(asked).toEqual(["Re: your resume", "Hello"]);
    expect(posts).toHaveLength(4);
    expect(posts[3]).toContain("was in Spam");
    expect(JSON.parse(readFileSync(join(dir, "state", "interview-senders.json"), "utf8"))).not.toContain("x@scam.biz");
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

describe("mistakes found in the 2026-12-12 backfill", () => {
  it("a rejection with a curly apostrophe is a rejection", () => {
    expect(classify({ from: "Quo Hiring Team <no-reply@ashbyhq.com>", subject: "An update on your application for QA Engineer at Quo", text: "Our recruiting team carefully reviewed your background and experience and, unfortunately, we won’t be moving forward with your application at this time." })).toBe("rejection");
  });
  it("'moving forward with candidates whose background ...' is a rejection, even with 'if you're still interested'", () => {
    // Dec 22 2026: "offered the role to another candidate" was left as "maybe" (the text says "interview pool")
    expect(classify({ from: "no-reply@us.greenhouse-mail.io", subject: "Following up on your Application", text: "The interview pool was very competitive and after careful consideration we have offered the role to another candidate." })).toBe("rejection");
    expect(classify({ subject: "Senior QA", text: "Unfortunately, the position has been filled with another candidate." })).toBe("rejection");
    expect(classify({ from: "no-reply@oracle.com", subject: "Thank you for your interest in Holland America Line", text: "Currently, the team is moving forward with candidates whose background and experience align with our hiring needs. If you’re still interested in becoming part of our company, we encourage you to explore opportunities on our career page." })).toBe("rejection");
  });
  it("newsletters and job-board nudges are not interview mail", () => {
    expect(classify({ from: "The Batch <thebatch@deeplearning.ai>", subject: "Building Agent Harnesses", text: "Prepare for your next coding interview with our new course." })).toBe("other");
    expect(classify({ from: "Himalayas <hi@himalayas.app>", subject: "Did you hear back from Outside?", text: "Applied 15 days ago. Tap an answer: interview scheduled / no reply yet." })).toBe("other");
    expect(classify({ from: "News <news@someboard.com>", subject: "This week", text: "Ace your next interview. View this email in your browser. Unsubscribe." })).toBe("other");
  });
  it("a recruiter's single unsubscribe line does not hide an invitation", () => {
    expect(classify({ from: "Dana <dana@acme.com>", subject: "QA Engineer at Acme", text: "We'd like to schedule a call this week. If you don't want to hear from me again, unsubscribe." })).toBe("interview");
  });
  it("a shared career-system address never makes later mail an invitation", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, readFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { mailStep } = await import("../engine/steps/mail.js");
    const dir = mkdtempSync(join(tmpdir(), "mail-"));
    mkdirSync(join(dir, "state"));
    writeFileSync(join(dir, "state", "interview-senders.json"), JSON.stringify(["noreply@applytojob.com", "dana@acme.com"]));
    const posts: string[] = [];
    const slack = { post: async (_c: string, t: string) => void posts.push(t) } as never;
    const cfg = { profileDir: dir, profile: { slack: { interviews: "C1" } } } as never;
    const kinds = await mailStep(cfg, [
      { uid: 1, from: "WellHive <noreply@applytojob.com>", subject: "Crystal, we've received your resume", text: "Thank you for your interest in employment at WellHive. If your qualifications match our needs, we will contact you.", date: new Date(2026, 11, 10), thread: "w1" },
      { uid: 2, from: "Dana <dana@acme.com>", subject: "Quick question", text: "Thanks again.", date: new Date(2026, 11, 11), thread: "d1" },
    ], slack);
    expect(kinds.interview).toBe(1);
    expect(posts).toHaveLength(1);
    expect(JSON.parse(readFileSync(join(dir, "state", "interview-senders.json"), "utf8"))).toEqual(["dana@acme.com"]);
  });
});

describe("only mail that moves an application forward (2026-12-13)", () => {
  const c = (subject: string, text: string, from = "Dana <dana@acme.com>") => classify({ subject, text, from });
  it("a mention of interviews alone goes to the model, not straight to Slack", () => {
    expect(c("Tips for your job search", "Five ways to prepare for an interview and stand out.", "Coach <coach@careers.example>")).toBe("maybe");
    expect(c("Quick question", "We reviewed your resume and would love to interview you for the SDET role.")).toBe("interview");
  });
  it("a newsletter sender learned by mistake never makes its later mail an invitation", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const { mailStep } = await import("../engine/steps/mail.js");
    const dir = mkdtempSync(join(tmpdir(), "m-"));
    mkdirSync(join(dir, "state"));
    writeFileSync(join(dir, "state/interview-senders.json"), JSON.stringify(["thebatch@deeplearning.ai", "news@site.example"]));
    const cfg = { profileDir: dir, profile: {} } as never;
    const kinds = await mailStep(cfg, [
      { uid: 1, from: "The Batch <thebatch@deeplearning.ai>", subject: "Agents and more", date: new Date("2026-12-13"), text: "This week in AI" },
      { uid: 2, from: "Site <news@site.example>", subject: "Weekly", date: new Date("2026-12-13"), text: "news" },
    ]);
    expect(kinds.interview ?? 0).toBe(0);
  });
  it("a model that cannot answer shows nothing", async () => {
    const { mkdtempSync, mkdirSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const { mailStep } = await import("../engine/steps/mail.js");
    const dir = mkdtempSync(join(tmpdir(), "m-"));
    mkdirSync(join(dir, "state"));
    const kinds = await mailStep({ profileDir: dir, profile: {} } as never, [{ uid: 1, from: "Dana <dana@acme.com>", subject: "About the role", date: new Date("2026-12-13"), text: "We talked about interviews for your application." }], undefined, false, async () => { throw new Error("limit"); });
    expect(kinds.interview ?? 0).toBe(0);
  });
});

describe("mail clean: wrong #interviews posts are deleted (2026-12-13)", () => {
  it("deletes posts that no longer pass and forgets their senders, keeps real invitations", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const { mailCleanStep } = await import("../engine/steps/mail.js");
    const dir = mkdtempSync(join(tmpdir(), "m-"));
    mkdirSync(join(dir, "state"));
    const news = { uid: 1, from: "The Batch <thebatch@deeplearning.ai>", subject: "Agents and more", date: new Date("2026-12-04T14:04:07Z"), text: "This week in AI" };
    const invite = { uid: 2, from: "Acme <acme-careers@pinpoint.email>", subject: "Interview for QA Engineer", date: new Date("2026-12-05T10:00:00Z"), text: "Are you available Tuesday for a phone screen?" };
    const id = (m: typeof news) => `${m.date.toISOString()}|${/[\w.+-]+@[\w.-]+/.exec(m.from)![0]}|${m.subject}`;
    writeFileSync(join(dir, "state/interview-posted.json"), JSON.stringify([id(news), id(invite)]));
    writeFileSync(join(dir, "state/interview-senders.json"), JSON.stringify(["thebatch@deeplearning.ai"]));
    const removed: string[] = [];
    const slack = {
      history: async () => [{ ts: "1.1", bot_id: "B", text: ":calendar: *Agents and more*\nFrom: x" }, { ts: "2.2", bot_id: "B", text: ":calendar: *Interview for QA Engineer*\nFrom: y" }],
      removeThread: async (_c: string, ts: string) => { removed.push(ts); },
    } as never;
    const r = await mailCleanStep({ profileDir: dir, profile: { slack: { interviews: "C0INT" } } } as never, [news, invite], slack);
    expect(r).toEqual({ kept: 1, removed: 1 });
    expect(removed).toEqual(["1.1"]);
    expect(JSON.parse(readFileSync(join(dir, "state/interview-posted.json"), "utf8"))).toEqual([id(invite)]);
    // a shared career-system address is never learned as a person who invited her
    expect(JSON.parse(readFileSync(join(dir, "state/interview-senders.json"), "utf8"))).toEqual([]);
  });
});
