/**
 * prepared -> posted: one Slack message per job (Gönder / Düzelt / Atla) with the resume, cover letter and a
 * screenshot of the filled form in its thread.
 * posted -> approved / skipped: Atla (button), or her ✅ / ❌ reaction; corrections and new answers come from her
 * thread replies ("3: answer") and are saved to answers.yaml "learned" for later forms (design 6, answer bank).
 * Gönder and Düzelt are links: her Chrome extension fills (and for Gönder sends) the form; the inbox reports it.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pressedIds } from "./mailconfirm.js";
import { parseDocument } from "yaml";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";
import type { JobRecord } from "../core/types.js";
import { matchOption, questionKey } from "../forms/answers.js";
import type { Slack } from "../slack/client.js";
import { isDraftable } from "../forms/draft.js";
import { neverLearn } from "../forms/guards.js";
import { isFactTopic } from "../forms/facts.js";
import { SENSITIVE } from "./private-topics.js";
import { Ledger } from "../pick/ledger.js";
import { otherProfession } from "../pick/pick.js";
import { normCompany } from "../pick/normalize.js";
import { Consulting, loadConsulting } from "../pick/consulting.js";
import { experienceScore } from "../pick/years.js";
import { tasteFrom } from "../pick/taste.js";
import { backgroundOf, candidateOf, FIT_NOTE, judged, judgeFit } from "../pick/fit.js";
import type { Llm } from "../llm/llm.js";
import { questionFor, shotPath } from "./prepare.js";
import { channelFor, isRelocation, reviewChannels } from "../slack/route.js";
import { corrections, decidedBlocks, decision, readyToSubmit, reviewBlocks, type ReviewJob } from "../slack/review.js";

export function reviewJob(rec: JobRecord): ReviewJob {
  return {
    title: rec.job.title,
    company: rec.job.company,
    url: rec.form?.url ?? rec.job.url,
    why: rec.job.why,
    checksPassed: rec.tailor?.checksPassed ?? false,
    problems: rec.tailor?.problems ?? [],
    coverage: rec.tailor?.coverage,
    items: rec.form?.items ?? [],
    manual: rec.form?.manual,
    location: rec.job.location || undefined,
    salary: rec.job.salary || undefined,
    posted: rec.job.posted || undefined,
  };
}

function slackCfg(cfg: Config) {
  if (!cfg.profile.slack) throw new Error("profile.yaml has no slack section (channel ids and owner)");
  return cfg.profile.slack;
}

export async function postStep(cfg: Config, store: JobStore, slack: Slack): Promise<number> {
  slackCfg(cfg); // no slack section: a clear error before anything is posted
  let n = 0;
  for (const rec of store.inState("prepared")) {
    const rj = reviewJob(rec);
    const shot = shotPath(cfg.root, rec.id);
    // a message that is gone (deleted, channel changed) is posted anew instead of stopping every later record
    let gone = false;
    if (rec.slack) {
      try { await slack.update(rec.slack.channel, rec.slack.ts, `${rj.title} · ${rj.company}`, reviewBlocks(rj, rec.id)); }
      catch (e) { if (/message_not_found|channel_not_found|cant_update_message/.test(String(e))) { gone = true; rec.slack = undefined; } else { log.warn("review update failed", { id: rec.id, error: String(e).slice(0, 120) }); continue; } }
    }
    if (rec.slack && !gone) {
      // a waiting review whose form was read again (recheck): same message and thread, new text and screenshot
      if (existsSync(shot)) await slack.upload(rec.slack.channel, rec.slack.ts, `form-${rec.job.company.replace(/[^\w]+/g, "-").slice(0, 40)}.png`, readFileSync(shot), "The form, read again and filled (not sent yet)");
      store.move(rec, "posted", "review updated");
      n++;
      continue;
    }
    // her split (2026-12-28): ready to send / relocation / everything else, each in its own channel
    const channel = channelFor(cfg, rec);
    const ts = await slack.post(channel, `${rj.title} · ${rj.company}`, undefined, reviewBlocks(rj, rec.id));
    rec.slack = { channel, ts };
    // posted is posted: the record says so before any file is added (an upload that failed left the record
    // "prepared" without its message, and the next run posted a second review)
    store.move(rec, "posted");
    const up = async (name: string, bytes: Buffer, note: string) => { try { await slack.upload(channel, ts, name, bytes, note); } catch (e) { log.warn("review file not uploaded", { id: rec.id, file: name, error: (e as Error).message.slice(0, 120) }); } };
    if (rec.tailor?.pdfPath) await up(`${cfg.profile.pdf.fileStem}_Resume.pdf`, readFileSync(join(cfg.root, rec.tailor.pdfPath)), `Resume for ${rec.job.company}`);
    if (rec.form?.coverPath) await up(rec.form.coverPath.split("/").pop()!, readFileSync(join(cfg.root, rec.form.coverPath)), "Cover letter written for this job");
    if (existsSync(shot)) await up(`form-${rec.job.company.replace(/[^\w]+/g, "-").slice(0, 40)}.png`, readFileSync(shot), "The filled form (not sent yet)");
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
    // one review that Slack cannot give (deleted, rate limited) is skipped: the others are still handled
    let msg: Awaited<ReturnType<Slack["message"]>>;
    let thread: Awaited<ReturnType<Slack["replies"]>>;
    try {
      msg = await slack.message(rec.slack.channel, rec.slack.ts);
      thread = await slack.replies(rec.slack.channel, rec.slack.ts);
    } catch (e) {
      log.warn("review could not be read from Slack", { id: rec.id, error: String(e).slice(0, 200) });
      continue;
    }
    const d = decision(msg, s.owner);
    if (msg?.reactions?.length) log.info("reactions", { id: rec.id, seen: msg.reactions.map((r) => `${r.name}${r.users.includes(s.owner) ? "(her)" : `(${r.users.length} other)`}`).join(" "), d });
    else if (!msg) log.warn("review message not found", { id: rec.id });
    // replies written before the form was read again number the old questions: they are not applied to the new ones
    const after = Number(rec.repliesAfter ?? 0);
    const fixes = corrections(thread.filter((m) => Number(m.ts) > after), s.owner, rec.slack.ts);
    const company = (rec.job.company ?? "").trim().toLowerCase();
    // apply her corrections to the drafted answers (and remember answers to questions we had to ask)
    for (const item of rec.form?.items ?? []) {
      let f = fixes.get(item.n);
      if (f === undefined || f === item.answer) continue;
      // a field with fixed options: her words must map to one of them, or we ask her to pick
      const q = questionFor(rec, item);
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
      if (item.answer === undefined && !isDraftable({ label: item.label, type: "textarea" }) && !neverLearn(item.label) && !/cover letter/i.test(item.need ?? "") &&
        !isFactTopic(item.label, cfg) && !SENSITIVE.test(item.label) && !(company.length >= 4 && item.label.toLowerCase().includes(company))) learned[questionKey(item.label)] = f;
      item.answer = f;
      item.need = undefined;
      item.byHer = true;
    }
    if (d === "skipped") {
      store.move(rec, "skipped", "skipped by her");
      out.skipped++;
    } else if (d === "approved") {
      const rj = reviewJob(rec);
      if (pressedIds(join(cfg.profileDir, "state")).has(rec.id)) {
        // Submit was already pressed for it in her browser (no confirmation seen): the cloud never presses a second time
        store.move(rec, "manual", "Submit was already pressed in your browser: check your email for a confirmation");
      } else if (rj.manual) {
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
    if (replies.some((r) => r.user === s.owner)) {
      await refreshMessage(store, slack, rec.id); // she already wrote in the thread: keep it, just give it the current buttons
      continue;
    }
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
  action: string; // only ds_skip reaches here: Gönder and Düzelt are links that open her Chrome
  user: string;
}

/** Sil (Atla) pressed (relayed by the watcher): the job is skipped and its review leaves the channel with its thread
 *  (her ask 2026-12-28: a "delete" for postings she does not want; a skipped id is never picked again). Only her own
 *  clicks count. */
