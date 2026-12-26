/**
 * The application Gmail -> #interviews (design 7): interview invites and next steps from recruiters are posted
 * with a link that opens the mail in Gmail; later mail from a person who already invited her (not a shared
 * career-system address) counts too.
 * Rejections, confirmations, newsletters and recruiters offering other roles are only counted.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import { bulkSender, classify, interviewText, maybePersonal, sharedSender, type Mail, type MailKind } from "../mail/watch.js";
import type { Slack } from "../slack/client.js";
import { confirmByMail, type Waiting } from "./mailconfirm.js";

const addr = (from: string) => (/[\w.+-]+@[\w.-]+/.exec(from)?.[0] ?? "").toLowerCase();
const readSet = (file: string) => new Set<string>(existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as string[]) : []);

/** Second look at a mail the rules could not place: true = a next step in one of her applications. */
export type MailJudge = (m: Mail) => Promise<boolean>;

// What is remembered about a mail goes into the state files, which are pushed with every run: never who wrote or
// what about, only a fingerprint (the run log already kept to that; these two files did not).
const sha = (x: string) => createHash("sha256").update(x).digest("hex");
const HEX = /^[0-9a-f]{64}$/;
const postId = (m: Mail) => sha(`${m.date.toISOString()}|${addr(m.from)}|${m.subject}`.slice(0, 300));
const who = (m: Mail) => sha(addr(m.from));
/** A stored list in today's form: entries written in plain text by an older version become fingerprints. */
const hashed = (xs: Iterable<string>, keep: (plain: string) => boolean = () => true) => new Set([...xs].filter(Boolean).filter((x) => HEX.test(x) || keep(x)).map((x) => (HEX.test(x) ? x : sha(x))));

/**
 * Sort the mails; post the interview ones not posted before. Without Slack it only lists what it would post.
 * `judge` (the quick model, at most `maxJudged` mails per run) looks at personal-looking mail the rules left as
 * "other"; without it such mail is only counted as "unsure" in the log.
 */
export async function mailStep(cfg: Config, mails: Mail[], slack?: Slack, list = false, judge?: MailJudge, maxJudged = 12, waiting: Waiting[] = [], unsureUids: number[] = []): Promise<Record<string, number>> {
  const state = join(cfg.profileDir, "state");
  const sendersFile = join(state, "interview-senders.json");
  const postedFile = join(state, "interview-posted.json");
  // only a person's own address counts: a career system's shared no-reply address writes for every company
  const senders = hashed(readSet(sendersFile), (a) => !sharedSender(a) && !bulkSender(a));
  const posted = hashed(readSet(postedFile));
  const threadsFile = join(state, "interview-threads.json");
  const threads = readSet(threadsFile);
  let judged = 0;
  // mail the model already judged as "not a step forward": not asked about again when the same mail is read once more
  const judgedFile = join(state, "mail-judged.json");
  const notForward = readSet(judgedFile);
  const mid = (m: Mail) => `${m.thread ?? ""}:${m.uid}:${m.date.getTime()}`;
  const kinds: Record<string, number> = {};
  const got: Mail[] = [];
  const save = () => {
    writeFileSync(sendersFile, JSON.stringify([...senders].filter(Boolean)) + "\n");
    writeFileSync(postedFile, JSON.stringify([...posted]) + "\n");
    writeFileSync(threadsFile, JSON.stringify([...threads].slice(-500)) + "\n");
    writeFileSync(judgedFile, JSON.stringify([...notForward].slice(-2000)) + "\n");
  };
  for (const m of mails.sort((a, b) => a.date.getTime() - b.date.getTime())) {
    let k: MailKind = classify(m);
    // later mail in a conversation that held an invitation, or from a person who invited her: shown too
    if ((k === "other" || k === "received" || k === "maybe") && !m.spam && !bulkSender(m.from) && ((m.thread && threads.has(m.thread)) || senders.has(who(m)))) k = "interview";
    if ((k === "maybe" || (k === "other" && maybePersonal(m))) && !m.spam && !bulkSender(m.from)) {
      if (notForward.has(mid(m))) kinds.notForward = (kinds.notForward ?? 0) + 1;
      else if (judge && judged < maxJudged) {
        judged++;
        // her rule (2026-12-13): only mail that moves an application forward; a model error shows nothing now and
        // the mail is asked about again next time
        const v = await judge(m).then((x) => (x ? "yes" : "no"), () => "error");
        if (v === "yes") k = "interview";
        else if (v === "no") { notForward.add(mid(m)); kinds.notForward = (kinds.notForward ?? 0) + 1; }
        else { kinds.unsure = (kinds.unsure ?? 0) + 1; unsureUids.push(m.uid); }
      } else { kinds.unsure = (kinds.unsure ?? 0) + 1; unsureUids.push(m.uid); }
    }
    if (k === "maybe") k = "other";
    kinds[k] = (kinds[k] ?? 0) + 1;
    // the run log can be public: the kind and the day, never who wrote or what about
    if (list) console.log(`mail ${k.padEnd(12)} ${m.date.toISOString().slice(0, 10)}`);
    if (k === "received" && !m.spam) got.push(m);
    if (k !== "interview") continue;
    if (!m.spam && !sharedSender(m.from) && !bulkSender(m.from)) senders.add(who(m));
    if (m.thread && !m.spam) threads.add(m.thread);
    const id = postId(m);
    if (slack && cfg.profile.slack && !posted.has(id)) {
      await slack.post(cfg.profile.slack.interviews, interviewText(m));
      posted.add(id);
      save(); // a later failure must not post this one again
    }
  }
  if (slack) save();
  // a company's "we received it" settles a send whose page showed no confirmation
  if (slack && waiting.length) { const n = confirmByMail(state, got, waiting).length; if (n) kinds.confirmed = n; }
  log.info("mail", { total: mails.length, ...kinds });
  return kinds;
}

