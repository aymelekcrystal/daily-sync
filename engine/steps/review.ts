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
import { corrections, decision, readyToSubmit, reviewText, type ReviewJob } from "../slack/review.js";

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
    const ts = await slack.post(s.applications, reviewText(reviewJob(rec)));
    rec.slack = { channel: s.applications, ts };
    // ready-made ✅ / ❌ under the message, so she only clicks one (only her own click counts)
    for (const r of rec.form?.manual ? ["x"] : ["white_check_mark", "x"]) await slack.react(s.applications, ts, r).catch(() => {});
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
    // older reviews get the ready-made ✅ / ❌ too (no-op when already there or the scope is missing)
    if (d === "waiting" && !(msg?.reactions ?? []).some((r) => r.name === "x")) {
      for (const r of rec.form?.manual ? ["x"] : ["white_check_mark", "x"])
        await slack.react(rec.slack.channel, rec.slack.ts, r).catch((e: unknown) => {
          if (!/already_reacted/.test(String(e))) log.warn("could not add reaction", { id: rec.id, error: String(e).slice(0, 80) });
        });
    }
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
