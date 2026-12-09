/**
 * The application Gmail -> #interviews (design 7): interview invites and next steps from recruiters are posted
 * with a link that opens the mail in Gmail; later mail from a sender who already invited her counts too.
 * Rejections, confirmations, newsletters and recruiters offering other roles are only counted.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import { classify, interviewText, type Mail } from "../mail/watch.js";
import type { Slack } from "../slack/client.js";

const addr = (from: string) => (/[\w.+-]+@[\w.-]+/.exec(from)?.[0] ?? "").toLowerCase();
const readSet = (file: string) => new Set<string>(existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as string[]) : []);

/** Sort the mails; post the interview ones not posted before. Without Slack it only lists what it would post. */
export async function mailStep(cfg: Config, mails: Mail[], slack?: Slack, list = false): Promise<Record<string, number>> {
  const state = join(cfg.profileDir, "state");
  const sendersFile = join(state, "interview-senders.json");
  const postedFile = join(state, "interview-posted.json");
  const senders = readSet(sendersFile);
  const posted = readSet(postedFile);
  const kinds: Record<string, number> = {};
  const save = () => {
    writeFileSync(sendersFile, JSON.stringify([...senders].filter(Boolean)) + "\n");
    writeFileSync(postedFile, JSON.stringify([...posted]) + "\n");
  };
  for (const m of mails.sort((a, b) => a.date.getTime() - b.date.getTime())) {
    let k = classify(m);
    if (k === "other" && senders.has(addr(m.from))) k = "interview";
    kinds[k] = (kinds[k] ?? 0) + 1;
    if (list) console.log(`mail ${k.padEnd(12)} ${m.date.toISOString().slice(0, 10)} | ${m.from.replace(/\s+/g, " ").slice(0, 60)} | ${m.subject.slice(0, 100)}`);
    if (k !== "interview") continue;
    senders.add(addr(m.from));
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