export async function actionStep(cfg: Config, store: JobStore, slack: Slack, a: SlackAction): Promise<void> {
  const s = slackCfg(cfg);
  if (a.user !== s.owner) {
    log.warn("button pressed by someone else: ignored", { job: a.job });
    return;
  }
  const rec = store.inState("posted", "manual").find((r) => r.id === a.job);
  if (!rec?.slack || a.action !== "ds_skip") {
    log.info("button for a job that is not waiting", { job: a.job, action: a.action });
    return;
  }
  const rj = reviewJob(rec);
  store.move(rec, "skipped", "Atla");
  try {
    await slack.removeThread(rec.slack.channel, rec.slack.ts);
    rec.slack.removed = true;
    store.save(rec);
  } catch (e) {
    if (/message_not_found|channel_not_found/.test(String(e))) { rec.slack.removed = true; store.save(rec); return; }
    // could not delete now: it says so, and the next full run's clean-up deletes it
    await slack.update(rec.slack.channel, rec.slack.ts, `${rj.title} · ${rj.company}`, decidedBlocks(rj, ":wastebasket: Deleted: it leaves this channel at the next run")).catch(() => {});
  }
}

/** Reviews (and do-it-yourself jobs) she has not touched for `expireDays` close by themselves: the posting is
 *  likely gone and #applications stays short. The message says so and loses its buttons. */
