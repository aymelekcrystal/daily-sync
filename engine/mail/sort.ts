/**
 * The mail sorting rules alone (no network, no Node): used by the GitHub mail check (watch.ts) and bundled into the
 * Gmail mail sorter (apps-script/, scripts/build-mail-sorter.ts), so both sort a mail exactly alike.
 */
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
  /\b((would|'d|we'd|i'd) (like|love) to (schedule|set up|invite|arrange|speak|chat|talk|connect|meet|move|interview)|(invite|selected|chosen) you (to|for) (an? )?interview|interview you\b|invit(e|ing) you (to|for)|are you (available|free)|(your|some|of your) availability|(what|which) (times?|days?) (work|works|are you)|(select|choose|pick|book|find|reserve) (a|your) (time|slot)|schedul(e|ing) (a|an|your|some|the) (time|call|interview|chat|conversation|meeting|phone|video|session|intro)|phone (screen|interview)|screening (call|interview)|video interview|on-?site interview|interview (invitation|request|confirmation|details|schedule)|(technical|online|skills?|coding|written|take[- ]home) (assessment|test|challenge|exercise|assignment)|take[- ]home|(complete|finish) (the|this|your|an?) (assessment|test|challenge|questionnaire)|next (step|round|stage) (is|will be|would be|in (the|our) (interview|hiring))|mov(e|ed|ing) (you )?(forward|on|ahead) (to|with your|with you|in (the|our))|proceed(ing)? to the next|advanc(e|ed|ing) (you )?to|shortlisted|(extend|make) you an offer|offer letter|(let (us|me) know|share|send|provide|confirm) (us |me )?(your|you're|some|a few)? ?(availability|available times|times that work)|arrange a (suitable |convenient )?(time|call)|still interested in|haven'?t heard back|tried to (reach|get in touch|contact)|get you on the schedule|reply to confirm|invite you to (complete|take|participate))\b|\b(calendly\.com|goodtime\.io|cal\.com\/|savvycal\.com|chilipiper\.com|youcanbook\.me|zcal\.co|calendar\.app\.google|modernloop\.io|hackerrank\.com|codility\.com|codesignal\.com|testgorilla\.com|coderpad\.io|karat\.(com|io)|hirevue\.com|app\.ashbyhq\.com\/[^\s]*schedul)/i;
// calendar invitations and their updates
const CALENDAR = /^\s*((updated )?invitation|accepted|declined|proposed new time|new event)\s*:|invitation from google calendar|\.ics\b/i;
const INTERVIEW_SUBJECT = /\b(interview|phone screen|screening call|next steps?|availability|assessment|schedule (a|some) time|still interested)\b/i;
// a clear no. "Unfortunately" alone is not one ("unfortunately that slot is taken, can you do Tuesday?")
const REJECTION = /\b(not (to )?(move|moving|be moving) forward|(move|moving|moved|proceed|proceeding) forward with (other|another|(the )?candidates)|other candidates|(offered|filled|given) (the|this) (role|position|job) (to|with) (another|other|a different) (candidate|applicant)|(filled|gone) with another (candidate|applicant)|candidates whose (background|experience|qualifications|skills)|decided to pursue|not been selected|position has been filled|no longer under consideration|will not be (moving|proceeding)|won'?t be (moving|proceeding)|regret to inform|not (a|the right) (fit|match) at this time|unable to offer you)\b/i;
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
  const said = `${m.subject}\n${m.text.slice(0, 6000).split(/(?<=[.!?])\s+|\n{2,}/).filter((x) => !CONDITIONAL.test(x)).join("\n")}`;
  const invite = INVITE.test(said);
  if (VERIFY.test(t) && !invite) return "verification";
  if (BULK.test(m.from ?? "")) return "other";
  if (LIST_FOOTER.test(m.text) && LIST_MARK.test(m.text)) return "other"; // newsletters and job-board digests
  if (REJECTION.test(t)) return "rejection";
  const hers = /\b(your (application|candidacy)|you applied|you('ve| have) applied|your interest in)\b/i.test(t);
  if (!hers && (PITCH.test(m.subject) || (t.match(PITCH_BODY) ?? []).length >= 3)) return "other";
  if (invite) return "interview";
  if (SOFT_NO.test(t)) return "rejection";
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
  return /^\s*re:/i.test(m.subject) || /\b(your (application|resume|candidacy|background|profile|experience)|you applied|the (position|role)|hiring (team|manager)|recruit(er|ing))\b/i.test(t);
}

/** Short Slack text for #interviews. */
export function interviewText(m: Mail): string {
  const snippet = m.text.replace(/\s+/g, " ").trim().slice(0, 400);
  const open = m.link ? `<${m.link}|:envelope_with_arrow: Open in Gmail to reply>` : "Open it in the application Gmail to reply.";
  return `:calendar: *${m.subject.replace(/[<>&]/g, "")}*${m.spam ? " _(this mail was in Spam)_" : ""}\nFrom: ${m.from.replace(/[<>&]/g, "")}\n> ${snippet.replace(/[<>&]/g, "")}\n${open}`;
}
