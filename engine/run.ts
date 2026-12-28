/**
 * Entry point. Usage: tsx engine/run.ts <step> [--dry-run]
 *   run       the scheduled run: her Chrome's inbox -> Slack replies -> submit approved -> mail -> pick -> tailor
 *             -> prepare -> post; at the end the queue for her Chrome extension is rewritten
 *   quick     after a Slack button or a send from her Chrome (no new jobs, no Claude)
 *   drafts    written questions her Chrome found on a page: drafts now
 *   recheck   waiting reviews: closed postings leave the list, unfinished ones are read again in place
 *   check | repost | redraft | mailcheck | mailback | pick | tailor | prepare | post | poll | submit
 * Each step only touches jobs in its own input state, so a crashed run simply continues next time.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, type Config } from "./core/config.js";
import { log } from "./core/log.js";
import { gitPersist, gitPull } from "./core/persist.js";
import { JobStore } from "./core/store.js";
import { MinutesGuard } from "./guards/minutes.js";
import { markSlot, slotTaken } from "./guards/slot.js";
import { recordUsage } from "./guards/usage.js";
import { mailSince, newMail } from "./mail/watch.js";
import { ClaudeCli } from "./llm/claude-cli.js";
import type { Llm } from "./llm/llm.js";
import { Slack } from "./slack/client.js";
import { pickStep } from "./steps/pick.js";
import { closedChecker, draftRequestsStep, prepareStep, redraftStep, refreshItems, refreshWaiting } from "./steps/prepare.js";
import { actionStep, closeReview, consultingStep, expireStep, fitReviewStep, moveOldStep, onePerCompanyStep, pollStep, postStep, recheckStep, regroupStep, repostStep, refreshMessage } from "./steps/review.js";
import { resolveChannels } from "./slack/route.js";
import { checkStep } from "./steps/check.js";
import { mailCleanStep, mailStep, type MailJudge } from "./steps/mail.js";
import { processInbox, writeQueue } from "./steps/queue.js";
import { submitStep } from "./steps/submit.js";
import { tidyStep } from "./steps/tidy.js";
import { tailorStep } from "./steps/tailor.js";
import { needsRetailor, retailorStep } from "./steps/retailor.js";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const step = args.find((a) => !a.startsWith("--")) ?? "help";

/** Commit + push the state; after merging another workflow's push, the extension queue is rebuilt from the jobs. */
// queue.json is what her browser sends from: it is rewritten before every push, so a posting that was just approved,
// is being sent or was sent by the cloud is never still offered there as "waiting"
const statePersist = (cfg: Config, store: JobStore) => {
  const push = gitPersist(cfg.root, () => writeQueue(cfg, store));
  return (message: string) => { try { writeQueue(cfg, store); } catch { /* the push itself still goes */ } return push(message); };
};

const gmailCreds = () =>
  process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD ? { user: process.env.GMAIL_USER.trim(), pass: process.env.GMAIL_APP_PASSWORD.replace(/\s+/g, "") } : undefined;

const models: ClaudeCli[] = [];
/** The quick model's second look at a personal-looking mail the rules could not place (start of the mail only). */
const mailJudge = (llm: Llm): MailJudge => async (m) => {
  const a = await llm.text(
    `A job seeker's application inbox got this email. Answer with one word, YES or NO.\nYES only when an employer or recruiter moves an application she already made forward: an interview invitation, a request for her availability, scheduling a call, an assessment or test to take, a next round, an offer.\nNO = a pitch for a job she did not apply to, a confirmation that an application was received, a status update with no next step for her, a rejection, a newsletter, a job alert, anything else. When unsure, NO.\n\nFrom: ${m.from.slice(0, 120)}\nSubject: ${m.subject.slice(0, 200)}\n\n${m.text.replace(/\s+/g, " ").slice(0, 1500)}`,
    "quick",
  );
  return /^\W*yes\b/i.test(a.trim());
};

const claude = (cfg: Config) => {
  if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) throw new Error("CLAUDE_CODE_OAUTH_TOKEN is not set");
  const m = new ClaudeCli({ models: cfg.profile.tailor.models });
  models.push(m);
  return m;
};

