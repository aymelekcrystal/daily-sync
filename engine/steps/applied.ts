/**
 * After a send: the review leaves #applications and a record goes to #applied with the tailored resume (and cover
 * letter) attached, so #applications only holds what still waits for her. Without an #applied channel the review
 * message just shows "Sent".
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobRecord } from "../core/types.js";
import type { Slack } from "../slack/client.js";
import { decidedBlocks } from "../slack/review.js";
import { reviewJob } from "./review.js";

export async function recordApplied(cfg: Config, slack: Slack, rec: JobRecord, how: string): Promise<void> {
  const s = cfg.profile.slack;
  if (!s) return;
  if (!s.applied) {
    if (rec.slack) await slack.update(rec.slack.channel, rec.slack.ts, `${rec.job.title} · ${rec.job.company}`, decidedBlocks(reviewJob(rec), `:white_check_mark: Sent ${how}`)).catch(() => {});
    return;
  }
  if (rec.slack?.applied) return; // already there
  const day = new Date().toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });
  const esc = (t: string) => t.replace(/[<>&]/g, "");
  const text = `:white_check_mark: *Applied:* ${esc(rec.job.title)} · ${esc(rec.job.company)}\n${day} · ${how} · <${rec.job.url}|posting>`;
  let ts = "";
  try {
    ts = await slack.post(s.applied, text);
  } catch (e) {
    log.warn("applied post failed", { id: rec.id, error: String(e).slice(0, 120) });
    return; // keep the review where it is (tried again next time)
  }
  // the record exists now: a failed upload must not lead to a second record later
  const files: [string | undefined, string, string][] = [
    [rec.tailor?.pdfPath, `${cfg.profile.pdf.fileStem}_Resume.pdf`, `Resume sent to ${rec.job.company}`],
    [rec.form?.coverPath, rec.form?.coverPath?.split("/").pop() ?? "", `Cover letter sent to ${rec.job.company}`],
  ];
  for (const [rel, name, title] of files) {
    const path = rel ? join(cfg.root, rel) : "";
    if (path && existsSync(path)) await slack.upload(s.applied, ts, name, readFileSync(path), title).catch((e: unknown) => log.warn("applied upload failed", { id: rec.id, error: String(e).slice(0, 120) }));
  }
  if (rec.slack && rec.slack.channel === s.applications) {
    const replies = await slack.replies(rec.slack.channel, rec.slack.ts).catch(() => []);
    for (const r of replies.slice().reverse()) if (r.ts !== rec.slack.ts) await slack.remove(rec.slack.channel, r.ts).catch(() => {});
    await slack.remove(rec.slack.channel, rec.slack.ts).catch(() => {});
  }
  rec.slack = { channel: s.applied, ts, applied: true };
}
