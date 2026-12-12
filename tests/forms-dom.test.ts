import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser } from "playwright-core";
import { readFields, fillField, fillAll, emptyFields } from "../engine/forms/dom.js";
import { hasForm } from "../engine/forms/adapters.js";

const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const run = existsSync(CHROME) ? describe : describe.skip;
const url = "file://" + join(import.meta.dirname, "fixtures", "form-basic.html");

run("generic form reader", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] }); }, 30000);
  afterAll(async () => { await browser?.close(); });

  it("reads labels, types, required flags and options like a person sees them", async () => {
    const page = await browser.newPage();
    await page.goto(url);
    const f = await readFields(page);
    const by = (l: string) => f.find((x) => x.label.startsWith(l))!;
    expect(by("First Name")).toMatchObject({ type: "text", required: true });
    expect(by("Phone")).toMatchObject({ type: "phone", required: false });
    expect(by("Resume/CV")).toMatchObject({ type: "file", required: true });
    expect(by("Why do you want")).toMatchObject({ type: "textarea", required: true });
    expect(by("Are you legally authorized")).toMatchObject({ type: "radio", required: true, options: ["Yes", "No"] });
    expect(by("Will you now")).toMatchObject({ type: "select", options: ["Yes", "No"] });
    expect(by("Location")).toMatchObject({ combobox: true, options: ["Raleigh, NC", "Durham, NC"] });
    expect(by("I agree")).toMatchObject({ type: "checkbox", required: true });
    expect(f.find((x) => /token/.test(x.label))).toBeUndefined();
    expect(f.find((x) => x.label === "Website")).toBeUndefined(); // bot trap stays untouched
    await page.close();
  });

  it("reads Ashby Yes/No buttons and CSS-only required marks, fills by clicking", async () => {
    const page = await browser.newPage();
    await page.goto(url.replace("form-basic", "form-ashby"));
    const f = await readFields(page);
    expect(f.find((x) => x.label === "Location")).toMatchObject({ required: true, combobox: true });
    const age = f.find((x) => x.label === "Are you at least 18 years old?")!;
    expect(age).toMatchObject({ type: "radio", required: true, options: ["Yes", "No"] });
    expect(f.find((x) => x.label === "Anything else?")).toMatchObject({ type: "radio", required: false });
    expect(f.filter((x) => x.type === "checkbox")).toHaveLength(0); // the hidden checkboxes are not questions
    expect(await emptyFields(page, [age])).toEqual([age.key]);
    expect(await fillField(page, { field: age, value: "Yes" })).toBeNull();
    expect(await emptyFields(page, [age])).toEqual([]);
    await page.close();
  });

  it("Workable: ignores icon fallback text and reads a checkbox list as one question", async () => {
    const page = await browser.newPage();
    await page.goto(url.replace("form-basic", "form-workable"));
    const f = await readFields(page);
    expect(f.some((x) => /SVGs not supported/.test(x.label + (x.options ?? []).join(" ")))).toBe(false);
    expect(f.find((x) => x.label === "Resume")).toMatchObject({ type: "file", required: true });
    expect(f.find((x) => x.label === "Which locale expertise do you have?")).toMatchObject({ type: "multiselect", required: true, options: ["Mainland China", "Russia"] });
    expect(f.find((x) => x.label === "I agree to the terms")).toMatchObject({ type: "checkbox", required: true });
    await page.close();
  });

  it("Rippling: a dropdown that only says Select takes the question text before it; a refill catches boxes that emptied", async () => {
    const page = await browser.newPage();
    await page.goto(url.replace("form-basic", "form-rippling"));
    const f = await readFields(page);
    expect(f.find((x) => x.label === "Are you 18 years or older?")).toMatchObject({ type: "select", required: true });
    expect(f.some((x) => x.label === "Select")).toBe(false);
    expect(f.filter((x) => x.label.startsWith("When can you start?")).map((x) => x.label)).toEqual(["When can you start? - month", "When can you start? - day", "When can you start? - year"]);
    expect(f.some((x) => x.label === "Country")).toBe(true);
    const r = await fillAll(page, f, (x) => (/First name|City/.test(x.label) ? { value: "Raleigh" } : undefined));
    expect(await page.inputValue("#city")).toBe("Raleigh"); // typed again after the page wiped it
    expect(r.empty.map((x) => x.label).sort()).toEqual(["Are you 18 years or older?", "Email", "Resume", "When can you start? - day", "When can you start? - month", "When can you start? - year"]);
    await page.close();
  });

  it("a form hidden in the page is not a form yet", async () => {
    const page = await browser.newPage();
    await page.setContent('<input type="file"><div style="display:none"><input type="text"><input type="email"></div>');
    expect(await hasForm(page)).toBe(false);
    await page.setContent('<input type="file" style="display:none"><input type="text"><input type="email">');
    expect(await hasForm(page)).toBe(true);
    await page.close();
  });

  it("reads question cards, labels wrapping selects and address parts", async () => {
    const page = await browser.newPage();
    await page.goto(url.replace("form-basic", "form-cards"));
    const f = await readFields(page);
    expect(f.map((x) => x.label)).toEqual(expect.arrayContaining(["Why this company?", "Gender", "Address", "City", "Postal Code", "Do you have experience with Playwright?"]));
    expect(f.find((x) => x.label === "Do you have experience with Playwright?")).toMatchObject({ type: "radio", required: true, options: ["Yes", "No"] });
    expect(f.find((x) => x.label === "Why this company?")!.required).toBe(true);
    await page.close();
  });

  it("fills every kind of field and never submits", async () => {
    const page = await browser.newPage();
    await page.goto(url);
    const f = await readFields(page);
    const by = (l: string) => f.find((x) => x.label.startsWith(l))!;
    const errs = [
      await fillField(page, { field: by("First Name"), value: "Crystal" }),
      await fillField(page, { field: by("Are you legally authorized"), value: "Yes" }),
      await fillField(page, { field: by("Will you now"), value: "No" }),
      await fillField(page, { field: by("Location"), value: "Raleigh, NC" }),
      await fillField(page, { field: by("I agree"), value: "true" }),
      await fillField(page, { field: by("Resume/CV"), file: url.replace("file://", "") }),
    ];
    expect(errs).toEqual([null, null, null, null, null, null]);
    const left = await emptyFields(page, f.filter((x) => x.required));
    const label = (k: string) => f.find((x) => x.key === k)!.label;
    expect(left.map(label)).not.toContain(by("First Name").label);
    expect(left.map(label)).not.toContain(by("Resume/CV").label);
    expect(left.map(label)).toContain(by("Why do you want").label); // never filled here
    expect(await page.inputValue("#first_name")).toBe("Crystal");
    expect(await page.isChecked('input[name="auth"][value="1"]')).toBe(true);
    expect(await page.locator("#spons").inputValue()).toBe("No");
    expect(await page.textContent("#loc")).toBe("Raleigh, NC");
    expect(await page.isChecked("#terms")).toBe(true);
    expect(await page.evaluate(() => (window as unknown as { __submitted?: boolean }).__submitted)).toBeUndefined();
    await page.close();
  });
});

import { placeMatches } from "../engine/forms/dom.js";
describe("place options", () => {
  it("matches a city option in the right state", () => {
    expect(placeMatches("Raleigh, North Carolina, United States", "Raleigh, NC")).toBe(true);
    expect(placeMatches("Raleigh, NC, USA", "Raleigh, NC")).toBe(true);
    expect(placeMatches("Raleigh, Mississippi, United States", "Raleigh, NC")).toBe(false);
  });
});
