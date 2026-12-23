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

import { gmailLink, type Mail } from "./sort.js";

export { bulkSender, classify, gmailLink, interviewText, maybePersonal, sharedSender, type Mail, type MailKind } from "./sort.js";

interface WatchState {
  lastUid: number;
  /** Same for the Spam folder (only invitations found there are shown). */
  lastSpamUid?: number;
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
    const read = async (box: string, last: number, spam: boolean): Promise<number> => {
      const lock = await client.getMailboxLock(box, { readOnly: true });
      try {
        let uids = (await client.search(last ? { uid: `${last + 1}:*` } : { since: new Date(Date.now() - 2 * 86400_000) }, { uid: true })) || [];
        uids = uids.filter((u) => u > last).slice(0, max); // oldest first; the rest next run
        for (const uid of uids) {
          const msg = await client.fetchOne(String(uid), { source: true, internalDate: true, threadId: true }, { uid: true });
          if (!msg || !msg.source) continue;
          const p = await simpleParser(msg.source);
          out.push({ uid, from: p.from?.text ?? "", subject: p.subject ?? "", date: new Date(msg.internalDate ?? 0), text: p.text ?? "", thread: msg.threadId, link: gmailLink(o.user, msg.threadId, p.messageId), ...(spam ? { spam } : {}) });
          last = Math.max(last, uid);
        }
      } finally {
        lock.release();
      }
      return last;
    };
    st.lastUid = await read("INBOX", st.lastUid, false);
    // an invitation that Gmail put in Spam must not be lost: the Spam folder is read too (found by its role, the
    // name differs by language); a failure here never stops the inbox check
    try {
      const junk = (await client.list()).find((b) => b.specialUse === "\\Junk");
      if (junk) st.lastSpamUid = await read(junk.path, st.lastSpamUid ?? 0, true);
    } catch {
      /* no Spam folder or not readable */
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
