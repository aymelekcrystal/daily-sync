/**
 * Per-ATS knowledge: how to reach the application form and whether an account is needed (design 6).
 * Everything else (reading and filling fields) is generic, in dom.ts.
 */
import type { Page } from "playwright-core";
import type { FeedJob } from "../core/types.js";

export interface Adapter {
  ats: string;
  /** Account and email verification needed before the form (Workday, Oracle, ...): handled by the account flow. */
  needsAccount: boolean;
  applyUrl(url: string): string;
}

const plain = (ats: string, needsAccount = false, applyUrl = (u: string) => u): Adapter => ({ ats, needsAccount, applyUrl });
const suffix = (s: string) => (u: string) => (u.replace(/\/+$/, "").endsWith(s) ? u : u.replace(/\/+$/, "") + s);

export const ADAPTERS: Record<string, Adapter> = {
  greenhouse: plain("greenhouse"),
  ashby: plain("ashby", false, suffix("/application")),
  lever: plain("lever", false, suffix("/apply")),
  workable: plain("workable"),
  manatal: plain("manatal"),
  jazzhr: plain("jazzhr"),
  rippling: plain("rippling"),
  join: plain("join"),
  breezy: plain("breezy"),
  recruitee: plain("recruitee"),
  bamboohr: plain("bamboohr"),
  zoho_recruit: plain("zoho_recruit"),
  smartrecruiters: plain("smartrecruiters"),
  oracle: plain("oracle", true),
  workday: plain("workday", true),
  phenom: plain("phenom", true),
  successfactors: plain("successfactors", true),
  icims: plain("icims", true),
  jibe: plain("jibe", true), // iCIMS behind another name
  taleo: plain("taleo", true),
};

/**
 * Every other career system gets the generic path: open the page, press Apply when needed, read whatever form is
 * there. Reading and filling are generic anyway (dom.ts), so a system needs an entry above only when it wants an
 * account or a special address; when no form shows up the job simply goes to her as "do it yourself".
 */
export function adapterFor(ats: string): Adapter {
  return ADAPTERS[ats] ?? plain(ats);
}

/**
 * The ATS that actually hosts the form. job-radar's `via` says how a posting was found: "direct" (its own ATS
 * scan) or a dataset (stapply, feashliaa) whose url is still the employer's own career page, so those are direct
 * too. Only "platform" postings (Indeed, LinkedIn ...) live elsewhere and link to the employer's ATS.
 */
export function formTarget(job: FeedJob): { ats: string; url: string } | null {
  if (job.via !== "platform") return { ats: job.ats, url: job.url };
  if (job.direct_link && job.link_ats) return { ats: job.link_ats, url: job.url };
  return null;
}

