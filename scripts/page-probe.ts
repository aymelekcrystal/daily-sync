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
  const html = await page.evaluate((needle) => {
    const all = Array.from(document.querySelectorAll("label, legend, p, span, div"));
    const hit = all.find((e) => e.children.length < 4 && (e.textContent || "").includes(needle));
    if (!hit) return "(not found)";
    let box: Element = hit;
    for (let i = 0; i < 6 && box.parentElement && (box.textContent || "").length < 400 && box.querySelectorAll("input,button,select,textarea").length < 2; i++) box = box.parentElement;
    if (box.parentElement && box.querySelectorAll("input,button,select,textarea").length < 2) box = box.parentElement;
    return box.outerHTML.replace(/\s+/g, " ").slice(0, 6000);
  }, n);
  console.log(`=== ${n}\n${html}\n`);
}
await browser.close();
