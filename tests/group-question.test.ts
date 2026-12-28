import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { chromium, type Browser } from "playwright-core";

const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const read = readFileSync(new URL("../extension/read.js", import.meta.url), "utf8");
type Field = { label: string; required: boolean; options?: string[] };

// Markup as the sites write it (Cisco's form, 2026-12-27); no personal data.
(existsSync(CHROME) ? describe : describe.skip)("reading a yes/no question", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] }); }, 30000);
  afterAll(async () => { await browser?.close(); });
  const fields = async (html: string): Promise<Field[]> => {
    const page = await browser.newPage();
    await page.setContent(html);
    await page.addScriptTag({ content: read });
    const out = await page.evaluate(() => (self as unknown as { __dsRead: () => Field[] }).__dsRead());
    await page.close();
    return out;
  };
  const opt = (v: string) => `<div class="radio"><label id="w-${v}-label"><span><input type="radio" name="w" id="w.${v}" aria-label="${v}" value="${v}"><span class="radio-text">${v}</span></span></label></div>`;
  const cisco = (outer: string, extra = "") => `<form><div role="radiogroup" aria-labelledby="w-radio" ${outer}><label for="w" id="w-radio">Have you ever been issued an employee ID?<span class="mark" aria-hidden="true"></span></label>
    <div id="w" role="radiogroup" aria-label="Have you ever been issued an employee ID?">${opt("Yes")}${opt("No")}</div>${extra}</div></form>`;

  it("is required when the mark is on an outer group around its own group (Cisco)", async () => {
    const [q] = await fields(cisco('aria-required="true"'));
    expect(q).toMatchObject({ label: "Have you ever been issued an employee ID?", required: true, options: ["Yes", "No"] });
  });

  it("keeps its own name inside a section whose legend covers other boxes too (Cisco)", async () => {
    const html = `<form><fieldset><legend>You are applying for -</legend><label for="c">City</label><input id="c"><label for="z">Zip</label><input id="z">${cisco('aria-required="true"').replace(/<\/?form>/g, "")}</fieldset></form>`;
    const q = (await fields(html)).find((f) => f.options)!;
    expect(q).toMatchObject({ label: "Have you ever been issued an employee ID?", required: true });
  });

  it("stays optional without the mark, or when the outer group holds other questions too", async () => {
    expect((await fields(cisco("")))[0]!.required).toBe(false);
    expect((await fields(cisco('aria-required="true"', '<label for="o">Other</label><input id="o">'))).find((f) => f.options)!.required).toBe(false);
  });

  it("never takes an option's own label for the question", async () => {
    const [q] = await fields(`<form><div><div><input type="radio" name="q" id="a"><label for="a">Yes</label></div><div><input type="radio" name="q" id="b"><label for="b">No</label></div><p>Are you authorized to work?</p></div></form>`);
    expect(q!.label).toBe("Are you authorized to work?");
  });
});