/** This process's Claude calls -> state/usage.json, before the state is pushed (guards/usage.ts). */
const logUsage = (cfg: Config, extra: Record<string, unknown> = {}) => {
  const row = recordUsage(join(cfg.profileDir, "state"), step, models.map((m) => m.usage), extra);
  models.length = 0;
  if (row) log.info("claude usage", { calls: row.calls, outputTokens: row.outputTokens, costUsd: row.costUsd, limited: row.limited });
};

async function scheduledRun(cfg: Config, store: JobStore): Promise<void> {
  const t0 = Date.now();
  const persist = statePersist(cfg, store);
  const minutes = new MinutesGuard(join(cfg.profileDir, "state"));
  const slack = cfg.profile.slack && process.env.SLACK_BOT_TOKEN ? new Slack() : undefined;
  await minutes.syncFromGitHub();
  await waitForQuick();
  gitPull(cfg.root); // what a quick run pushed while this one was starting (never handle a send twice)
  // each step on its own: an error in one (Slack, the feed, a push) must not stop the steps that follow
  const safe = async (name: string, fn: () => Promise<unknown>): Promise<boolean> => {
    try { await fn(); return true; } catch (e) { process.exitCode = 1; log.warn("step failed, the run goes on", { step: name, error: (e as Error).message.slice(0, 160) }); return false; }
  };
  try {
    if (slack) {
      await safe("inbox", () => processInbox(cfg, store, slack)); // what she sent herself from the browser
      await safe("poll", () => pollStep(cfg, store, slack));
      await safe("expire", () => expireStep(cfg, store, slack));
      await safe("regroup", () => regroupStep(cfg, store, slack)); // ready / relocation / the rest, each in its channel
      await safe("move old", () => moveOldStep(cfg, store, slack));
      await safe("one per company", () => onePerCompanyStep(cfg, store, slack));
      await safe("consulting", () => consultingStep(cfg, store, slack)); // consulting / staffing firms: closed before any more work
      await safe("fit review", () => fitReviewStep(cfg, store, slack, claude(cfg))); // waiting reviews never judged for fit (once each)
      // answers prepared before a rule was fixed are worked out again in every run (they used to wait for a hand-started redraft)
      await safe("refresh answers", async () => {
        let n = 0;
        for (const rec of store.inState("posted", "manual", "approved")) {
          if (!rec.form?.items.length || !refreshItems(cfg, rec, new Date())) continue;
          if (rec.state === "approved" && rec.form.items.some((i) => i.required && i.type !== "file" && (i.answer === undefined || i.answer === ""))) {
            store.move(rec, "posted", "an answer changed with today's rules: back to her before sending");
          } else store.save(rec);
          n++;
          if (n <= 40) await refreshMessage(store, slack, rec.id).catch(() => {});
        }
        if (n) log.info("answers refreshed with today's rules", { jobs: n });
      });
      // a send is only tried when the state before it is safely pushed (a lost "approved" could be sent twice)
      if (await safe("save after poll", () => persist("poll"))) await safe("submit", () => submitStep(cfg, store, { slack, persist }));
      await safe("save after submit", () => persist("submit"));
    }
    const gmail = gmailCreds();
    if (slack && gmail) {
      try {
        const { mails, save } = await newMail(gmail, join(cfg.profileDir, "state"));
        const again: number[] = [];
        await mailStep(cfg, mails, slack, false, process.env.CLAUDE_CODE_OAUTH_TOKEN ? mailJudge(claude(cfg)) : undefined, 12, store.all().map((r) => ({ id: r.id, company: r.job.company, title: r.job.title, state: r.state })), again);
        save(again); // mail left unjudged (over the cap, no model) is read again next time; everything else is done
      } catch (e) {
        log.warn("mail check failed", { error: (e as Error).message.slice(0, 120) });
      }
      await safe("save after mail", () => persist("mail"));
    }
    if (!slack) {
      log.warn("Slack is not set up yet: no new jobs are prepared (nothing could be reviewed)");
      return;
    }
    if (minutes.over(cfg.profile.limits.minutesStop)) {
      log.warn("minutes guard: no new work this month", { used: minutes.used });
      if (minutes.shouldWarn(cfg.profile.limits.minutesStop))
        await slack.post(cfg.profile.slack!.applications, `:hourglass: This month's free run minutes are almost used up (${minutes.used}). I will only send what you approve until next month.`);
      return;
    }
    if (slotTaken(join(cfg.profileDir, "state"), process.env.RUN_EVENT || process.env.GITHUB_EVENT_NAME)) {
      log.info("this slot already had a run: no new jobs now");
      return;
    }
    // a failed pick (feed unreachable) leaves the slot open for a later run; what is already picked goes on
    if (await safe("pick", () => pickStep(cfg, store, { dryRun: false, llm: claude(cfg) }))) markSlot(join(cfg.profileDir, "state"));
    await safe("save after pick", () => persist("pick"));
    // one browser for "is this posting closed?": before a resume is written, and for older waiting reviews
    const cc = closedChecker();
    await safe("tailor", () => tailorStep(cfg, store, claude(cfg), undefined, { isClosed: cc.check }));
    await safe("save after tailor", () => persist("tailor"));
    await safe("prepare", () => prepareStep(cfg, store, { llm: process.env.CLAUDE_CODE_OAUTH_TOKEN ? claude(cfg) : undefined, parallel: 6 }));
    await safe("save after prepare", () => persist("prepare"));
    await safe("post", () => postStep(cfg, store, slack));
    await safe("save after post", () => persist("post"));
    // waiting reviews still on an old rewritten resume get her fixed resume (one call each)
    if (needsRetailor(store).length) {
      await safe("retailor", () => retailorStep(cfg, store, claude(cfg), slack, { max: 200 }));
      await safe("save after retailor", () => persist("retailor"));
    }
    // waiting reviews, oldest first: postings that closed are deleted from Slack (a page load each, no Claude).
    // Her ask (2026-12-13): every waiting review once a day, in the night run (and in the first run of a day that
    // had none); the other runs check a few.
    const sweepFile = join(cfg.profileDir, "state", "sweep.json");
    const lastSweep = existsSync(sweepFile) ? Date.parse((JSON.parse(readFileSync(sweepFile, "utf8")) as { at?: string }).at ?? "") || 0 : 0;
    const etHour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date()));
    const sweep = etHour >= 20 || Date.now() - lastSweep > 20 * 3_600_000;
    try {
      const done = await safe("recheck", () => recheckStep(cfg, store, slack, sweep ? { max: 200, everyDays: 0.5, reread: false, isClosed: cc.check, parallel: 8 } : { max: 15, everyDays: 2, reread: false, isClosed: cc.check }));
      if (sweep && done) writeFileSync(sweepFile, JSON.stringify({ at: new Date().toISOString() }) + "\n");
    } finally {
      await cc.close();
    }
    await persist("recheck");
  } finally {
    tidyStep(cfg, store);
    logUsage(cfg, { minutes: Math.round((Date.now() - t0) / 60_000), parallel: cfg.profile.tailor.parallel });
    minutes.add(Date.now() - t0 + 60_000); // + setup time before node starts
    // what she sent from her Chrome while this run was going (the quick run skips while a full run is active);
    // each push pulls the newest state, so a send that arrives meanwhile is handled in the next round
    for (let round = 0; round < 3; round++) {
      if (slack) await processInbox(cfg, store, slack).catch((e: unknown) => log.warn("inbox failed", { error: String(e).slice(0, 120) }));
      writeQueue(cfg, store); // what her Chrome extension can fill
      const ok = await persist(round ? "inbox" : "end of run").then(() => true, (e: unknown) => {
        log.error("final state push failed", { error: (e as Error).message.slice(0, 120) });
        return false;
      });
      if (!ok || !slack || !sendsWaiting(cfg)) break;
    }
  }
}

