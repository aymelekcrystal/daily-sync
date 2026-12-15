/**
 * Account sites (design 6, her 2026-12-08 decision): Workday, Oracle, SuccessFactors, iCIMS ask for a candidate
 * account before the form. We use the application Gmail and ONE shared password (secret ACCOUNT_PASSWORD, which
 * she knows), verify the email through IMAP (mail/verify.ts, phishing guarded), and remember which sites already
 * have an account (profile/state/accounts.json, no passwords in it). Never: social sign-in, bot traps, guessing.
 * Paths learned from read-only recon (a one-time script, 2026-12-09; in git history).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "playwright-core";
import { waitForVerification, type ImapOptions, type VerifyResult } from "../mail/verify.js";

export interface Creds {
  email: string;
  password: string;
  imap?: ImapOptions;
}

export interface AuthResult {
  ok: boolean;
  /** set when we could not get in: goes to her as do-it-yourself with this reason */
  reason?: string;
  created?: boolean;
}

/** Which sites already have an account. Key: the site host (each Workday tenant is its own account). */
export class AccountRegistry {
  private file: string;
  private data: Record<string, { ats: string; created: string; verified: boolean }>;
  constructor(stateDir: string) {
    this.file = join(stateDir, "accounts.json");
    this.data = existsSync(this.file) ? JSON.parse(readFileSync(this.file, "utf8")) : {};
  }
  has(host: string): boolean {
    return !!this.data[host];
  }
  add(host: string, ats: string, verified: boolean, now = new Date()): void {
    this.data[host] = { ats, created: now.toISOString(), verified };
    writeFileSync(this.file, JSON.stringify(this.data, null, 2) + "\n");
  }
  hosts(): string[] {
    return Object.keys(this.data);
  }
}

/** Workday tenants share one host per company; Oracle per pod; key on the hostname. */
export const accountKey = (url: string): string => new URL(url).hostname.toLowerCase();

const settle = async (page: Page, ms = 15000) => {
  await page.waitForLoadState("networkidle", { timeout: ms }).catch(() => {});
};

async function clickFirst(cands: Locator[], timeout = 5000): Promise<boolean> {
  for (const c of cands) {
    const l = c.filter({ visible: true }).first();
    if (await l.count()) {
      await l.click({ timeout }).catch(() => l.click({ timeout, force: true }).catch(() => {}));
      return true;
    }
  }
  return false;
}

const byAuto = (page: Page, id: string) => page.locator(`[data-automation-id="${id}"]`);

/** Page text, lowercased, to spot errors such as "account already exists" or "invalid password". */
const bodyText = (page: Page) => page.evaluate(`(document.body && document.body.innerText || "").toLowerCase()`) as Promise<string>;

// ---------------------------------------------------------------- reaching the sign-in page

/** Cloudflare's "Just a moment..." page often clears by itself after a few seconds; we only wait, never solve. */
async function passWait(page: Page, ms = 20000): Promise<boolean> {
  const end = Date.now() + ms;
  while (/^just a moment/i.test(await page.title().catch(() => "")) && Date.now() < end) await page.waitForTimeout(2000);
  await settle(page, 8000);
  return !/^just a moment/i.test(await page.title().catch(() => ""));
}