export async function expireStep(cfg: Config, store: JobStore, slack: Slack, now = new Date()): Promise<number> {
  const days = cfg.profile.limits.expireDays;
  if (!days) return 0;
  let n = 0;
  for (const rec of store.inState("posted", "manual")) {
    const since = Date.parse(rec.history.findLast((h) => h.state === "posted")?.at ?? rec.history.at(-1)?.at ?? "");
    if (!(now.getTime() - since > days * 86_400_000)) continue;
    store.move(rec, "skipped", `expired after ${days} days`, now);
    if (rec.slack && !rec.slack.applied)
      await slack.update(rec.slack.channel, rec.slack.ts, `${rec.job.title} · ${rec.job.company}`, decidedBlocks(reviewJob(rec), `:hourglass: Closed: not sent or skipped within ${days} days.`)).catch(() => {});
    n++;
  }
  if (n) log.info("expired", { jobs: n });
  return n;
}

/**
 * Her choice (2026-12-10, option A): reviews still waiting after `moveOldDays` move to the old-reviews channel so
 * #applications only shows fresh ones. The review is posted there again with its resume and cover letter, and the
 * old message is removed. Reviews she reacted to or answered in the thread stay where they are.
 */
export async function moveOldStep(cfg: Config, store: JobStore, slack: Slack, now = new Date(), max = 40): Promise<number> {
  const s = cfg.profile.slack;
  const days = cfg.profile.limits.moveOldDays;
  if (!s?.old || !days) return 0;
  let n = 0;
  for (const rec of store.inState("posted", "manual")) {
    if (n >= max) break;
    if (!rec.slack || rec.slack.applied || rec.slack.channel === s.old) continue;
    // relocation postings have a channel of their own (2026-12-28): they go there, never to the old-reviews one
    if (isRelocation(rec) && reviewChannels(cfg).includes(s.relocation ?? "")) continue;
    const since = Date.parse(rec.history.find((h) => h.state === "posted")?.at ?? "");
    if (!(now.getTime() - since > days * 86_400_000)) continue;
    const msg = await slack.message(rec.slack.channel, rec.slack.ts).catch(() => undefined);
    if (!msg) continue; // could not read it: try again next run
    const hers = !!msg.reactions?.some((r) => r.users.includes(s.owner)) || (await slack.replies(rec.slack.channel, rec.slack.ts).catch(() => [])).some((r) => r.user === s.owner);
    if (hers) continue;
    if (!(await moveReview(cfg, store, slack, rec, s.old))) break;
    n++;
  }
  if (n) log.info("moved to old reviews", { jobs: n });
  return n;
}

/**
 * Post a waiting review again in `target` (same text, buttons, resume, cover letter and screenshot) and remove the old
 * message with its thread. False when the target channel is not reachable (bot not in it).
 */