/**
 * Her ask (2026-12-13): #interviews holds only mail that moves an application forward. Mail posted earlier is sorted
 * again with the current rules; posts that do not pass are deleted from the channel, and the senders / conversations
 * learned from them are forgotten (so their later mail is not shown either).
 */
export async function mailCleanStep(cfg: Config, mails: Mail[], slack: Slack, judge?: MailJudge): Promise<{ kept: number; removed: number }> {
  const state = join(cfg.profileDir, "state");
  const postedFile = join(state, "interview-posted.json");
  const posted = hashed(readSet(postedFile));
  const keep: Mail[] = [];
  const wrong: Mail[] = [];
  for (const m of mails) {
    const id = postId(m);
    if (!posted.has(id)) continue;
    let k: MailKind = classify(m);
    if (k === "maybe" || (k === "other" && maybePersonal(m))) k = judge && (await judge(m).catch(() => false)) ? "interview" : "other";
    // a career system's no-reply address may carry a real invitation: the sorting decides, not the sender
    (k === "interview" ? keep : wrong).push(m);
    if (k !== "interview") posted.delete(id);
  }
  const channel = cfg.profile.slack!.interviews;
  const history = await slack.history(channel, String(Math.floor(Date.parse("2026-11-25T00:00:00Z") / 1000)));
  let removed = 0;
  for (const m of wrong) {
    const head = `*${m.subject.replace(/[<>&]/g, "")}*`;
    for (const h of history.filter((x) => (x.bot_id || !x.user) && (x.text ?? "").includes(head))) {
      await slack.removeThread(channel, h.ts).catch((e) => log.warn("mail clean: could not delete", { error: String(e).slice(0, 100) }));
      removed++;
    }
    log.info("mail clean: removed one"); // the log can be public: no sender, no subject
  }
  writeFileSync(postedFile, JSON.stringify([...posted]) + "\n");
  writeFileSync(join(state, "interview-senders.json"), JSON.stringify([...new Set(keep.filter((m) => !m.spam && !sharedSender(m.from) && !bulkSender(m.from)).map((m) => who(m)))]) + "\n");
  // remembered conversations stay; only those of the posts just deleted go
  const threadsFile = join(state, "interview-threads.json");
  let known: string[] = [];
  try { known = JSON.parse(readFileSync(threadsFile, "utf8")) as string[]; } catch { /* none yet */ }
  const gone = new Set(wrong.filter((m) => m.thread).map((m) => m.thread!));
  writeFileSync(threadsFile, JSON.stringify([...new Set([...known.filter((t) => !gone.has(t)), ...keep.filter((m) => m.thread && !m.spam).map((m) => m.thread!)])]) + "\n");
  log.info("mail clean", { kept: keep.length, removed });
  return { kept: keep.length, removed };
}
