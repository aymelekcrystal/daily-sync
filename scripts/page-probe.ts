/** Read-only: open a page (clicking an "Application" tab when there is one) and print the HTML around given texts. Never submits. */
import { chromium } from "playwright-core";
import { emptyFields, fillField, readFields } from "../engine/forms/dom.js";
import { openForm } from "../engine/forms/adapters.js";

const [urls, ...needles] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
// several pages in one run: addresses separated by spaces
for (const url of urls!.split(/\s+/).filter(Boolean)) {
const ctx = await browser.newContext();
const page = await ctx.newPage();
console.log(`\n##### ${url}`);
const reach = await openForm(page, url).catch((e: unknown) => ({ error: String(e).slice(0, 200) })); // same path prepare uses (Application tab / Apply button)
console.log("reached:", JSON.stringify(reach), page.url());
await page.waitForTimeout(3000);
console.log("fields:", JSON.stringify((await readFields(page)).map((f) => [f.label, f.type, f.required, (f.options ?? []).slice(0, 5)])));
for (const n of needles) {
  const h = /^html:(.*)$/.exec(n);
  if (h) {
    // the HTML around every field whose label is exactly this text (to teach the reader a widget)
    const fields = (await readFields(page)).filter((f) => f.label === h[1]).slice(0, 4);
    for (const f of fields) {
      const html = await page.locator(`[data-aa-key="${f.key}"]`).evaluate((e) => {
        let b: Element = e;
        for (let i = 0; i < 4 && b.parentElement; i++) b = b.parentElement;
        return b.outerHTML.replace(/\s+/g, " ").slice(0, 2500);
      }).catch((e: unknown) => String(e));
      console.log(`=== ${n} (${f.type})\n${html}\n`);
    }
    continue;
  }
  if (n === "dump") {
    // what a person sees: title, buttons and links, boxes, frames (to learn why a form was not reached)
    const d = await page.evaluate(() => ({
      title: document.title,
      buttons: Array.from(document.querySelectorAll("button, a, [role=button], input[type=submit]")).map((e) => (e.textContent || (e as HTMLInputElement).value || "").replace(/\s+/g, " ").trim()).filter((t) => t && t.length < 60).slice(0, 60),
      inputs: Array.from(document.querySelectorAll("input, textarea, select")).map((e) => `${e.tagName}:${e.getAttribute("type") ?? ""}:${e.getAttribute("name") ?? ""}`).slice(0, 40),
      frames: Array.from(document.querySelectorAll("iframe")).map((f) => f.src.slice(0, 120)),
      text: document.body.innerText.replace(/\s+/g, " ").slice(0, 1500),
    }));
    console.log("=== dump\n" + JSON.stringify(d, null, 1));
    continue;
  }
  const fl = /^fill:(.+?)=(.+)$/.exec(n);
  if (fl) {
    // the engine's own reader and filler on this page (never submits)
    const fields = await readFields(page);
    console.log("fields:", JSON.stringify(fields.map((f) => [f.label, f.type, f.required, f.combobox ? "combo" : "", (f.options ?? []).slice(0, 4)])));
    const f = fields.find((x) => x.label === fl[1]);
    if (!f) { console.log(`=== ${n}: field not found`); continue; }
    const err = await fillField(page, { field: f, value: fl[2]! });
    console.log(`=== ${n}: error=${err} empty_after=${JSON.stringify(await emptyFields(page, [f]))}`);
    continue;
  }
  const t = /^type:(.+?)=(.+)$/.exec(n);
  if (t) {
    // type into the box whose label is exactly this text, then print the box and any option list that appeared
    const lab = page.locator("label").filter({ hasText: new RegExp(`^\\s*${t[1]}\\s*\\*?\\s*$`) }).last();
    const entry = lab.locator('xpath=ancestor::*[.//input or .//*[@role="combobox"]][1]');
    console.log(`=== entry before typing\n${(await entry.evaluate((e) => e.outerHTML).catch((e) => String(e))).replace(/\s+/g, " ").slice(0, 3000)}\n`);
    const box = entry.locator('input, [role="combobox"]').first();
    await box.click({ timeout: 5000 }).catch((e) => console.log("click:", String(e).slice(0, 200)));
    await page.keyboard.type(t[2]!, { delay: 60 });
    await page.waitForTimeout(4000);
    const html = await entry.evaluate((e) => {
      const lists = Array.from(document.querySelectorAll('[role=listbox],[role=option],[class*="option"],[class*="menu"],[class*="Menu"]')).filter((x) => !/yesno/.test(String(x.className))).slice(0, 8).map((x) => x.outerHTML.slice(0, 800));
      return (e.outerHTML ?? "").replace(/\s+/g, " ").slice(0, 3000) + "\n--- lists ---\n" + lists.join("\n");
    }).catch((e) => String(e));
    console.log(`=== ${n}\n${html}\n`);
    continue;
  }
  const html = await page.evaluate((needle) => {
    const all = Array.from(document.querySelectorAll("body *")).filter((e) => (e.textContent || "").includes(needle));
    const hit = all.reverse().find((e) => !Array.from(e.children).some((c) => (c.textContent || "").includes(needle)));
    if (!hit) return "(not found)";
    let box: Element = hit;
    for (let i = 0; i < 8 && box.parentElement && !box.querySelector("input,button,select,textarea,[role=combobox],[role=radio]"); i++) box = box.parentElement;
    return box.outerHTML.replace(/\s+/g, " ").slice(0, 5000);
  }, n);
  console.log(`=== ${n}\n${html}\n`);
}
await ctx.close();
}
await browser.close();