async function moveReview(cfg: Config, store: JobStore, slack: Slack, rec: JobRecord, target: string): Promise<boolean> {
  const rj = reviewJob(rec);
  const blocks = rec.state === "manual" ? decidedBlocks(rj, ":raised_hand: *Not sent yet.* Press *Düzelt* to finish it in your browser.", rec.id) : reviewBlocks(rj, rec.id);
  let ts: string;
  try {
    ts = await slack.post(target, `${rj.title} · ${rj.company}`, undefined, blocks);
  } catch (e) {
    log.warn("review channel not reachable (is the bot invited?)", { channel: target, error: String(e).slice(0, 120) });
    return false;
  }
  // the record points at the new message before anything else can fail (a failed upload left the old pointer and
  // the next run moved the review a second time)
  const was = rec.slack!;
  rec.slack = { channel: target, ts };
  store.save(rec);
  await slack.removeThread(was.channel, was.ts).catch(() => {});
  if (rec.tailor?.pdfPath && existsSync(join(cfg.root, rec.tailor.pdfPath)))
    await slack.upload(target, ts, `${cfg.profile.pdf.fileStem}_Resume.pdf`, readFileSync(join(cfg.root, rec.tailor.pdfPath)), `Resume for ${rec.job.company}`).catch(() => {});
  if (rec.form?.coverPath && existsSync(join(cfg.root, rec.form.coverPath)))
    await slack.upload(target, ts, rec.form.coverPath.split("/").pop()!, readFileSync(join(cfg.root, rec.form.coverPath)), "Cover letter written for this job").catch(() => {});
  const shot = shotPath(cfg.root, rec.id);
  if (existsSync(shot)) await slack.upload(target, ts, `form-${rec.job.company.replace(/[^\w]+/g, "-").slice(0, 40)}.png`, readFileSync(shot), "The filled form (not sent yet)").catch(() => {});
  return true;
}

/**
 * Her split (2026-12-28): a waiting review whose place changed (it became ready to send, a relocation posting still
 * in #applications from before the split) moves to the channel it belongs in. Reviews she reacted to or answered in
 * the thread stay where they are; the old-reviews channel is left alone.
 */
export async function regroupStep(cfg: Config, store: JobStore, slack: Slack, max = 120): Promise<number> {
  const s = slackCfg(cfg);
  const mine = reviewChannels(cfg);
  if (mine.length < 2) return 0; // only #applications is there: nothing to sort
  let n = 0;
  for (const rec of store.inState("posted", "manual")) {
    if (n >= max) break;
    if (!rec.slack || rec.slack.applied || !mine.includes(rec.slack.channel)) continue;
    const target = channelFor(cfg, rec);
    if (target === rec.slack.channel) continue;
    const msg = await slack.message(rec.slack.channel, rec.slack.ts).catch(() => undefined);
    if (!msg) continue; // could not read it: next run
    const hers = !!msg.reactions?.some((r) => r.users.includes(s.owner)) || (await slack.replies(rec.slack.channel, rec.slack.ts).catch(() => [])).some((r) => r.user === s.owner);
    if (hers) continue;
    if (!(await moveReview(cfg, store, slack, rec, target))) continue;
    n++;
  }
  if (n) log.info("reviews moved to their channel", { jobs: n });
  return n;
}

/** Rewrite a waiting review message in place (current text and buttons), keeping its thread. */
export async function refreshMessage(store: JobStore, slack: Slack, id: string): Promise<void> {
  const rec = store.inState("posted").find((r) => r.id === id);
  if (!rec?.slack) return;
  const rj = reviewJob(rec);
  await slack.update(rec.slack.channel, rec.slack.ts, `${rj.title} · ${rj.company}`, reviewBlocks(rj, rec.id)).catch((e: unknown) => log.warn("refresh failed", { id, error: String(e).slice(0, 120) }));
}