const APPLY_RE = /^\s*(apply( now| here| online)?|apply for (this )?(job|position|role|opening)|apply to (this )?(position|job|role)|i'?m interested|start (your )?application)\s*$/i;

/** What closed postings say (JazzHR "put on hold", join.com "archived", Workable "no longer available" ...). */
const CLOSED_RE =
  /\b(job|position|posting|role|vacancy|opening|requisition)\b[^.!\n]{0,60}\b(is )?(no longer (available|open|active|accepting)|has (been )?(filled|closed|expired|archived|removed)|was archived)|hiring for this position has been put on hold|no longer accepting applications|(job|posting|position) (not found|has expired|is closed|expired)|archived or the deadline has passed|this job (is )?(closed|expired)|^\s*404\b|the page you (requested|are looking for) (was|could) not (be )?found|(listing|job|position|posting) is (no longer valid|not available|unavailable)/i;

/** The posting is gone: the page says so, or the site sent us somewhere else. Only asked when no form was found. */
export async function isClosed(page: Page, asked?: string): Promise<boolean> {
  return closedPage(page.url(), await page.evaluate(() => document.body?.innerText.slice(0, 6000) ?? "").catch(() => ""), asked);
}

/**
 * Pure part of isClosed (tested). `asked` is the address we opened: when the site answers with a shorter address
 * on the same host that no longer names the posting (JazzHR sends a removed posting to its list of all jobs),
 * the posting is gone. Sign-in pages are not "gone".
 */
export function closedPage(url: string, text: string, asked?: string): boolean {
  if (/[?&](not_found|notfound|error)=|\/(404|not-found|expired)\b/i.test(url) || CLOSED_RE.test(text)) return true;
  if (!asked) return false;
  try {
    const a = new URL(asked);
    const b = new URL(url);
    if (a.host !== b.host || /log-?in|sign-?in|auth|account|register|sso|captcha|challenge/i.test(url)) return false;
    const path = b.pathname.replace(/\/+$/, "");
    if (path.length >= a.pathname.length || !a.pathname.startsWith(path)) return false;
    // what the site dropped from the address must be the posting itself (an id), not just a trailing "/apply"
    const dropped = a.pathname.slice(path.length).split("/").filter(Boolean);
    return dropped.some((x) => (/\d/.test(x) && x.length >= 4) || (/[a-z]/.test(x) && /[A-Z]/.test(x) && x.length >= 8));
  } catch {
    return false;
  }
}

/** Open the posting and get to the form: when the page has no form yet, click its Apply button once or twice. */
export async function openForm(page: Page, url: string): Promise<{ reached: boolean; captcha: boolean; closed: boolean }> {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await acceptCookies(page);
  for (let i = 0; i < 2 && !(await hasForm(page)); i++) {
    // Ashby and others: an "Application" tab next to "Overview" on the right of the posting
    const tab = page.getByRole("tab", { name: /^\s*application\s*$/i }).or(page.getByRole("link", { name: /^\s*application\s*$/i })).filter({ visible: true }).first();
    if (await tab.count()) {
      await tab.click({ timeout: 5000 }).catch(() => {});
      await page.locator('input[type="file"]').first().waitFor({ state: "attached", timeout: 8000 }).catch(() => {});
      if (await hasForm(page)) break;
    }
    const btn = page.getByRole("button", { name: APPLY_RE }).or(page.getByRole("link", { name: APPLY_RE })).filter({ visible: true }).first();
    if (!(await btn.count())) break;
    await btn.click({ timeout: 5000 }).catch(() => {});
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await page.locator('input[type="file"]').first().waitFor({ state: "attached", timeout: 8000 }).catch(() => {}); // single page apps
  }
  if (await hasForm(page)) await settle(page);
  const reached = await hasForm(page);
  return { reached, captcha: await hasCaptcha(page), closed: !reached && (await isClosed(page, url)) };
}

/** React forms (BambooHR, ...) render their boxes in stages: wait until the number of boxes stops changing (max ~10 s). */
async function settle(page: Page): Promise<void> {
  const count = () => page.locator("input, textarea, select, [role=combobox], [role=radio]").count().catch(() => 0);
  let last = await count();
  for (let i = 0, same = 0; i < 20 && same < 3; i++) {
    await page.waitForTimeout(500);
    const n = await count();
    same = n === last ? same + 1 : 0;
    last = n;
  }
}

/** A form she could type into: an upload box (often hidden behind a button) and at least two visible text boxes. */
export async function hasForm(page: Page): Promise<boolean> {
  const files = await page.locator('input[type="file"]').count();
  // visible only: JazzHR keeps the whole form in the page, hidden, until "Apply Now" is pressed
  const texts = await page.locator('input:not([type]), input[type="email"], input[type="text"], input[type="tel"], textarea').filter({ visible: true }).count();
  return files > 0 && texts >= 2;
}

async function hasCaptcha(page: Page): Promise<boolean> {
  if (/^just a moment/i.test(await page.title())) return true; // Cloudflare bot check
  return (await page.locator('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="challenges.cloudflare"], iframe[src*="captcha-delivery"], .g-recaptcha, .h-captcha, [data-sitekey]').count()) > 0;
}

const COOKIE_RE = /^\s*(accept( all)?( cookies)?|allow all( cookies)?|i agree|agree|got it|ok(ay)?)\s*$/i;

/** Cookie banners cover the Apply button on some boards (Workable). Only cookie buttons, nothing else. */
async function acceptCookies(page: Page): Promise<void> {
  const b = page.getByRole("button", { name: COOKIE_RE }).filter({ visible: true }).first();
  if (await b.count()) await b.click({ timeout: 3000 }).catch(() => {});
}
