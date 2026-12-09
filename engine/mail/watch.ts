/**
 * Gmail watcher (design 1 step 6, design 7): new mail in the application inbox is sorted in code; interview
 * invites and their follow-ups go to #interviews, rejections are only counted. Read only: nothing is deleted,
 * marked or sent. Mail that code cannot sort can be asked to a free model with sender, subject and a short
 * snippet only (never the whole mail).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import type { ImapOptions } from "./verify.js";

export type MailKind = "interview" | "rejection" | "received" | "verification" | "other";

export interface Mail {
  uid: number;
  from: string;
  subject: string;
  date: Date;
  text: string;
  /** Opens this conversation in Gmail (in the application account), so she can reply from Slack in one click. */
  link?: string;
}

/** Gmail web link: the conversation by its Gmail thread id, else a search for the mail's Message-ID. */
export function gmailLink(user: string, threadId?: string, messageId?: string): string | undefined {
  const base = `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(user)}`;
  if (threadId && /^\d+$/.test(threadId)) return `${base}#all/${BigInt(threadId).toString(16)}`;
  if (messageId) return `${base}#search/${encodeURIComponent(`rfc822msgid:${messageId.replace(/^<|>$/g, "")}`)}`;
  return undefined;
}

const INTERVIEW = /\b(interview|phone screen|screening call|schedule (a|some) time|availability for a (call|chat)|next steps?|move forward with your (application|candidacy)|speak with you|chat with you|calendly\.com|goodtime\.io|meet with (our|the) (team|hiring manager)|technical assessment|take[- ]home|coding (challenge|assessment))\b/i;
const REJECTION = /\b(not (to )?(move|moving) forward|other candidates|unfortunately|decided to pursue|not been selected|position has been filled|no longer under consideration|will not be moving|regret to inform)\b/i;
const RECEIVED = /\b(thank(s| you) for (applying|your application|your interest|submitting)|application\b.{0,60}\b(has been|was|is) (received|submitted)|application (has been )?received|we('ve| have) received your application|we received your application)\b/i;
// words that only a real invitation uses ("next steps" alone also appears in confirmations and newsletters)
const STRONG = /\b(interview|phone screen|screening call|schedule (a|some) time|availability|calendly\.com|goodtime\.io|meet with (our|the) (team|hiring manager)|technical assessment|take[- ]home|coding (challenge|assessment)|move forward with your (application|candidacy))\b/i;
// newsletters, job alerts and social updates: never interview mail
const BULK = /@([\w-]+\.)*(linkedin\.com|careerswift\.\w+|indeed\.com|glassdoor\.com|ziprecruiter\.com|medium\.com|substack\.com|dice\.com|monster\.com|wellfound\.com|jobright\.ai|simplify\.jobs)\b|\b(newsletter|digest|job alert|careerswift|contractjobs)\b/i;
// recruiters offering a role (not a step in one of her applications): not interview mail
const PITCH = /\b(open role|full ?time position|contract position|job opportunity|new opportunity|is shared with you|job (opening|requirement)|requirement for|immediate (need|hire)|urgent(ly)? hiring)\b|\|\|/i;
const VERIFY = /\b(verify your (email|account)|verification code|confirm your (email|account)|one[- ]time (code|passcode)|activate your account)\b/i;

/** Rejection wins over "next steps" words that rejections also use; received confirmations are not interviews. */
export function classify(m: Pick<Mail, "subject" | "text"> & { from?: string }): MailKind {
  const t = `${m.subject}\n${m.text.slice(0, 4000)}`;
  if (VERIFY.test(t)) return "verification";
  if (BULK.test(m.from ?? "")) return "other";
  if (REJECTION.test(t)) return "rejection";
  if (RECEIVED.test(t) && !/\binterview\b/i.test(m.subject)) return "received";
  if (PITCH.test(m.subject) && !/\byour (application|candidacy)\b/i.test(t)) return "other";
  if (STRONG.test(t) || (INTERVIEW.test(m.subject) && !RECEIVED.test(t))) return "interview";
  return "other";
}

/** Short Slack text for #interviews. */
export function interviewText(m: Mail): string {
  const snippet = m.text.replace(/\s+/g, " ").trim().slice(0, 400);
  const open = m.link ? `<${m.link}|:envelope_with_arrow: Open in Gmail to reply>` : "Open it in the application Gmail to reply.";
  return `:calendar: *${m.subject.replace(/[<>&]/g, "")}*\nFrom: ${m.from.replace(/[<>&]/g, "")}\n> ${snippet.replace(/[<>&]/g, "")}\n${open}`;
}

interface WatchState {
  lastUid: number;
}

/** New mail since the last run. The position moves only when the caller calls save() after handling them, so a
 *  run that fails half way reads the same mails again (already posted ones are remembered by id). */
export async function newMail(o: ImapOptions, stateDir: string, max = 300): Promise<{ mails: Mail[]; save: () => void }> {
  const file = join(stateDir, "mail.json");
  const st: WatchState = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as WatchState) : { lastUid: 0 };
  const client = new ImapFlow({ host: o.host ?? "imap.gmail.com", port: 993, secure: true, auth: { user: o.user, pass: o.pass }, logger: false });
  await client.connect();
  const out: Mail[] = [];
  try {
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      let uids = (await client.search(st.lastUid ? { uid: `${st.lastUid + 1}:*` } : { since: new Date(Date.now() - 2 * 86400_000) }, { uid: true })) || [];
      uids = uids.filter((u) => u > st.lastUid).slice(0, max); // oldest first; the rest next run
      for (const uid of uids) {
        const msg = await client.fetchOne(String(uid), { source: true, internalDate: true, threadId: true }, { uid: true });
        if (!msg || !msg.source) continue;
        const p = await simpleParser(msg.source);
        out.push({ uid, from: p.from?.text ?? "", subject: p.subject ?? "", date: new Date(msg.internalDate ?? 0), text: p.text ?? "", link: gmailLink(o.user, msg.threadId, p.messageId) });
        st.lastUid = Math.max(st.lastUid, uid);
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
  return { mails: out, save: () => writeFileSync(file, JSON.stringify(st) + "\n") };
}

/** Every mail in the inbox since a date (read only, does not move the watcher's position). */
export async function mailSince(o: ImapOptions, since: Date, max = 800): Promise<Mail[]> {
  const client = new ImapFlow({ host: o.host ?? "imap.gmail.com", port: 993, secure: true, auth: { user: o.user, pass: o.pass }, logger: false });
  await client.connect();
  const out: Mail[] = [];
  try {
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      const uids = ((await client.search({ since }, { uid: true })) || []).slice(-max);
      for (const uid of uids) {
        const msg = await client.fetchOne(String(uid), { source: true, internalDate: true, threadId: true }, { uid: true });
        if (!msg || !msg.source) continue;
        const p = await simpleParser(msg.source);
        out.push({ uid, from: p.from?.text ?? "", subject: p.subject ?? "", date: new Date(msg.internalDate ?? 0), text: p.text ?? "", link: gmailLink(o.user, msg.threadId, p.messageId) });
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
  return out;
}