/** After the submit step: the review message shows the outcome instead of the buttons. */
export async function showOutcome(store: JobStore, slack: Slack, id: string): Promise<void> {
  const rec = store.all().find((r) => r.id === id);
  if (!rec?.slack || rec.slack.applied) return; // the #applied record is not a review
  const why = rec.result?.note ?? "I could not finish it automatically.";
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

/**
 * Waiting reviews she has not touched, least recently checked first (at most `max`, each at most every
 * `everyDays`):
 *   - with `reread`, the picker's current rules are applied first: a role for another profession, or a posting
 *     that is in her list twice, is closed; then a review that is not ready (do-it-yourself or open questions)
 *     goes through prepare again with the current reader and answers; its message is updated in place (same
 *     thread), or closed;
 *   - every other one is only checked for a closed posting: closed ones are skipped and their message says so.
 * Reviews she reacted to or answered in the thread are left alone.
 */
export async function recheckStep(
  cfg: Config,
  store: JobStore,
  slack: Slack,
  opts: { max: number; everyDays: number; reread: boolean; isClosed: (url: string) => Promise<boolean>; now?: Date; parallel?: number },
): Promise<{ reread: number; closed: number; checked: number; dropped: number; removed: number }> {
  const s = slackCfg(cfg);
  const now = opts.now ?? new Date();
  const last = (r: JobRecord) => Date.parse(r.checkedAt ?? r.history.findLast((h) => h.state === "posted")?.at ?? "") || 0;
  const waiting = store
    .inState("posted")
    .filter((r) => r.slack && !r.slack.applied && now.getTime() - last(r) >= opts.everyDays * 86_400_000)
    .sort((a, b) => last(a) - last(b))
    .slice(0, opts.max);
  const out = { reread: 0, closed: 0, checked: 0, dropped: 0, removed: 0 };
  const exclude = cfg.profile.feed.titleExclude.map((p) => new RegExp(p, "i"));
  const always = cfg.profile.feed.titleExcludeAlways.map((p) => new RegExp(p, "i"));
  // her ask (2026-12-13): nothing useless stays in Slack. Reviews closed earlier (closed posting, other profession,
  // one per company) are deleted, and since 2026-12-28 her own Atla / ❌ ones too (she wants them out of the channel)
  for (const rec of store.inState("skipped").filter((r) => r.slack && !r.slack.applied && !r.slack.removed).slice(0, 80)) {
    try {
      await slack.removeThread(rec.slack!.channel, rec.slack!.ts);
    } catch (e) {
      if (!/message_not_found|channel_not_found/.test(String(e))) continue;
    }
    rec.slack!.removed = true;
    store.save(rec);
    out.removed++;
  }
  // a role for another profession goes from every waiting review at once (a title check, no page is opened)
  for (const rec of store.inState("posted", "manual").filter((r) => r.slack && !r.slack.applied && !waiting.includes(r) && otherProfession(r.job.title, exclude, always))) {
    const msg = await slack.message(rec.slack!.channel, rec.slack!.ts).catch(() => undefined);
    if (msg?.reactions?.some((r) => r.users.includes(s.owner))) continue;
    await closeReview(store, slack, rec, now, ":no_entry_sign: *Closed:* this role is for another profession, not software testing.");
    out.dropped++;
  }
  const entry = (r: JobRecord) => ({ id: r.id, company: r.job.company, title: r.job.title, url: r.job.url, appliedAt: "", source: "autoapply" as const });
  // what is already sent, and every waiting review seen so far in this pass: a second copy of one of them goes
  const kept = store.inState("submitted", "unsure", "approved", "submitting", "manual").map(entry);
  const toCheck: JobRecord[] = [];
  for (const rec of waiting.slice().sort((a, b) => Date.parse(a.history[0]?.at ?? "") - Date.parse(b.history[0]?.at ?? ""))) {
    let msg;
    try {
      msg = await slack.message(rec.slack!.channel, rec.slack!.ts);
    } catch {
      continue; // Slack did not answer: try again next run
    }
    if (!msg) {
      // the review is no longer in Slack (deleted there): nothing she can act on, so the job leaves her list
      rec.slack!.removed = true;
      store.move(rec, "skipped", "review not in Slack anymore", now);
      out.dropped++;
      continue;
    }
    const hers = !!msg.reactions?.some((r) => r.users.includes(s.owner)) || (await slack.replies(rec.slack!.channel, rec.slack!.ts).catch(() => [])).some((r) => r.user === s.owner);
    if (hers) {
      kept.push(entry(rec)); // any reaction or reply of hers: she is on it
      continue;
    }
    rec.checkedAt = now.toISOString();
    {
      const why = otherProfession(rec.job.title, exclude, always)
        ? ":no_entry_sign: *Closed:* this role is for another profession, not software testing."
        : opts.reread && new Ledger("", kept).check(rec.job) === "duplicate"
          ? ":busts_in_silhouette: *Closed:* the same posting is in your list twice; the other copy stays."
          : "";
      if (why) {
        await closeReview(store, slack, rec, now, why);
        out.dropped++;
        continue;
      }
    }
    kept.push(entry(rec));
    const rj = reviewJob(rec);
    if (opts.reread && (rj.manual || !readyToSubmit(rj, new Map()))) {
      store.move(rec, "tailored", "form read again", now); // prepare then finds it closed, or the review is updated in place
      out.reread++;
      continue;
    }
    toCheck.push(rec);
  }
  // pages are opened several at a time (the daily pass checks every waiting review; one by one it would cost
  // too many Actions minutes)
  const closedIds = new Set<string>();
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(opts.parallel ?? 6, toCheck.length) }, async () => {
    while (next < toCheck.length) {
      const rec = toCheck[next++]!;
      if (await opts.isClosed(rec.form?.url ?? rec.job.url).catch(() => false)) closedIds.add(rec.id);
    }
  }));
  for (const rec of toCheck) {
    out.checked++;
    if (closedIds.has(rec.id)) {
      if (rec.form) rec.form.closed = true;
      await closeReview(store, slack, rec, now);
      out.closed++;
    } else store.save(rec);
  }
  log.info("recheck", out);
  return out;
}

