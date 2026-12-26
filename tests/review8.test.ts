import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium, type Browser } from "playwright-core";
import { existsSync } from "node:fs";
import { corrections, twinOf, type ReviewItem } from "../engine/slack/review.js";
import { robotBox } from "../engine/steps/submit.js";
import { readFields, fillField } from "../engine/forms/dom.js";

const reply = (text: string) => corrections([{ ts: "2", user: "U1", text } as never], "U1", "1");

describe("review 8: her Slack replies", () => {
  it("a numbered list inside one answer stays with that answer (it replaced First Name, Last Name and Email)", () => {
    const r = reply("4: I do it in three steps:\n1. Review the requirements with the team\n2. Write the test plan\n3. Automate the regression suite");
    expect([...r.keys()]).toEqual([4]);
    expect(r.get(4)).toBe("I do it in three steps:\n1. Review the requirements with the team\n2. Write the test plan\n3. Automate the regression suite");
  });
  it("separate corrections are still separate", () => {
    expect([...reply("4: Yes\n1: Crystal\n2: Aymelek")]).toEqual([[4, "Yes"], [1, "Crystal"], [2, "Aymelek"]]);
    expect([...reply("1. Yes\n2. No\n3. Maybe")]).toEqual([[1, "Yes"], [2, "No"], [3, "Maybe"]]);
    expect([...reply("4: Yes\n1. Crystal")]).toEqual([[4, "Yes"], [1, "Crystal"]]); // one line is no list
  });
});

describe("review 8: two boxes with the same words", () => {
  const boxes = [{ key: "a", label: "LinkedIn Profile", type: "text", required: false }, { key: "b", label: "LinkedIn Profile", type: "text", required: true }];
  it("an older item (no place noted) goes with the box that is required like itself when its twin was skipped", () => {
    const it8: ReviewItem = { n: 8, label: "LinkedIn Profile", type: "text", required: true, answer: "x" } as ReviewItem;
    expect(twinOf([it8], it8, boxes)!.key).toBe("b");
  });
  it("a new item carries the place of its box", () => {
    const it8 = { n: 8, at: 1, label: "LinkedIn Profile", type: "text", required: true, answer: "x" } as ReviewItem;
    expect(twinOf([it8], it8, boxes)!.key).toBe("b");
    const two = [{ n: 1, label: "Country", type: "select", required: true }, { n: 2, at: 1, label: "Country", type: "select", required: true }] as ReviewItem[];
    const cs = [{ key: "c1", label: "Country", type: "select", required: true }, { key: "c2", label: "Country", type: "select", required: true }];
    expect(two.map((i) => twinOf(two, i, cs)!.key)).toEqual(["c1", "c2"]);
  });
});

const CHROME = process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium";
const run = existsSync(CHROME) || existsSync("/usr/bin/google-chrome") ? describe : describe.skip;
run("review 8: the cloud's own browser", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch({ executablePath: existsSync(CHROME) ? CHROME : "/usr/bin/google-chrome", args: ["--no-sandbox"] }); }, 30000);
  afterAll(async () => { await browser?.close(); });

  it("sees a drawn, unsolved robot box; not the invisible badge, not a solved one", async () => {
    const page = await browser.newPage();
    const box = `<div class="g-recaptcha" data-sitekey="x"><iframe src="about:blank#recaptcha/api2/anchor" width="304" height="78"></iframe></div>`;
    await page.setContent(`<form>${box}<button>Submit</button></form>`);
    expect(await robotBox(page)).toBe(true);
    await page.setContent(`<form>${box}<textarea name="g-recaptcha-response">token</textarea><button>Submit</button></form>`);
    expect(await robotBox(page)).toBe(false);
    await page.setContent(`<form><div class="grecaptcha-badge"><iframe src="about:blank#recaptcha/api2/anchor" width="256" height="60"></iframe></div><div class="g-recaptcha" data-size="invisible"></div><button>Submit</button></form>`);
    expect(await robotBox(page)).toBe(false);
    await page.setContent(`<form><input name="a"><button>Submit</button></form>`);
    expect(await robotBox(page)).toBe(false);
    await page.close();
  }, 30000);

  it("a list that stays open is not read, or clicked, as the next question's", async () => {
    const page = await browser.newPage();
    const q = (i: number, label: string, opts: string[]) => `<div><label id=l${i}>${label}</label><div class=control onclick="document.getElementById('lb${i}').hidden=!document.getElementById('lb${i}').hidden"><input role=combobox aria-labelledby=l${i} id=c${i} readonly></div>
      <ul role=listbox id=lb${i} hidden>${opts.map((o) => `<li role=option onclick="document.getElementById('c${i}').value=this.textContent;this.parentElement.hidden=true">${o}</li>`).join("")}</ul></div>`;
    await page.setContent(`<form>${q(0, "Are you Hispanic/Latino?", ["Yes", "No", "Choose not to disclose"])}${q(1, "Are you a protected veteran?", ["I am a protected veteran", "No", "Choose not to disclose"])}</form>`);
    const f = await readFields(page);
    expect(f.map((x) => x.options)).toEqual([["Yes", "No", "Choose not to disclose"], ["I am a protected veteran", "No", "Choose not to disclose"]]);
    expect(await fillField(page, { field: f[1]!, value: "Choose not to disclose" })).toBeNull();
    expect([await page.inputValue("#c0"), await page.inputValue("#c1")]).toEqual(["", "Choose not to disclose"]);
    await page.close();
  }, 60000);
});

