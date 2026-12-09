/** Read-only: open a page (clicking an "Application" tab when there is one) and print the HTML around given texts. Never submits. */
import { chromium } from "playwright-core";

const [url, ...needles] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.goto(url!, { waitUntil: "domcontentloaded", timeout: 45000 });
await page.waitForTimeout(4000);
const tab = page.getByRole("tab", { name: /^application$/i }).or(page.getByRole("link", { name: /^application$/i })).first();
if (await tab.count()) await tab.click().catch(() => {});
await page.waitForTimeout(3000);
for (const n of needles) {
  const t = /^type:(.+?)=(.+)$/.exec(n);
  if (t) {
    // type into the box whose label is exactly this text, then print the box and any option list that appeared
    const box = page.locator("label", { hasText: new RegExp(`^\\s*${t[1]}\\s*\\*?\\s*$`) }).last().locator("xpath=..").locator("input").first();
    await box.click({ timeout: 5000 }).catch((e) => console.log("click:", String(e).slice(0, 200)));
    await page.keyboard.type(t[2]!, { delay: 60 });
    await page.waitForTimeout(4000);
    const html = await box.evaluate((e) => {
      const lists = Array.from(document.querySelectorAll('[role=listbox],[role=option],[class*="option"],[class*="menu"],[class*="Menu"]')).slice(0, 8).map((x) => x.outerHTML.slice(0, 800));
      return (e.parentElement?.parentElement?.parentElement?.outerHTML ?? "").replace(/\s+/g, " ").slice(0, 3000) + "\n--- lists ---\n" + lists.join("\n");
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
await browser.close();