/** From the posting to the sign-in / email page. Returns false when the page never offered one. */
export async function reachAuth(page: Page, ats: string, url: string): Promise<boolean> {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await settle(page);
  await passWait(page);
  if (ats === "workday") {
    await clickFirst([byAuto(page, "legalNoticeAcceptButton")], 3000);
    const apply = byAuto(page, "adventureButton");
    await apply.first().waitFor({ state: "visible", timeout: 20000 }).catch(() => {}); // the app loads slowly
    if (!(await clickFirst([apply]))) return false;
    await settle(page, 8000);
    await clickFirst([byAuto(page, "applyManually")]);
    await settle(page);
    await clickFirst([byAuto(page, "SignInWithEmailButton")]);
    await settle(page, 8000);
    return (await page.locator('input[type="password"]').count()) > 0;
  }
  if (ats === "oracle") {
    if (!(await clickFirst([page.getByRole("button", { name: /^\s*apply now\s*$/i }), page.getByRole("link", { name: /^\s*apply now\s*$/i })]))) return false;
    await settle(page);
    const email = page.locator('input[type="email"], input[name="primary-email"], #primary-email');
    await email.first().waitFor({ state: "attached", timeout: 15000 }).catch(() => {});
    return (await email.count()) > 0;
  }
  if (ats === "successfactors") {
    // "Apply now »" goes straight to sign-in; on other sites "Apply now" opens a small menu with "Apply Now"
    for (let i = 0; i < 3 && !(await page.locator('input[type="password"]').count()); i++) {
      // the menu entry is spelled "Apply Now" (capital N), the opener "Apply now"
      const menu = page.getByRole("link", { name: /^\s*Apply Now\s*$/ }).or(page.getByRole("button", { name: /^\s*Apply Now\s*$/ }));
      const first = page.getByRole("link", { name: /^\s*apply now( »)?\s*$/i }).or(page.getByRole("button", { name: /^\s*apply now( »)?\s*$/i }));
      if (!(await clickFirst(i === 0 ? [first] : [menu, first.last()]))) break;
      await settle(page);
    }
    return (await page.locator('input[type="password"]').count()) > 0;
  }
  if (ats === "icims") {
    await page.waitForFunction(`Array.from(document.querySelectorAll("iframe")).some((f) => /in_iframe=1/.test(f.src))`, undefined, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(2000);
    const frame = page.frames().find((f) => /icims\.com.*in_iframe=1/.test(f.url()));
    const host = frame ?? page;
    const btn = host.getByRole("link", { name: /^\s*apply( for this job)?\s*$/i }).or(host.getByRole("button", { name: /^\s*apply( for this job)?\s*$/i }));
    await btn.first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
    if (!(await btn.count())) return false;
    await btn.first().click({ timeout: 5000 }).catch(() => {});
    await settle(page);
    return /\/login/.test(page.url()) || page.frames().some((f) => /\/login/.test(f.url()));
  }
  return false;
}

// ---------------------------------------------------------------- signing in / creating the account

async function fillIn(l: Locator, v: string): Promise<boolean> {
  const x = l.filter({ visible: true }).first();
  if (!(await x.count())) return false;
  await x.fill(v, { timeout: 5000 });
  return true;
}

async function useVerification(page: Page, v: VerifyResult, codeInput?: Locator): Promise<void> {
  if (v.link) {
    // open the link in the same browser (it activates the account), then come back
    const p2 = await page.context().newPage();
    await p2.goto(v.link, { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => {});
    await p2.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await p2.close();
  } else if (v.code && codeInput) {
    const boxes = codeInput.filter({ visible: true });
    const n = await boxes.count();
    if (n > 1 && n === v.code.length) for (let i = 0; i < n; i++) await boxes.nth(i).fill(v.code[i]!);
    else await boxes.first().fill(v.code);
  }
}

async function workdaySignIn(page: Page, c: Creds): Promise<"ok" | "bad" | "unverified"> {
  await fillIn(byAuto(page, "email").or(page.locator('input[type="email"]')), c.email);
  await fillIn(byAuto(page, "password").or(page.locator('input[type="password"]')), c.password);
  await clickFirst([byAuto(page, "signInSubmitButton"), page.getByRole("button", { name: /^\s*(sign in|submit)\s*$/i })]);
  await settle(page);
  const t = await bodyText(page);
  if (/verify your (email|account)|not been verified|verification email/.test(t)) return "unverified";
  if ((await page.locator('input[type="password"]').filter({ visible: true }).count()) > 0 && /invalid|incorrect|wrong|locked|error/.test(t)) return "bad";
  return (await page.locator('input[type="password"]').filter({ visible: true }).count()) > 0 ? "bad" : "ok";
}

async function workdayAuth(page: Page, c: Creds, reg: AccountRegistry, key: string): Promise<AuthResult> {
  if (reg.has(key)) {
    const r = await workdaySignIn(page, c);
    if (r === "ok") return { ok: true };
    return { ok: false, reason: r === "unverified" ? "Workday account is not verified yet" : "could not sign in to the existing Workday account" };
  }
  // new tenant: create the account
  if (!(await clickFirst([byAuto(page, "createAccountLink"), page.getByRole("button", { name: /^\s*create account\s*$/i }), page.getByRole("link", { name: /^\s*create account\s*$/i })]))) return { ok: false, reason: "no Create Account option" };
  await settle(page, 8000);
  const since = new Date();
  await fillIn(byAuto(page, "email").or(page.locator('input[type="email"]')), c.email);
  const pw = page.locator('input[type="password"]').filter({ visible: true });
  if ((await pw.count()) < 2) return { ok: false, reason: "unexpected Workday create-account form" };
  await pw.nth(0).fill(c.password);
  await pw.nth(1).fill(c.password);
  const terms = byAuto(page, "createAccountCheckbox").filter({ visible: true });
  if (await terms.count()) await terms.first().check({ timeout: 3000 }).catch(() => terms.first().click({ force: true }).catch(() => {}));
  await clickFirst([byAuto(page, "createAccountSubmitButton"), page.getByRole("button", { name: /^\s*create account\s*$/i })]);
  await settle(page);
  const t = await bodyText(page);
  if (/already (exists|in use|registered)|account with this email/.test(t)) {
    reg.add(key, "workday", true);
    await clickFirst([byAuto(page, "signInLink"), page.getByRole("button", { name: /^\s*sign in\s*$/i })]);
    await settle(page, 8000);
    return (await workdaySignIn(page, c)) === "ok" ? { ok: true } : { ok: false, reason: "an account already exists here with another password" };
  }
  if (/password.*(must|requirement|at least)/.test(t) && (await pw.count()) >= 2) return { ok: false, reason: "the shared password does not meet this site's rules" };
  // some tenants sign in right away, others send a verification mail first
  if ((await page.locator('input[type="password"]').filter({ visible: true }).count()) === 0) {
    reg.add(key, "workday", true);
    return { ok: true, created: true };
  }
  if (!c.imap) return { ok: false, reason: "account created; it needs email verification but Gmail is not connected" };
  const v = await waitForVerification(c.imap, "workday", since, 10 * 60_000, [key]);
  reg.add(key, "workday", !!v);
  if (!v) return { ok: false, reason: "account created but the verification mail did not arrive in 10 minutes" };
  await useVerification(page, v);
  await page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
  await settle(page);
  await clickFirst([byAuto(page, "SignInWithEmailButton")]);
  return (await workdaySignIn(page, c)) === "ok" ? { ok: true, created: true } : { ok: false, reason: "account verified but sign-in failed" };
}

async function oracleAuth(page: Page, c: Creds, reg: AccountRegistry, key: string): Promise<AuthResult> {
  // Oracle asks only for the email, then mails a one-time code (no password)
  if (!c.imap) return { ok: false, reason: "Oracle sends a one-time code by email and Gmail is not connected" };
  const existed = reg.has(key);
  const since = new Date();
  await fillIn(page.locator('input[name="primary-email"], #primary-email, input[type="email"]'), c.email);
  // only the terms / privacy consent: job alerts, marketing mail and the like stay unticked
  const terms = page.getByRole("checkbox", { name: /terms|privacy|agree|consent|policy|acknowledge/i }).filter({ visible: true });
  for (let i = 0; i < (await terms.count()); i++) await terms.nth(i).check({ timeout: 3000 }).catch(() => {});
  await clickFirst([page.getByRole("button", { name: /^\s*next\s*$/i })]);
  await settle(page);
  const code = page.locator('input[autocomplete="one-time-code"], input[id*="pin" i], input[name*="pin" i], input[id*="code" i], input[name*="code" i]');
  if (!(await code.filter({ visible: true }).count())) {
    reg.add(key, "oracle", true);
    return { ok: true, created: !existed }; // some sites skip the code for new emails
  }
  const v = await waitForVerification(c.imap, "oracle", since, 10 * 60_000, [key]);
  if (!v?.code) return { ok: false, reason: "Oracle one-time code did not arrive in 10 minutes" };
  await useVerification(page, v, code);
  await clickFirst([page.getByRole("button", { name: /^\s*(verify|next|continue|submit)\s*$/i })]);
  await settle(page);
  if (await code.filter({ visible: true }).count()) return { ok: false, reason: "Oracle did not accept the one-time code" };
  reg.add(key, "oracle", true);
  return { ok: true, created: !existed };
}

/**
 * Sign in or create the account. SuccessFactors and iCIMS forms differ per company: they are filled by the
 * generic form step once readFields can see them; until a real run shows their pages, they go to her.
 */
export async function authenticate(page: Page, ats: string, url: string, c: Creds, reg: AccountRegistry): Promise<AuthResult> {
  const key = accountKey(page.url() || url);
  if (!c.password) return { ok: false, reason: "ACCOUNT_PASSWORD is not set" };
  if (ats === "workday") return workdayAuth(page, c, reg, key);
  if (ats === "oracle") return oracleAuth(page, c, reg, key);
  return { ok: false, reason: `${ats} accounts are not automated yet` };
}
