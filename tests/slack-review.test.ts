import { describe, expect, it } from "vitest";
import { corrections, decision, readyToSubmit, reviewText, type ReviewJob } from "../engine/slack/review.js";

const job: ReviewJob = {
  title: "QA Engineer", company: "Acme <Inc>", url: "https://x/1", why: "Remote US", checksPassed: true, problems: [],
  items: [
    { n: 1, label: "First Name", required: true, answer: "Crystal" },
    { n: 2, label: "Gender", required: false, answer: "Female", standard: true },
    { n: 3, label: "Why Acme?", required: true, need: "new question" },
  ],
};
const ME = "U1";

describe("slack review", () => {
  it("shows every question with its real answer, marks standard answers and drafts, lists what needs her", () => {
    const t = reviewText(job);
    expect(t).toContain("Acme &lt;Inc&gt;");
    expect(t).toContain("`1` First Name *  →  Crystal");
    expect(t).toMatch(/`2` Gender  →  .+_\(standard answer\)_/);
    expect(t).toContain("*Needs your answer:* question 3");
    const d = reviewText({ ...job, items: [{ n: 1, label: "Why do you want to work here?", required: true, answer: "Because of the product.", drafted: true }] });
    expect(d).toContain("*Ready to send.*");
    expect(d).toContain("*Written for this job, please read:* question 1");
    expect(d).toContain(">Because of the product.");
  });
  it("only her reaction counts, and skip wins", () => {
    expect(decision({ ts: "1", reactions: [{ name: "white_check_mark", users: ["U2"], count: 1 }] }, ME)).toBe("waiting");
    expect(decision({ ts: "1", reactions: [{ name: "white_check_mark", users: [ME], count: 1 }] }, ME)).toBe("approved");
    expect(decision({ ts: "1", reactions: [{ name: "white_check_mark", users: [ME], count: 1 }, { name: "x", users: [ME], count: 1 }] }, ME)).toBe("skipped");
  });
  it("reads numbered corrections from her replies only, later wins", () => {
    const c = corrections([
      { ts: "1", user: "BOT", text: "root" },
      { ts: "2", user: ME, text: "3: I like your product\n1: Crys" },
      { ts: "3", user: "U2", text: "3: hacked" },
      { ts: "4", user: ME, text: "3) I like the team" },
    ], ME, "1");
    expect(c.get(3)).toBe("I like the team");
    expect(c.get(1)).toBe("Crys");
  });
  it("is ready only when every required question has an answer", () => {
    expect(readyToSubmit(job, new Map())).toBe(false);
    expect(readyToSubmit(job, new Map([[3, "Because"]]))).toBe(true);
  });
});
