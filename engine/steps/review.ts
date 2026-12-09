/**
 * prepared -> posted (one Slack message per job + the resume PDF in its thread), and
 * posted -> approved / skipped (her reaction; corrections and new answers from her thread replies).
 * New answers she gives are saved to answers.yaml "learned" and reused on later forms (design 6, answer bank).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";
import type { JobRecord } from "../core/types.js";
import { matchOption, questionKey } from "../forms/answers.js";
import type { Slack } from "../slack/client.js";
import { isDraftable } from "../forms/draft.js";
import { shotPath } from "./prepare.js";
import { corrections, decidedBlocks, decision, readyToSubmit, reviewBlocks, type ReviewJob } from "../slack/review.js";

export function reviewJob(rec: JobRecord): ReviewJob {
  return {
    title: rec.job.title,
    company: rec.job.company,
    url: rec.form?.url ?? rec.job.url,
    why: rec.job.why,
    checksPassed: rec.tailor?.checksPassed ?? false,
    problems: rec.tailor?.problems ?? [],
    items: rec.form?.items ?? [],
    manual: rec.form?.manual,
  };
}

function slackCfg(cfg: Config) {
  if (!cfg.profile.slack) throw new Error("profile.yaml has no slack section (channel ids and owner)");
  return cfg.profile.slack;
}

export async function postStep(cfg: Config, store: JobStore, slack: Slack): Promise<number> {
  const s = slackCfg(cfg);
  let n = 0;
  for (const rec of store.inState("prepared")) {
    const rj = reviewJob(rec);
    const ts = await slack.post(s.applications, `${rj.title} · ${rj.company}`, undefined, reviewBlocks(rj, rec.id));
    rec.slack = { channel: s.applications, ts };
    if (rec.tailor?.pdfPath) {
      const bytes = readFileSync(join(cfg.root, rec.tailor.pdfPath));
      await slack.upload(s.applications, ts, `${cfg.profile.pdf.fileStem}_Resume.pdf`, bytes, `Resume for ${rec.job.company}`);
    }
    if (rec.form?.coverPath) await slack.upload(s.applications, ts, rec.form.coverPath.split("/").pop()!, readFileSync(join(cfg.root, rec.form.coverPath)), "Cover letter written for this job");
    const shot = shotPath(cfg.root, rec.id);
    if (existsSync(shot)) await slack.upload(s.applications, ts, `form-${rec.job.company.replace(/[^\w]+/g, "-").slice(0, 40)}.png`, readFileSync(shot), "The filled form (not sent yet)");
    store.move(rec, "posted");
    n++;
  }
  log.info("post step", { posted: n });
  return n;
}

/** Save her answers to new questions so the next form gets them without asking. */
export function learnAnswers(answersPath: string, learned: Record<string, string>): void {
  if (!Object.keys(learned).length) return;
  const doc = parseDocument(readFileSync(answersPath, "utf8"));
  for (const [k, v] of Object.entries(learned)) doc.setIn(["learned", k], v);
  writeFileSync(answersPath, doc.toString());
}

export async function pollStep(cfg: Config, store: JobStore, slack: Slack): Promise<{ approved: number; skipped: number }> {
  const s = slackCfg(cfg);
  const out = { approved: 0, skipped: 0 };
  const learned: Record<string, string> = {};
  for (const rec of store.inState("posted")) {
    if (!rec.slack) continue;
    const msg = await slack.message(rec.slack.channel, rec.slack.ts);
    const d = decision(msg, s.owner);
    if (msg?.reactions?.length) log.info("reactions", { id: rec.id, seen: msg.reactions.map((r) => `${r.name}${r.users.includes(s.owner) ? "(her)" : `(${r.users.length} other)`}`).join(" "), d });
    else if (!msg) log.warn("review message not found", { id: rec.id });
    const fixes = corrections(await slack.replies(rec.slack.channel, rec.slack.ts), s.owner, rec.slack.ts);
    // apply her corrections to the drafted answers (and remember answers to questions we had to ask)
    for (const item of rec.form?.items ?? []) {
      let f = fixes.get(item.n);
      if (f === undefined || f === item.answer) continue;
      // a field with fixed options: her words must map to one of them, or we ask her to pick
      const q = rec.form?.questions.find((x) => x.label === item.label);
      if (q?.options?.length) {
        const o = matchOption(q.options, f);
        if (!o) {
          if (item.askedPick !== f) {
            await slack.post(rec.slack.channel, `For ${item.n} the form only accepts one of: ${q.options.join(" · ")}. Reply like \`${item.n}: ${q.options[0]}\`.`, rec.slack.ts);
            item.askedPick = f;
          }
          continue;
        }
        f = o;
      }
      if (item.answer === undefined && !isDraftable({ label: item.label, type: "textarea" }) && !/cover letter/i.test(item.need ?? "")) learned[questionKey(item.label)] = f;
      item.answer = f;
      item.need = undefined;
    }
    if (d === "skipped") {
      store.move(rec, "skipped", "skipped by her");
      out.skipped++;
    } else if (d === "approved") {
      const rj = reviewJob(rec);
      if (rj.manual) {
        store.move(rec, "manual", rj.manual);
      } else if (readyToSubmit(rj, new Map())) {
        store.move(rec, "approved");
        out.approved++;
      } else {
        // approved but questions still open: ask once in the thread, nothing is guessed
        if (!rec.slack.askedOpen) {
          const open = rj.items.filter((i) => i.required && i.answer === undefined).map((i) => i.n);
          await slack.post(rec.slack.channel, `Before I can send this I need your answer to ${open.join(", ")}. Reply here like \`${open[0]}: your answer\`.`, rec.slack.ts);
          rec.slack.askedOpen = true;
        }
        store.save(rec);
        log.info("approved but waiting for answers", { id: rec.id });
      }
    } else store.save(rec);
  }
  learnAnswers(join(cfg.profileDir, "answers.yaml"), learned);
  log.info("poll step", out);
  return out;
}