/** The posting is gone (or the review is not worth her time): it is skipped and its review is deleted from Slack
 *  (her ask 2026-12-13: nothing useless stays there); if deleting fails, the message says why instead. */
export async function closeReview(store: JobStore, slack: Slack, rec: JobRecord, now = new Date(), why = ":lock: *Closed:* the company no longer takes applications for this posting."): Promise<void> {
  if (rec.state !== "skipped") store.move(rec, "skipped", why.replace(/^:\w+:\s*|\*/g, "").slice(0, 80), now);
  if (!rec.slack || rec.slack.applied || rec.slack.removed) return;
  try {
    await slack.removeThread(rec.slack.channel, rec.slack.ts);
    rec.slack.removed = true;
    store.save(rec);
  } catch {
    await slack.update(rec.slack.channel, rec.slack.ts, `${rec.job.title} · ${rec.job.company}`, decidedBlocks(reviewJob(rec), why)).catch(() => {});
  }
}

/**
 * Her wish (2026-12-28): (almost) no postings from consulting, IT-outsourcing or staffing firms, and no effort spent
 * on them. Waiting reviews and jobs not yet prepared from such a firm are closed (their Slack message is removed).
 * A review she already pressed, reacted to or answered stays: she is on it.
 */
export async function consultingStep(cfg: Config, store: JobStore, slack: Slack | undefined, o: { now?: Date; rule?: Consulting } = {}): Promise<number> {
  const now = o.now ?? new Date();
  const rule = o.rule ?? (await loadConsulting(cfg.profile.feed.jobsUrl));
  const pressedOnes = pressedIds(join(cfg.profileDir, "state"));
  const owner = cfg.profile.slack?.owner;
  let closed = 0;
  for (const r of store.inState("picked", "tailored", "prepared", "posted", "manual")) {
    if (r.slack?.applied || pressedOnes.has(r.id)) continue;
    const why = rule.why(r.job.company, r.description);
    if (!why) continue;
    if (r.slack && slack && owner) {
      const msg = await slack.message(r.slack.channel, r.slack.ts).catch(() => undefined);
      const hers = !!msg?.reactions?.some((x) => x.users.includes(owner)) || (await slack.replies(r.slack.channel, r.slack.ts).catch(() => [])).some((x) => x.user === owner);
      if (hers) continue;
    }
    if (slack) await closeReview(store, slack, r, now, ":briefcase: *Closed:* a consulting / staffing company, not the employer itself.");
    else store.move(r, "skipped", "a consulting / staffing company", now);
    log.info("consulting: closed", { id: r.id, why });
    closed++;
  }
  if (closed) log.info("consulting: closed", { reviews: closed });
  return closed;
}

/**
 * Her rule (2026-12-13): one application per company, never two different resumes to one company. Waiting reviews
 * of a company she already applied to are closed; of several waiting reviews of one company the one asking for the
 * fewest years stays and the others are closed. A review she reacted to or answered stays (she is on it).
 */
