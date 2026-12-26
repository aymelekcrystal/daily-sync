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

/** maybe: only the text mentions an interview (no invitation, no interview subject): the model decides, else not shown. */
export type MailKind = "interview" | "maybe" | "rejection" | "received" | "verification" | "other";

export interface Mail {
  uid: number;
  from: string;
  subject: string;
  date: Date;
  text: string;
  /** Gmail conversation id: later mail in a conversation that was an invitation is shown too. */
  thread?: string;
  /** Found in the Spam folder. */
  spam?: boolean;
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

// an invitation asks her to do something: pick a time, answer, take a test
const INVITE =
  /\b((would|'d|we'd|i'd) (like|love) to (schedule|set up|invite|arrange|speak|chat|talk|connect|meet|move|interview)|(invite|selected|chosen) you (to|for) (an? )?interview|interview you\b|invit(e|ing) you (to|for)|are you (available|free)|(your|some|of your) availability|(what|which) (times?|days?) (work|works|are you)|(select|choose|pick|book|find|reserve) (a|your) (time|slot)|schedul(e|ing) (a|an|your|some|the) (time|call|interview|chat|conversation|meeting|phone|video|session|intro)|phone (screen|interview)|screening (call|interview)|video interview|on-?site interview|interview (invitation|request|confirmation|details|schedule)|(technical|online|skills?|coding|written|take[- ]home) (assessment|test|challenge|exercise|assignment)|take[- ]home|(complete|finish) (the|this|your|an?) (assessment|test|challenge|questionnaire)|next (step|round|stage) (is|will be|would be|in (the|our) (interview|hiring))|mov(e|ed|ing) (you )?(forward|on|ahead) (to|with your|with you|in (the|our))|proceed(ing)? to the next|advanc(e|ed|ing) (you )?to|shortlisted|(extend|make) you an offer|offer letter|(let (us|me) know|share|send|provide|confirm) (us |me )?(your|you're|some|a few)? ?(availability|available times|times that work)|arrange a (suitable |convenient )?(time|call)|still interested in|haven'?t heard back|tried to (reach|get in touch|contact)|get you on the schedule|reply to confirm|invite you to (complete|take|participate)|do you have (some |any )?(time|\d+ (minutes|mins?))|(book|grab|find|put) (some |a |\d+ (minutes|mins?) )?(time )?(with me|on my calendar|in my calendar)|book (some )?time|(good|best) time (to|for) (talk|chat|connect|speak|meet|a call)|when (would|could|can) (you|we) (come in|talk|chat|meet|speak|connect)|(wants?|would like|love) to meet (with )?you|selected for the next (round|stage|step)|passed (round|the (first|second|phone|technical|initial))|(technical|phone|recruiter|intro) screen|does (monday|tuesday|wednesday|thursday|friday|tomorrow|next week)[^.?!]{0,25}\bwork)\b|\b(calendly\.com|meetings\.hubspot\.com|calendar\.google\.com\/calendar\/(appointments|u\/\d\/appointments)|goodtime\.io|cal\.com\/|savvycal\.com|chilipiper\.com|youcanbook\.me|zcal\.co|calendar\.app\.google|modernloop\.io|hackerrank\.com|codility\.com|codesignal\.com|testgorilla\.com|coderpad\.io|karat\.(com|io)|hirevue\.com|app\.ashbyhq\.com\/[^\s]*schedul)/i;
// calendar invitations and their updates
const CALENDAR = /^\s*((updated )?invitation|accepted|declined|proposed new time|new event)\s*:|invitation from google calendar|\.ics\b/i;
const INTERVIEW_SUBJECT = /\b(interview|phone screen|screening call|next steps?|availability|assessment|schedule (a|some) time|still interested)\b/i;
// a clear no. "Unfortunately" alone is not one ("unfortunately that slot is taken, can you do Tuesday?")
const REJECTION = /\b(not (to )?(move|moving|be moving) forward|(move|moving|moved|proceed|proceeding) forward with (other|another|(the )?candidates)|(with|pursue|pursuing|selected|chosen|chose|hired?) (an)?other candidates?|candidates whose (background|experience|qualifications|skills)[^.!?]{0,60}\b(more closely|closer|better|best)\b|decided to pursue (other|another|different|candidates)|(not able|unable) to offer you|(role|position|requisition|opening) (has been|was|is being|is) (put )?on hold|closing the (requisition|role|position)|(go|gone|going|went) with (someone|another|a different)|not been selected|position has been filled|no longer under consideration|will not be (moving|proceeding)|won'?t be (moving|proceeding)|regret to inform|not (a|the right) (fit|match) at this time|unable to offer you|(unable|not able|cannot|can'?t|can not|won'?t be able|chosen not|decided not|elected not|not going|not be able) to (move|advance|proceed|progress|continue)|not (to )?(advance|progress|proceed|continue) (you|with you|with your|your)|not (advancing|progressing|proceeding|continuing) (you|with you|with your|your)|(cannot|can'?t|can not|will not|won'?t) (move|advance|proceed|progress|continue)( you)?( forward)?(?! (forward )?(until|unless|without))( with| to|\.|,|$))/i;
const SOFT_NO = /\bunfortunately\b/i;
const RECEIVED = /\b(thank(s| you) for (applying|your application|your interest|submitting)|application\b.{0,60}\b(has been|was|is) (received|submitted)|application (has been )?received|we('ve| have) received your application|we received your application)\b/i;
// newsletters, job alerts and social updates: never interview mail
const BULK = /@([\w-]+\.)*(deeplearning\.ai|himalayas\.app|aiapply\w*\.com|linkedin\.com|careerswift\.\w+|indeed\.com|glassdoor\.com|ziprecruiter\.com|medium\.com|substack\.com|dice\.com|monster\.com|wellfound\.com|jobright\.ai|simplify\.jobs)\b|\b(newsletter|digest|job alert|careerswift|contractjobs)\b/i;
// recruiters offering a role (not a step in one of her applications): not interview mail
const PITCH = /\b((excellent|great|exciting|immediate|urgent|hot) (job )?opportunity|opportunity for the position|w-?2|c2c|open role|full ?time position|contract position|job opportunity|new opportunity|is shared with you|job (opening|requirement)|requirement for|immediate (need|hire)|urgent(ly)? hiring)\b|\|\|/i;
const VERIFY = /\b(verify your (email|account)|verification code|confirm your (email|account)|one[- ]time (code|passcode)|activate your account)\b/i;
// promises that depend on a review that has not happened ("if your background matches ..."); a request that
// starts with "if you are still interested, send your availability" is NOT one of these
const CONDITIONAL = /\b(if your (qualifications?|background|profile|experience|skills?|application|resume)|if (you are|you're) (selected|chosen|shortlisted|a (good |strong |potential )?(fit|match))|if (we|there is|there's|it is|it's)\b|should (you|your|we) (be|meet|match|qualif)|in the event|once (we|our)|after (we|our) (review|team)|(qualified|selected|shortlisted|successful) (candidates|applicants)|candidates (who|whose|that)|only (those|candidates|applicants)|typically|usually|our (interview|hiring) process)/i;
// a staffing recruiter's mail carries a job description, not an answer about her application
const PITCH_BODY = /\b(job title|position|role|duration|location|client|rate|visa|work authorization|experience)\s*:|\b(w-?2|c2c|corp[- ]to[- ]corp|1099)\b|(share|send) (me )?(your|an) updated resume|\b(direct|implementation) client\b/gi;
const AUTOMATED = /\b(no-?reply|do-?not-?reply|donotreply|notifications?|mailer|alerts?|updates?|news|info|support|hello|team|jobs|careers|talent|recruiting|hr)@/i;

/**
 * Sorting leans toward showing her a mail: a missed invitation costs far more than one extra message.
 * An invitation is posted even inside a "thank you for applying" mail; only a clear no beats it.
 */
// a mailing list footer: unsubscribe plus a second list marker (a recruiter's "unsubscribe" line alone is not one)
const LIST_FOOTER = /\bunsubscribe\b/i;
const LIST_MARK = /\b(view (it |this (email |message )?)?in (your |a )?browser|(manage|update|change) (your )?(email |subscription |notification )?(preferences|settings|subscriptions)|email preferences|you('re| are) receiving this|you (received|are getting) this (email|message) because|sent to you because you (signed up|subscribed))\b/i;

/** Shared sender addresses of career systems ("no-reply@ashbyhq.com" writes for every company): not a person. */
/** Newsletters, job boards and no-reply addresses: their later mail never counts as a conversation with her. */
export function bulkSender(from: string): boolean {
  return BULK.test(from) || AUTOMATED.test(from);
}

export function sharedSender(from: string): boolean {
  return AUTOMATED.test(from) || /@([\w-]+\.)*(ashbyhq|greenhouse|lever|applytojob|myworkday|workday|icims|smartrecruiters|bamboohr|oracle|taleo|jobvite|workable|breezy|recruitee|rippling|paylocity|paycom|successfactors|ultipro|ukg|adp|pinpoint|teamtailor|gem)\.(com|io|co|email|hr)\b/i.test(from);
}

export function classify(m: Pick<Mail, "subject" | "text"> & { from?: string }): MailKind {
  // curly apostrophes ("won’t be moving forward") read like straight ones
  m = { ...m, subject: m.subject.replace(/[\u2018\u2019\u02BC]/g, "'"), text: m.text.replace(/[\u2018\u2019\u02BC]/g, "'") };
  const t = `${m.subject}\n${m.text.slice(0, 6000)}`;
  if (CALENDAR.test(m.subject) && !BULK.test(m.from ?? "")) return "interview";
  // "if your background matches, we will contact you to schedule an interview" promises nothing: such
  // sentences are left out before looking for an invitation
  // the polite end of a "no" asks for nothing now ("we would love to connect in the future", "if you're still
  // interested, explore our career page")
  const LATER = /\b(in the future|future (opportunit|opening|role|position)\w*|down the (road|line)|(stay|keep) in touch|careers? (page|site|portal)|(other|new|open) (opportunit|opening|role|position)\w* (on|at|that)|explore (other |our )?(opportunit|opening|role)\w*|apply (again|for other))\b/i;
  const GENERAL = /\b(typically|usually|our (interview|hiring) process)\b/i;
  const sentences = m.text.slice(0, 6000).split(/(?<=[.!?])\s+|\n{2,}/);
  const said = `${m.subject}\n${sentences
    .flatMap((x) => (GENERAL.test(x) && !CONDITIONAL.test(x.replace(new RegExp(GENERAL.source, "gi"), "")) ? x.split(/\s*[:;]\s+|\s+[-–—]\s+/).filter((c) => !GENERAL.test(c)) : [x]))
    .filter((x) => !CONDITIONAL.test(x))
    .join("\n")}`;
  // a "no" in one sentence and a request in another ("not moving forward with the Senior role ... are you available
  // Thursday for the other one?"): what she is asked counts, read without the sentences that say no
  const firm = `${/\b(interview|phone screen|next steps?|availability|schedule)\b/i.test(m.subject) && !REJECTION.test(m.subject) ? m.subject : ""}\n${said.split("\n").slice(1).join("\n").split(/(?<=[.!?])\s+|\n+/).flatMap((x) => (REJECTION.test(x) ? x.split(/,?\s+\b(but|however|though|instead)\b,?\s+/i).filter((c) => !REJECTION.test(c)) : [x])).filter((x) => !LATER.test(x)).join("\n")}`;
  const invite = INVITE.test(said) && (!REJECTION.test(t) || INVITE.test(firm));
  if (VERIFY.test(t) && !invite) return "verification";
  // an invitation that also carries a "no" phrase is shown to her: missing one costs more than one extra message
  if (invite && REJECTION.test(t) && /\b(schedule|available|availability|pick a time|select a time|phone screen|call|interview)\b/i.test(said) && !/\b(unfortunately|regret|not (to )?(move|moving|be moving) forward|other candidates)\b/i.test(t)) return "interview";
  // a system mail that sets up an interview or a test is one, whatever sender or footer it has
  if (/\b(schedule|select a time for|book|confirm) your (interview|phone screen|call)\b|\b(interview|assessment|next steps?)\b/i.test(m.subject) && invite && !REJECTION.test(t)) return "interview";
  // a recruiter's own message relayed by a job site, or a test platform's invitation, is not a digest
  const relayed = /\b(inmail|hit-reply|messages-noreply|messaging-digest-noreply)\b|@([\w-]+\.)*(hackerrank\.com|codility\.com|codesignal\.com|testgorilla\.com|hirevue\.com|coderpad\.io|karat\.(com|io))\b/i.test(m.from ?? "");
  const tested = /\binvited you to (take|attempt|complete|do) (a|an|the|your|our)?\s*([\w-]+\s+){0,3}(test|assessment|challenge|interview)\b/i.test(t);
  if (relayed && (invite || tested) && !REJECTION.test(t)) return "interview";
  if (BULK.test(m.from ?? "")) return "other";
  // newsletters and job-board digests (not a company's own mail that invites her to an interview and has such a footer)
  if (LIST_FOOTER.test(m.text) && LIST_MARK.test(m.text)) return invite && /\b(invite you (to|for) (an? |the )?(interview|phone screen|screening|call|conversation)|interview with (the|our|your))\b/i.test(said) && !REJECTION.test(t) ? "interview" : "other";
  // a subject that says the interview is set is one, whatever lines ("Position:", "Location:") the body lists
  if (/\binterview (confirmation|confirmed|scheduled|invitation|invite|details|reminder)\b/i.test(m.subject) && !REJECTION.test(t)) return "interview";
  if (REJECTION.test(t)) return invite && !BULK.test(m.from ?? "") ? "interview" : "rejection";
  const hers = /\b(your (application|candidacy)|you applied|you('ve| have) applied|your interest in)\b/i.test(t);
  if (!hers && (PITCH.test(m.subject) || (t.match(PITCH_BODY) ?? []).length >= 3)) return "other";
  if (invite) return "interview";
  // "unfortunately" alone is no rejection when the mail asks her for a call or a time
  if (SOFT_NO.test(t) && /\b((can|could) you (do|make|join|meet|hop)\b[^.?!]{0,40}\b(call|chat|meeting|zoom|interview|phone)|would you be (open|available|free)|are you (available|free|open)|(want|like|love) to (talk|speak|chat|meet) with you|what times? (work|suit)s?)\b/i.test(said)) return "interview";
  // ("Unfortunately I missed your call. Could you call me back?", "unfortunately Monday is out, I will send a
  // calendar invite for Wednesday"): a mail that asks her something or sets a time is looked at again, not counted as a no
  if (SOFT_NO.test(t) && (/\?/.test(said) || /\b(call (me|us) back|calendar invite|reschedul\w+|new time|another time|instead)\b/i.test(said) || INTERVIEW_SUBJECT.test(m.subject))) return "maybe";
  if (SOFT_NO.test(t)) return "rejection";
  // a person's "thanks for applying" that goes on with a question or a link to pick a time is not just a receipt
  if (RECEIVED.test(t) && !/\binterview\b/i.test(m.subject) && !bulkSender(m.from ?? "") && (/\?/.test(said.split("\n").slice(1).join(" ")) || /\b(congratulations|good news|call me|give me a call|reach me at|let'?s (talk|chat|connect|set up))\b/i.test(said))) return "maybe";
  if (RECEIVED.test(t) && !/\binterview\b/i.test(m.subject)) return "received";
  if (INTERVIEW_SUBJECT.test(m.subject)) return "interview";
  // her rule (2026-12-13): only mail that moves an application forward; a mention of interviews alone is not one
  if (/\binterview(s|ing|ed)?\b/i.test(said)) return "maybe";
  return "other";
}

/**
 * Mail the rules could not place that a person may have written to her about an application: worth a second
 * look by the model (sender, subject and the start of the text only).
 */
export function maybePersonal(m: Pick<Mail, "subject" | "text" | "from">): boolean {
  if (BULK.test(m.from) || AUTOMATED.test(m.from) || PITCH.test(m.subject)) return false;
  const t = `${m.subject}\n${m.text.slice(0, 3000)}`;
  if (/^\s*re:/i.test(m.subject) || /\b(your (application|resume|candidacy|background|profile|experience)|you applied|the (position|role)|hiring (team|manager)|recruit(er|ing))\b/i.test(t)) return true;
  // a short note from a person ("Good news - the team wants to meet you", "Does Thursday at 10 work?", "You passed
  // round one, congratulations!"): too short and too plain for the rules, so the model looks
  return m.text.trim().length < 1500 && /\b(congratulations|good news|next round|round (one|two|three|\d)|the team|meet you|screen|interview\w*|call|chat|(mon|tues|wednes|thurs|fri)day)\b/i.test(t);
}

/** Short Slack text for #interviews. */
export function interviewText(m: Mail): string {
  const snippet = m.text.replace(/\s+/g, " ").trim().slice(0, 400);
  const open = m.link ? `<${m.link}|:envelope_with_arrow: Open in Gmail to reply>` : "Open it in the application Gmail to reply.";
  return `:calendar: *${m.subject.replace(/[<>&]/g, "")}*${m.spam ? " _(this mail was in Spam)_" : ""}\nFrom: ${m.from.replace(/[<>&]/g, "")}\n> ${snippet.replace(/[<>&]/g, "")}\n${open}`;
}

interface WatchState {
  lastUid: number;
  /** Same for the Spam folder (only invitations found there are shown). */
  lastSpamUid?: number;
  /** Inbox mails the rules could not place while no model could be asked: read again next time (newest 50). */
  again?: number[];
}

/** New mail since the last run. The position moves only when the caller calls save() after handling them, so a
 *  run that fails half way reads the same mails again (already posted ones are remembered by id). */
export async function newMail(o: ImapOptions, stateDir: string, max = 300): Promise<{ mails: Mail[]; save: (again?: number[]) => void }> {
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
        // mails kept for a second look come first; the position itself always moves on (one mail that could not be
        // judged held it, and after 300 newer mails nothing new was read at all)
        const top = uids.length ? uids[uids.length - 1]! : last;
        if (!spam) uids = [...(st.again ?? []).filter((u) => u <= last), ...uids];
        for (const uid of uids) {
          const msg = await client.fetchOne(String(uid), { source: true, internalDate: true, threadId: true }, { uid: true });
          if (!msg || !msg.source) continue;
          const p = await simpleParser(msg.source);
          out.push({ uid, from: p.from?.text ?? "", subject: p.subject ?? "", date: new Date(msg.internalDate ?? 0), text: p.text ?? "", thread: msg.threadId, link: gmailLink(o.user, msg.threadId, p.messageId), ...(spam ? { spam } : {}) });
        }
        last = Math.max(last, top);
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
  return { mails: out, save: (again: number[] = []) => writeFileSync(file, JSON.stringify({ ...st, again: [...new Set(again)].sort((a, b) => a - b).slice(-50) }) + "\n") };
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
        out.push({ uid, from: p.from?.text ?? "", subject: p.subject ?? "", date: new Date(msg.internalDate ?? 0), text: p.text ?? "", thread: msg.threadId, link: gmailLink(o.user, msg.threadId, p.messageId) });
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
  return out;
}