/**
 * Redo the review of jobs still waiting for her (new message format, screenshots, drafts): deletes the old
 * message and its thread replies from the bot, and sends the job back through prepare -> post.
 * Jobs she already reacted to or answered in the thread are left alone.
 */
export async function repostStep(cfg: Config, store: JobStore, slack: Slack): Promise<number> {
  const s = slackCfg(cfg);
  let n = 0;
  for (const rec of store.inState("posted")) {
    if (!rec.slack) continue;
    const msg = await slack.message(rec.slack.channel, rec.slack.ts);
    if (decision(msg, s.owner) !== "waiting") continue;
    const replies = await slack.replies(rec.slack.channel, rec.slack.ts);
    if (replies.some((r) => r.user === s.owner)) continue; // she already wrote in the thread
    for (const r of replies.slice().reverse()) await slack.remove(rec.slack.channel, r.ts).catch(() => {});
    await slack.remove(rec.slack.channel, rec.slack.ts).catch(() => {});
    rec.slack = undefined;
    store.move(rec, "tailored", "review redone");
    n++;
  }
  log.info("repost step", { reset: n });
  return n;
}

export interface SlackAction {
  job: string;
  action: string; // ds_send | ds_skip | ds_fix
  user: string;
}

/**
 * A button she pressed (relayed by the watcher). Only her own clicks count. Gönder: approved and sent in this
 * same run when every required box is filled; otherwise she is told what is missing. Atla: skipped.
 * Returns true when something now waits to be submitted.
 */
export async function actionStep(cfg: Config, store: JobStore, slack: Slack, a: SlackAction): Promise<boolean> {
  const s = slackCfg(cfg);
  if (a.user !== s.owner) {
    log.warn("button pressed by someone else: ignored", { job: a.job });
    return false;
  }
  const rec = store.inState("posted", "manual").find((r) => r.id === a.job);
  if (!rec?.slack || (rec.state === "manual" && a.action !== "ds_skip")) {
    log.info("button for a job that is not waiting", { job: a.job, action: a.action });
    return false;
  }
  const rj = reviewJob(rec);
  if (a.action === "ds_skip") {
    store.move(rec, "skipped", "Atla");
    await slack.update(rec.slack.channel, rec.slack.ts, `${rj.title} · ${rj.company}`, decidedBlocks(rj, ":x: Skipped (Atla)")).catch(() => {});
    return false;
  }
  if (a.action !== "ds_send") return false;
  if (rj.manual || !readyToSubmit(rj, new Map())) {
    const open = rj.items.filter((i) => i.required && (i.answer === undefined || i.fillFailed)).map((i) => i.n);
    await slack.post(rec.slack.channel, rj.manual ? `:raised_hand: This one has to be done in your browser (${rj.manual}). Press *Düzelt*.` : `:raised_hand: Not sent: question ${open.join(", ")} still empty. Press *Düzelt* to finish it in your browser, or reply here like \`${open[0]}: your answer\` and press Gönder again.`, rec.slack.ts);
    return false;
  }
  store.move(rec, "approved", "Gönder");
  await slack.update(rec.slack.channel, rec.slack.ts, `${rj.title} · ${rj.company}`, decidedBlocks(rj, ":hourglass_flowing_sand: Sending now...")).catch(() => {});
  return true;
}

/** After the submit step: the review message shows the outcome instead of the buttons. */
export async function showOutcome(store: JobStore, slack: Slack, id: string): Promise<void> {
  const rec = store.all().find((r) => r.id === id);
  if (!rec?.slack) return;
  const why = rec.result?.note ? `I could not fill *${rec.result.note}* on the page.` : "I could not finish it automatically.";
  const label: Record<string, string> = {
    submitted: ":white_check_mark: *Sent*",
    unsure: ":warning: *Maybe sent*, please check your email",
    manual: `:raised_hand: *Not sent yet.* ${why} Press *Düzelt*: it opens with everything else filled; finish the yellow boxes and press Submit.`,
    posted: ":arrows_counterclockwise: The form changed; it will come back for review",
    approved: ":hourglass_flowing_sand: Waiting to send",
  };
  const st = label[rec.state];
  if (st) await slack.update(rec.slack.channel, rec.slack.ts, `${rec.job.title} · ${rec.job.company}`, decidedBlocks(reviewJob(rec), st, rec.state === "manual" ? rec.id : undefined)).catch(() => {});
}
