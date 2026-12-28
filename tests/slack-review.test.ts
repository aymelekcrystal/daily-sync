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
  it("lists only what is new for this job, marked new; saved answers are counted, not listed", () => {
    const t = reviewText(job);
    expect(t).toContain("Acme &lt;Inc&gt;");
    expect(t).not.toContain("First Name");
    expect(t).toContain(":new: ");
    expect(t).toContain("*Needs your answer:* question 3");
    expect(t).toMatch(/_\d+ other answers? filled from your saved answers/);
    expect(t).not.toContain("Please check the resume");
    const d = reviewText({ ...job, items: [{ n: 1, label: "Why do you want to work here?", required: true, answer: "Because of the product.", drafted: true }] });
    expect(d).toContain("*Ready to send.*");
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

import { reviewBlocks } from "../engine/slack/review.js";
describe("review look (2026-12-28)", () => {
  it("title header, grey line, status, buttons Düzelt / Sil when not ready", () => {
    const b = reviewBlocks({ ...job, location: "Remote", salary: "$90k", posted: "2026-12-25" }, "g:a:1") as { type: string; text?: { text: string }; elements?: { text: string | { text: string } }[] }[];
    expect(b[0]).toMatchObject({ type: "header", text: { text: "QA Engineer" } });
    expect(JSON.stringify(b[1])).toContain("İlan: 25 Ara");
    expect(b[2]!.text!.text).toContain("1 soru cevabını bekliyor");
    const acts = b.find((x) => x.type === "actions")!.elements!.map((e) => (e.text as { text: string }).text);
    expect(acts).toEqual(["Düzelt", "Sil"]);
  });
  it("ready: Gönder first", () => {
    const b = reviewBlocks({ ...job, items: job.items.slice(0, 2) }, "g:a:1") as { type: string; text?: { text: string }; elements?: { text: { text: string } }[] }[];
    expect(b[2]!.text!.text).toContain("Gönderilmeye hazır");
    expect(b.find((x) => x.type === "actions")!.elements!.map((e) => e.text.text)).toEqual(["Gönder", "Düzelt", "Sil"]);
  });
});