import { readFileSync } from "node:fs";
import { roleTitle } from "../engine/tailor/text.js";
import { parsePool, settleSummary, requirementsText } from "../engine/tailor/pool.js";
import { cleanCover } from "../engine/tailor/cover.js";
import { mergeState } from "../engine/core/merge.js";
import { classify } from "../engine/mail/watch.js";
import { confirmedBy } from "../engine/steps/mailconfirm.js";

describe("review 8: her resume", () => {
  it("the headline holds plain role words only", () => {
    const t = (x: string) => roleTitle(x);
    expect(t("C - Test Engineer")).toBe("Test Engineer");
    expect(t("UFT Senior Test Automation Engineer")).toBe("Senior Test Automation Engineer");
    expect(t("Sr. QA Tester- SOA")).toBe("Senior QA Tester");
    expect(t("Evergreen Posting: Automated Test Engineer (SDET)")).toBe("Automated Test Engineer");
    expect(t("Test Automation Engineer 6609947")).toBe("Test Automation Engineer");
    expect(t("Software Development Engineer in Test Architect")).toBe("Software Development Engineer in Test");
    expect(t("Senior Quality Assurance Analysts - Remote")).toBe("Senior Quality Assurance Analyst");
    expect(t("QA Analyst/Business Analyst (Hybrid onsite)")).toBe("QA Analyst");
    expect(t("Quality Assurance Engineer (Forward Deployed / Agentic AI) US/CAN REMOTE")).toBe("Quality Assurance Engineer");
    // no plain testing role left: the caller uses her own headline
    for (const x of ["Freelancer Quality Assurance Manager C# .NET (all genders)", "Playwright C# Tester with AI", "Sr Software Engineer - QA Automation", "AI Product Specialist"]) expect(t(x)).toBe("");
  });
  const pool = parsePool(readFileSync("profile/bullet_pool.yaml", "utf8"));
  const ok = "QA Engineer with 7+ years of experience in test automation for web applications and APIs, covering UI, API and end to end testing. Builds maintainable test frameworks, writes regression tests in code and integrates testing into CI/CD pipelines. Works with development teams from requirements through release, including test strategy, defect tracking and reporting.";
  it("the summary gate: short invented words and number words are refused, her own AI wording is not", () => {
    expect(settleSummary(pool, "QA Engineer", ok)[1]).toBe("");
    expect(settleSummary(pool, "QA Engineer", ok.replace("UI, API and end to end testing", "web, iOS and API testing"))[1]).not.toBe("");
    expect(settleSummary(pool, "QA Engineer", ok.replace("including test strategy", "including ten years of test strategy"))[1]).toBe("has a number");
    expect(settleSummary(pool, "QA Engineer", ok.replace("in code", "in go and php"))[1]).not.toBe("");
    expect(settleSummary(pool, "QA Engineer", ok.replace("covering UI, API and end to end testing", "covering UI, API and AI testing"))[1]).toBe("");
  });
  it("a requirement that says 'preferred' is not the heading of the requirements", () => {
    const jd = "About the job\nRequirements\n- Python and AWS experience is required.\n- Experience using AI-assisted tools in QA is preferred.\nBenefits\nHealth plan";
    expect(requirementsText(jd)).toContain("Python");
  });
  it("a cover letter with a number or a claim her resume does not make is not used", () => {
    const p = (w: number) => Array.from({ length: w }, (_, i) => `word${String.fromCharCode(97 + (i % 26))}`).join(" ");
    expect(cleanCover([p(70), p(70), p(70)].join("\n\n"))).not.toBeNull();
    expect(cleanCover([p(70) + " cut regression time by 60%", p(70), p(70)].join("\n\n"))).toBeNull();
    expect(cleanCover([p(70) + " and I hold a master's degree", p(70), p(70)].join("\n\n"))).toBeNull();
  });
});