/** Sends from her Chrome not handled yet (inbox/*.json). */
function sendsWaiting(cfg: Config): boolean {
  const dir = join(cfg.profileDir, "state", "inbox");
  return existsSync(dir) && readdirSync(dir).some((f) => f.endsWith(".json"));
}

/** A quick run handling her inbox right now: wait for it (up to 5 minutes) so no send is handled twice. */
async function waitForQuick(): Promise<void> {
  const token = process.env.GH_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!token || !repo) return;
  for (let i = 0; i < 20; i++) {
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/quick.yml/runs?status=in_progress&per_page=5`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } }).catch(() => undefined);
    if (!r?.ok) return;
    const { total_count } = (await r.json()) as { total_count: number };
    if (!total_count) return;
    if (i === 0) log.info("waiting for a quick run to finish");
    await new Promise((ok) => setTimeout(ok, 15000));
  }
}

async function main(): Promise<void> {
  const cfg = loadConfig();
  const store = new JobStore(join(cfg.profileDir, "state"));
  const slack = () => new Slack();
  // channel names in profile.yaml (ready, relocation) become ids once, before anything is posted or moved
  if (cfg.profile.slack && process.env.SLACK_BOT_TOKEN && ["run", "repost", "recheck", "retailor", "post", "quick", "regroup"].includes(step))
    await resolveChannels(cfg, slack());
  switch (step) {
    case "run":
      await scheduledRun(cfg, store);
      break;
    case "repost": {
      const sl = slack();
      await repostStep(cfg, store, sl);
      await statePersist(cfg, store)("repost");
      await prepareStep(cfg, store, { llm: process.env.CLAUDE_CODE_OAUTH_TOKEN ? claude(cfg) : undefined, parallel: 6 });
      await statePersist(cfg, store)("prepare");
      await postStep(cfg, store, sl);
      writeQueue(cfg, store);
      logUsage(cfg);
      await statePersist(cfg, store)("post");
      break;
    }
    case "recheck": {
      // every waiting review she has not touched: closed postings leave the list; reviews that are not ready
      // (do-it-yourself, open questions) are read again with the current form reader and updated in place
      const sl = slack();
      const cc = closedChecker();
      const ids: string[] = [];
      try {
        await recheckStep(cfg, store, sl, { max: 500, everyDays: 0, reread: true, isClosed: cc.check });
        ids.push(...store.inState("tailored").map((r) => r.id));
      } finally {
        await cc.close();
      }
      await statePersist(cfg, store)("recheck");
      await prepareStep(cfg, store, { llm: process.env.CLAUDE_CODE_OAUTH_TOKEN ? claude(cfg) : undefined, parallel: 6 });
      for (const rec of store.inState("skipped").filter((r) => ids.includes(r.id) && r.form?.closed)) await closeReview(store, sl, rec);
      await statePersist(cfg, store)("prepare");
      await postStep(cfg, store, sl);
      writeQueue(cfg, store);
      logUsage(cfg);
      await statePersist(cfg, store)("recheck done");
      break;
    }
    case "retailor": {
      const sl = slack();
      await retailorStep(cfg, store, claude(cfg), sl, { max: 500 });
      writeQueue(cfg, store);
      logUsage(cfg);
      await statePersist(cfg, store)("retailor");
      break;
    }
    case "regroup": {
      // hand-started: sort every waiting review into its channel now (ready / relocation / the rest)
      const sl = slack();
      await regroupStep(cfg, store, sl, 400);
      await statePersist(cfg, store)("regroup");
      break;
    }
    case "check":
      if (!(await checkStep(cfg))) process.exitCode = 1;
      break;
    case "pick":
      await pickStep(cfg, store, { dryRun, llm: process.env.CLAUDE_CODE_OAUTH_TOKEN ? claude(cfg) : undefined });
      break;
    case "tailor":
      await tailorStep(cfg, store, claude(cfg));
      break;
    case "prepare":
      await prepareStep(cfg, store, { llm: process.env.CLAUDE_CODE_OAUTH_TOKEN ? claude(cfg) : undefined, parallel: 6 });
      break;
    case "post":
      await postStep(cfg, store, slack());
      break;
    case "poll":
      await pollStep(cfg, store, slack());
      await statePersist(cfg, store)("poll");
      break;
    case "drafts": {
      // her Chrome asked for drafts of written questions it found on the page
      const sl = slack();
      await draftRequestsStep(cfg, store, claude(cfg), async (id, added) => {
        const rec = store.all().find((r) => r.id === id);
        if (rec?.slack) await sl.post(rec.slack.channel, `:writing_hand: Drafts for written questions (filled on the page; edit them there if you like):\n${added.map((a) => `*${a.label.slice(0, 200)}*\n>${a.answer.replace(/\n+/g, " ")}`).join("\n\n")}`, rec.slack.ts).catch(() => {});
      });
      writeQueue(cfg, store);
      logUsage(cfg);
      await statePersist(cfg, store)("drafts");
      break;
    }
    case "mailclean": {
      // her ask (2026-12-13): wrong #interviews posts are deleted (backup of the posted list in the state history)
      const gmail = gmailCreds();
      if (!gmail) throw new Error("GMAIL_USER / GMAIL_APP_PASSWORD are not set");
      const mails = await mailSince(gmail, new Date(process.env.MAIL_SINCE || "2026-12-01T00:00:00-05:00"));
      await mailCleanStep(cfg, mails, slack(), process.env.CLAUDE_CODE_OAUTH_TOKEN ? mailJudge(claude(cfg)) : undefined);
      logUsage(cfg);
      await statePersist(cfg, store)("mail clean");
      break;
    }
    case "mailcheck":
    case "mailback": {
      // mail since a date (default Dec 1): mailcheck only lists how each mail is sorted, mailback posts missed invites
      const gmail = gmailCreds();
      if (!gmail) throw new Error("GMAIL_USER / GMAIL_APP_PASSWORD are not set");
      const mails = await mailSince(gmail, new Date(process.env.MAIL_SINCE || "2026-12-01T00:00:00-05:00"));
      await mailStep(cfg, mails, step === "mailback" ? slack() : undefined, step === "mailcheck");
      if (step === "mailback") await statePersist(cfg, store)("mail backfill");
      break;
    }
    case "redraft": {
      // drafts for written questions still empty on waiting reviews; messages rewritten in place
      const sl = slack();
      await redraftStep(cfg, store, claude(cfg), (id) => refreshMessage(store, sl, id));
      writeQueue(cfg, store);
      logUsage(cfg);
      await statePersist(cfg, store)("redraft");
      break;
    }
    case "quick": {
      const sl = slack();
      const persist = statePersist(cfg, store);
      const act = { job: process.env.DS_JOB ?? "", action: process.env.DS_ACT ?? "", user: process.env.DS_USER ?? "" };
      if (act.action === "mail") {
        // job-radar's mail watch saw new mail that looks like an invitation: sort and post it now (no Claude)
        const gmail = gmailCreds();
        if (!gmail) throw new Error("GMAIL_USER / GMAIL_APP_PASSWORD are not set");
        const { mails, save } = await newMail(gmail, join(cfg.profileDir, "state"));
        const again: number[] = [];
        await mailStep(cfg, mails, sl, false, undefined, 12, store.all().map((r) => ({ id: r.id, company: r.job.company, title: r.job.title, state: r.state })), again);
        // mail this check could not place needs the model of a full run: it is kept for that run, the rest is done
        save(again);
        // a send the mail just confirmed is written as an inbox file and recorded by the next inbox or full run: this
        // run has its own group and leaves the inbox alone (two runs must never handle the same send)
        await persist("mail");
        break;
      }
      if (act.job) {
        // buttons she pressed (Atla), relayed by the watcher: only those jobs (runs of its own, never in parallel
        // with the inbox: two runs must never handle the same send). Presses that come close together arrive
        // together, one job id per line, so a row of Atla presses costs one run instead of one each.
        for (const job of act.job.split("\n").map((j) => j.trim()).filter(Boolean)) {
          if (act.action === "refresh") await refreshMessage(store, sl, job);
          else await actionStep(cfg, store, sl, { ...act, job });
        }
        writeQueue(cfg, store);
        await persist("action");
        break;
      }
      // a send from her Chrome (inbox) or a change in Slack (thread replies, reactions): no new jobs, no Claude
      await processInbox(cfg, store, sl);
      await persist("inbox");
      // answers prepared before a rule was fixed are never sent or handed to her browser as they were
      try { const n = refreshWaiting(cfg, store); if (n) log.info("answers refreshed with today's rules", { jobs: n }); } catch (e) { log.warn("refresh failed", { error: String(e).slice(0, 200) }); } // what her Chrome sent is saved before anything else can fail ("Applied" was posted twice)
      try { await pollStep(cfg, store, sl); } catch (e) { log.error("poll step failed", { error: String(e).slice(0, 300) }); process.exitCode = 1; }
      await persist("poll");
      await submitStep(cfg, store, { slack: sl, persist });
      writeQueue(cfg, store);
      await persist("submit");
      break;
    }
    case "submit":
      await submitStep(cfg, store, { slack: slack(), persist: statePersist(cfg, store) });
      break;
    default:
      console.log("steps: run, quick, drafts, recheck, check, repost, redraft, mailcheck, mailback, pick, tailor, prepare, post, poll, submit");
  }
}

// exit explicitly: a handle left open (a browser, a socket) must never keep a finished run using Actions minutes
main().then(() => process.exit(Number(process.exitCode) || 0)).catch((e: unknown) => {
  log.error("run failed", { step, error: (e as Error).message.split("\n")[0]!.slice(0, 200) });
  process.exit(1);
});
