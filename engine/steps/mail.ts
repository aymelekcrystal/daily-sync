/**
 * The application Gmail -> #interviews (design 7): interview invites and next steps from recruiters are posted
 * with a link that opens the mail in Gmail; later mail from a person who already invited her (not a shared
 * career-system address) counts too.
 * Rejections, confirmations, newsletters and recruiters offering other roles are only counted.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import { classify, interviewText, maybePersonal, sharedSender, type Mail } from "../mail/watch.js";
import type { Slack } from "../slack/client.js";

const addr = (from: string) => (/[\w.+-]+@[\w.-]+/.exec(from)?.[0] ?? "").toLowerCase();
const readSet = (file: string) => new Set<string>(existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as string[]) : []);

/** Second look at a mail the rules could not place: true = a next step in one of her applications. */
export type MailJudge = (m: Mail) => Promise<boolean>;

/**
 * Sort the mails; post the interview ones not posted before. Without Slack it only lists what it would post.
 * `judge` (the quick model, at most `maxJudged` mails per run) looks at personal-looking mail the rules left as
 * "other"; without it such mail is only counted as "unsure" in the log.
 */
export async function mailStep(cfg: Config, mails: Mail[], slack?: Slack, list = false, judge?: MailJudge, maxJudged = 12): Promise<Record<string, number>> {
  const state = join(cfg.profileDir, "state");
  const sendersFile = join(state, "interview-senders.json");
  const postedFile = join(state, "interview-posted.json");
  // only a person's own address counts: a career system's shared no-reply address writes for every company
  const senders = new Set([...readSet(sendersFile)].filter((a) => a && !sharedSender(a)));
  const posted = readSet(postedFile);
  const threadsFile = join(state, "interview-threads.json");
  const threads = readSet(threadsFile);
  let judged = 0;
  const kinds: Record<string, number> = {};
  const save = () => {
    writeFileSync(sendersFile, JSON.stringify([...senders].filter(Boolean)) + "\n");
    writeFileSync(postedFile, JSON.stringify([...posted]) + "\n");
    writeFileSync(threadsFile, JSON.stringify([...threads].slice(-500)) + "\n");
  };
  for (const m of mails.sort((a, b) => a.date.getTime() - b.date.getTime())) {
    let k = classify(m);
    // later mail in a conversation that held an invitation, or from someone who invited her: shown too
    if ((k === "other" || k === "received") && !m.spam && ((m.thread && threads.has(m.thread)) || senders.has(addr(m.from)))) k = "interview";
    if (k === "other" && !m.spam && maybePersonal(m)) {
      if (judge && judged < maxJudged) {
        judged++;
        if (await judge(m).catch(() => true)) k = "interview"; // when the model cannot answer, she sees the mail
      } else kinds.unsure = (kinds.unsure ?? 0) + 1;
    }
    kinds[k] = (kinds[k] ?? 0) + 1;
    if (list) console.log(`mail ${k.padEnd(12)} ${m.date.toISOString().slice(0, 10)} | ${m.from.replace(/\s+/g, " ").slice(0, 60)} | ${m.subject.slice(0, 100)}`);
    if (k !== "interview") continue;
    if (!m.spam && !sharedSender(m.from)) senders.add(addr(m.from));
    if (m.thread && !m.spam) threads.add(m.thread);
    const id = `${m.date.toISOString()}|${addr(m.from)}|${m.subject}`.slice(0, 300);
    if (slack && cfg.profile.slack && !posted.has(id)) {
      await slack.post(cfg.profile.slack.interviews, interviewText(m));
      posted.add(id);
      save(); // a later failure must not post this one again
    }
  }
  if (slack) save();
  log.info("mail", { total: mails.length, ...kinds });
  return kinds;
}