describe("review 8: two runs writing one job file", () => {
  const item = (n: number, extra = {}) => ({ n, label: "Q" + n, ...extra });
  const rec = (state: string, hist: number, items: unknown[]) => JSON.stringify({ id: "a", state, history: Array.from({ length: hist }, (_, i) => ({ state: i === hist - 1 ? state : "posted", at: "2026-12-2" + i })), form: { items } });
  it("her approval and her answer survive whichever side has the longer history", () => {
    const up = rec("approved", 3, [item(1), item(2)]);
    const ours = rec("posted", 3, [item(1), item(2)]);
    expect(JSON.parse(mergeState("profile/state/jobs/a.json", up, ours)).state).toBe("approved");
    const up2 = rec("posted", 5, [item(1), item(2)]);
    const ours2 = rec("posted", 3, [item(1, { answer: "Yes", byHer: true }), item(2)]);
    expect(JSON.parse(mergeState("profile/state/jobs/a.json", up2, ours2)).form.items[0]).toMatchObject({ answer: "Yes", byHer: true });
  });
});

describe("review 8: her mail", () => {
  const c = (subject: string, text: string, from = "Jane Roe <jane@acme.example>") => classify({ subject, text, from });
  it("a plain no is not an invitation", () => {
    for (const x of ["Unfortunately, we are unable to move forward with your application.", "We are not able to move you forward to the next stage.", "We have chosen not to advance you to the next round of interviews.", "At this time we can't move forward with your candidacy.", "We cannot move forward with your application at this time."]) expect(c("Your application", x)).toBe("rejection");
  });
  it("an invitation next to a no, or inside a thank-you, is shown", () => {
    expect(c("Your application to Acme", "Hi, we decided not to move forward with the Senior QA role you applied to, but we would like to interview you for the QA Engineer II role instead. Are you available Thursday?")).toBe("interview");
    expect(c("Acme", "Hi! Thanks for applying. I'd love to learn more about you - do you have 20 minutes this week for an intro call?")).toBe("interview");
    expect(c("Acme application", "Our hiring process is quick: we would like to invite you to interview on Tuesday.")).toBe("interview");
    expect(c("Re: QA Engineer", "Unfortunately I missed your call. Could you call me back at 2pm tomorrow?")).toBe("maybe");
  });
  it("a receipt for a longer role, or for a role she has no record of, settles nothing", () => {
    const a = { id: "A", company: "Globex", title: "QA Engineer", state: "unsure" }, b = { id: "B", company: "Globex", title: "Sr. QA Engineer", state: "submitted" };
    const m = (role: string) => ({ from: "Globex Careers <no-reply@globex.example>", subject: "Thank you for applying to Globex", text: `Hi, thank you for applying to the ${role} position at Globex. We have received your application.` });
    expect(confirmedBy(m("Senior QA Engineer"), [a] as never, [a, b] as never)).toBeNull();
    expect(confirmedBy(m("Senior SDET, Payments"), [a] as never, [a] as never)).toBeNull();
    expect(confirmedBy(m("QA Engineer"), [a] as never, [a] as never)).toBe("A");
  });
});
