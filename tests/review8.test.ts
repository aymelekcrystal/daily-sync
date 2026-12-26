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
