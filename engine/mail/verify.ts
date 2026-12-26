/**
 * Email verification for ATS accounts (design 6): reads the application Gmail over IMAP with an app password
 * (GMAIL_USER / GMAIL_APP_PASSWORD secrets). Phishing guard: only mail that arrived after we asked, from the
 * ATS's own domain, and only links/codes on that same domain are used. Nothing is ever deleted or sent.
 */
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";

export interface VerifyMail {
  from: string;
  subject: string;
  date: Date;
  text: string;
  html: string;
}

export interface VerifyResult {
  link?: string;
  code?: string;
}

/** Sender and link domains each ATS really uses. */
export const ATS_DOMAINS: Record<string, string[]> = {
  workday: ["myworkday.com", "myworkdayjobs.com", "workday.com"],
  oracle: ["oraclecloud.com", "oracle.com"],
  icims: ["icims.com"],
  successfactors: ["successfactors.com", "successfactors.eu", "sap.com", "sapsf.com"],
  phenom: ["phenom.com", "phenompeople.com"],
  greenhouse: ["greenhouse.io"],
  ashby: ["ashbyhq.com"],
  lever: ["lever.co", "hire.lever.co"],
};

const hostOk = (host: string, domains: string[]) => domains.some((d) => host === d || host.endsWith("." + d));

function senderHost(from: string): string {
  const m = /@([a-z0-9.-]+)/i.exec(from);
  return (m?.[1] ?? "").toLowerCase();
}

/** Pick the verification link or code from one mail, or nothing if it fails the guard. */
export function extractVerification(mail: VerifyMail, domains: string[], extraHosts: string[] = []): VerifyResult | null {
  const allowed = [...domains, ...extraHosts];
  // the employer's own Workday tenant mails from its own domain sometimes; links must still be on the ATS domain
  const fromOk = hostOk(senderHost(mail.from), allowed);
  const links = [...(mail.html + " " + mail.text).matchAll(/https:\/\/[^\s"'<>)]+/g)].map((m) => m[0].replace(/&amp;/g, "&"));
  // the site this wait is for, where it is one company's part of the system (acme.wd5.myworkdayjobs.com): a link of
  // another company on the same system is not its mail
  const tenants = extraHosts.map((h) => h.toLowerCase()).filter((h) => hostOk(h, domains) && h.split(".").length > 2).map((h) => h.split(".")[0]!);
  const good = links.filter((l) => {
    try {
      const u = new URL(l);
      const host = u.hostname.toLowerCase();
      if (!hostOk(host, domains)) return false;
      return !tenants.length || tenants.some((t) => host.split(".")[0] === t || u.pathname.toLowerCase().split("/").includes(t));
    } catch {
      return false;
    }
  });
  const link = good.find((l) => /verif|confirm|activat|validate|token/i.test(l));
  const code = /\b(?:code|Code|CODE)\b\D{0,30}?\b((?=[A-Z0-9]*\d)[A-Z0-9]{4,8})\b/.exec(mail.text)?.[1];
  if (!link && !code) return null;
  if (!fromOk && !link) return null; // a bare code is trusted only from the ATS's own sender
  return link ? { link } : { code: code! };
}

export interface ImapOptions {
  user: string;
  pass: string;
  host?: string;
}

// Several forms are prepared at once: two sites of one system (two Oracle career sites) each mail a code, and both
// waits took the newer mail. A mail goes to one wait only, and a mail that names another waiting site is that site's.
const taken = new Set<string>();
const waiting = new Set<string[]>();

/** Wait for the verification mail (polls every 15 s, up to `timeoutMs`). */
export async function waitForVerification(o: ImapOptions, ats: string, since: Date, timeoutMs = 10 * 60_000, extraHosts: string[] = []): Promise<VerifyResult | null> {
  const domains = ATS_DOMAINS[ats];
  if (!domains) throw new Error(`no mail domains known for ${ats}`);
  const client = new ImapFlow({ host: o.host ?? "imap.gmail.com", port: 993, secure: true, auth: { user: o.user, pass: o.pass }, logger: false });
  await client.connect();
  const mine = extraHosts.map((h) => h.toLowerCase()).filter(Boolean);
  waiting.add(mine);
  try {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const lock = await client.getMailboxLock("INBOX", { readOnly: true });
      try {
        const uids = await client.search({ since: new Date(since.getTime() - 60_000) }, { uid: true });
        for (const uid of (uids || []).slice(-20).reverse()) {
          const msg = await client.fetchOne(String(uid), { source: true, internalDate: true }, { uid: true });
          if (!msg || !msg.source) continue;
          const date = new Date(msg.internalDate ?? 0);
          if (date < since) continue;
          const p = await simpleParser(msg.source);
          const r = extractVerification({ from: p.from?.text ?? "", subject: p.subject ?? "", date, text: p.text ?? "", html: typeof p.html === "string" ? p.html : "" }, domains, extraHosts);
          if (!r) continue;
          const key = `${o.user}|${uid}|${date.toISOString()}`;
          if (taken.has(key)) continue;
          const all = [p.from?.text ?? "", p.subject ?? "", p.text ?? "", typeof p.html === "string" ? p.html : ""].join(" ").toLowerCase();
          const others = [...waiting].filter((w) => w !== mine).flat();
          if (others.some((h) => all.includes(h)) && !mine.some((h) => all.includes(h))) continue;
          taken.add(key);
          return r;
        }
      } finally {
        lock.release();
      }
      await new Promise((res) => setTimeout(res, 15_000));
    }
    return null;
  } finally {
    waiting.delete(mine);
    await client.logout().catch(() => {});
  }
}