export async function onePerCompanyStep(cfg: Config, store: JobStore, slack: Slack, now = new Date()): Promise<number> {
  const s = slackCfg(cfg);
  const days = cfg.profile.limits.perCompanyDays;
  if (cfg.profile.limits.perCompany !== 1) return 0;
  // waiting reviews, and picked jobs no resume was written for yet (picked before the rule)
  const waiting = [...store.inState("posted", "manual").filter((r) => r.slack && !r.slack.applied), ...store.inState("picked")];
  const waitIds = new Set(waiting.map((r) => r.id));
  const inWindow = (at: string) => !(now.getTime() - Date.parse(at) > days * 86_400_000);
  const applied = new Set<string>();
  for (const r of store.inState("submitted", "unsure", "approved", "submitting")) if (inWindow(r.history.at(-1)?.at ?? "")) applied.add(normCompany(r.job.company));
  for (const e of new Ledger(join(cfg.profileDir, "ledger.json")).entries) if (!(e.id && waitIds.has(e.id)) && inWindow(e.appliedAt)) applied.add(normCompany(e.company));
  const groups = new Map<string, JobRecord[]>();
  for (const r of waiting) groups.set(normCompany(r.job.company), [...(groups.get(normCompany(r.job.company)) ?? []), r]);
  const hers = async (r: JobRecord) => {
    if (!r.slack) return false;
    const msg = await slack.message(r.slack!.channel, r.slack!.ts).catch(() => undefined);
    return !!msg?.reactions?.some((x) => x.users.includes(s.owner)) || (await slack.replies(r.slack!.channel, r.slack!.ts).catch(() => [])).some((x) => x.user === s.owner);
  };
  const score = (r: JobRecord) => experienceScore(r.job.title, r.description);
  let closed = 0;
  for (const [company, recs] of groups) {
    const done = applied.has(company);
    if (!done && recs.length < 2) continue;
    const touched = new Set<string>();
    for (const r of recs) if (await hers(r)) touched.add(r.id);
    let keep: JobRecord | undefined;
    if (!done) {
      const pool = touched.size ? recs.filter((r) => touched.has(r.id)) : recs;
      keep = pool.slice().sort((a, b) => score(a) - score(b) || Number(a.state === "picked") - Number(b.state === "picked") || Date.parse(a.history[0]?.at ?? "") - Date.parse(b.history[0]?.at ?? ""))[0];
    }
    for (const r of recs) {
      if (r === keep || touched.has(r.id)) continue;
      const why = done
        ? ":office: *Closed:* you already applied to this company (one application per company)."
        : `:office: *Closed:* one application per company: "${keep!.job.title}" at this company asks for less experience.`;
      await closeReview(store, slack, r, now, why);
      closed++;
    }
  }
  if (closed) log.info("one per company: closed", { reviews: closed });
  return closed;
}

/**
 * The fit check for what is already waiting (2026-12-14: "it still fills applications for jobs that don't fit my
 * background"): waiting reviews and picked jobs that were never judged are judged once; a review that does not fit is
 * deleted from Slack (she has not reacted to it or answered in its thread), a picked job is skipped before a resume
 * is written. A batch whose call fails stays unjudged and is tried again next run.
 */
export async function fitReviewStep(cfg: Config, store: JobStore, slack: Slack, llm: Llm | undefined, o: { max?: number; now?: Date } = {}): Promise<{ judged: number; closed: number }> {
  const now = o.now ?? new Date();
  const s = slackCfg(cfg);
  if (!llm) return { judged: 0, closed: 0 };
  const pressedOnes = pressedIds(join(cfg.profileDir, "state"));
  const waiting = [...store.inState("posted", "manual").filter((r) => r.slack && !r.slack.applied && !pressedOnes.has(r.id)), ...store.inState("picked")].filter((r) => !judged(r)).slice(0, o.max ?? 200);
  if (!waiting.length) return { judged: 0, closed: 0 };
  const background = backgroundOf(readFileSync(join(cfg.profileDir, "base_resume.txt"), "utf8"));
  const { verdicts, errors } = await judgeFit(llm, background, tasteFrom(store.all()), waiting.map((r) => candidateOf(r.job, r.description)), "write", now, { twice: true });
  for (const e of errors) log.warn("fit check failed for a batch: tried again next run", { error: e });
  let closed = 0;
  for (const r of waiting) {
    const v = verdicts.get(r.id);
    if (!v) continue;
    r.fit = v;
    store.save(r);
    if (v.ok) continue;
    if (r.slack) {
      const msg = await slack.message(r.slack.channel, r.slack.ts).catch(() => undefined);
      const hers = !!msg?.reactions?.some((x) => x.users.includes(s.owner)) || (await slack.replies(r.slack.channel, r.slack.ts).catch(() => [])).some((x) => x.user === s.owner);
      if (hers) continue;
    }
    log.info("fit: closed", { id: r.id, title: r.job.title.slice(0, 70), why: v.why });
    await closeReview(store, slack, r, now, `:dart: *Closed:* ${FIT_NOTE}: ${v.why}`);
    closed++;
  }
  log.info("fit check of waiting reviews", { judged: verdicts.size, closed, failedBatches: errors.length });
  return { judged: verdicts.size, closed };
}
