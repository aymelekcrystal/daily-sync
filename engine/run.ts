/**
 * Entry point. Usage: tsx engine/run.ts <step> [--dry-run]
 *   run       the scheduled run: her Chrome's inbox -> Slack replies -> submit approved -> mail -> pick -> tailor
 *             -> prepare -> post; at the end the queue for her Chrome extension is rewritten
 *   quick     after a Slack button or a send from her Chrome (no new jobs, no Claude)
 *   drafts    written questions her Chrome found on a page: drafts now
 *   check | repost | redraft | mailcheck | mailback | pick | tailor | prepare | post | poll | submit
 * Each step only touches jobs in its own input state, so a crashed run simply continues next time.
 */
import { join } from "node:path";
import { loadConfig, type Config } from "./core/config.js";
import { log } from "./core/log.js";
import { gitPersist } from "./core/persist.js";
import { JobStore } from "./core/store.js";
import { MinutesGuard } from "./guards/minutes.js";
import { mailSince, newMail } from "./mail/watch.js";
import { ClaudeCli } from "./llm/claude-cli.js";
import { Slack } from "./slack/client.js";
import { pickStep } from "./steps/pick.js";
import { draftRequestsStep, prepareStep, redraftStep } from "./steps/prepare.js";
import { actionStep, expireStep, pollStep, postStep, repostStep, showOutcome, refreshMessage } from "./steps/review.js";
import { checkStep } from "./steps/check.js";
import { mailStep } from "./steps/mail.js";
import { processInbox, writeQueue } from "./steps/queue.js";
import { submitStep } from "./steps/submit.js";
import { tidyStep } from "./steps/tidy.js";
import { tailorStep } from "./steps/tailor.js";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const step = args.find((a) => !a.startsWith("--")) ?? "help";

const gmailCreds = () =>
  process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD ? { user: process.env.GMAIL_USER.trim(), pass: process.env.GMAIL_APP_PASSWORD.replace(/\s+/g, "") } : undefined;

const claude = (cfg: Config) => {
  if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) throw new Error("CLAUDE_CODE_OAUTH_TOKEN is not set");
  return new ClaudeCli({ models: cfg.profile.tailor.models });
};

async function scheduledRun(cfg: Config, store: JobStore): Promise<void> {
  const t0 = Date.now();
  const persist = gitPersist(cfg.root);
  const minutes = new MinutesGuard(join(cfg.profileDir, "state"));
  const slack = cfg.profile.slack && process.env.SLACK_BOT_TOKEN ? new Slack() : undefined;
  await minutes.syncFromGitHub();
  try {
    if (slack) {
      await processInbox(cfg, store, slack); // what she sent herself from the browser
      await pollStep(cfg, store, slack);
      await expireStep(cfg, store, slack);
      await persist("poll");
      await submitStep(cfg, store, { slack, persist });
      await persist("submit");
    }
    const gmail = gmailCreds();
    if (slack && gmail) {
      const mails = await newMail(gmail, join(cfg.profileDir, "state")).catch((e: unknown) => {
        log.warn("mail check failed", { error: (e as Error).message.slice(0, 120) });
        return [];
      });
      await mailStep(cfg, mails, slack);
      await persist("mail");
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
    await pickStep(cfg, store, { dryRun: false });
    await persist("pick");
    await tailorStep(cfg, store, claude(cfg));
    await persist("tailor");
    await prepareStep(cfg, store, { llm: process.env.CLAUDE_CODE_OAUTH_TOKEN ? claude(cfg) : undefined });
    await persist("prepare");
    await postStep(cfg, store, slack);
    await persist("post");
  } finally {
    // what she sent from her Chrome while this run was going (the quick run skips while a full run is active)
    if (slack) await processInbox(cfg, store, slack).catch((e: unknown) => log.warn("inbox failed", { error: String(e).slice(0, 120) }));
    tidyStep(cfg, store);
    writeQueue(cfg, store); // what her Chrome extension can fill
    minutes.add(Date.now() - t0 + 60_000); // + setup time before node starts
    await persist("minutes").catch((e: unknown) => log.error("final state push failed", { error: (e as Error).message.slice(0, 120) }));
  }
}

async function main(): Promise<void> {
  const cfg = loadConfig();
  const store = new JobStore(join(cfg.profileDir, "state"));
  const slack = () => new Slack();
  switch (step) {
    case "run":
      await scheduledRun(cfg, store);
      break;
    case "repost": {
      const sl = slack();
      await repostStep(cfg, store, sl);
      await gitPersist(cfg.root)("repost");
      await prepareStep(cfg, store, { llm: process.env.CLAUDE_CODE_OAUTH_TOKEN ? claude(cfg) : undefined });
      await gitPersist(cfg.root)("prepare");
      await postStep(cfg, store, sl);
      writeQueue(cfg, store);
      await gitPersist(cfg.root)("post");
      break;
    }
    case "check":
      if (!(await checkStep(cfg))) process.exitCode = 1;
      break;
    case "pick":
      await pickStep(cfg, store, { dryRun });
      break;
    case "tailor":
      await tailorStep(cfg, store, claude(cfg));
      break;
    case "prepare":
      await prepareStep(cfg, store, { llm: process.env.CLAUDE_CODE_OAUTH_TOKEN ? claude(cfg) : undefined });
      break;
    case "post":
      await postStep(cfg, store, slack());
      break;
    case "poll":
      await pollStep(cfg, store, slack());
      await gitPersist(cfg.root)("poll");
      break;
    case "drafts": {
      // her Chrome asked for drafts of written questions it found on the page
      const sl = slack();
      await draftRequestsStep(cfg, store, claude(cfg), async (id, added) => {
        const rec = store.all().find((r) => r.id === id);
        if (rec?.slack) await sl.post(rec.slack.channel, `:writing_hand: Drafts for written questions (filled on the page; edit them there if you like):\n${added.map((a) => `*${a.label.slice(0, 200)}*\n>${a.answer.replace(/\n+/g, " ")}`).join("\n\n")}`, rec.slack.ts).catch(() => {});
      });
      writeQueue(cfg, store);
      await gitPersist(cfg.root)("drafts");
      break;
    }
    case "mailcheck":
    case "mailback": {
      // mail since a date (default Dec 1): mailcheck only lists how each mail is sorted, mailback posts missed invites
      const gmail = gmailCreds();
      if (!gmail) throw new Error("GMAIL_USER / GMAIL_APP_PASSWORD are not set");
      const mails = await mailSince(gmail, new Date(process.env.MAIL_SINCE || "2026-12-01T00:00:00-05:00"));
      await mailStep(cfg, mails, step === "mailback" ? slack() : undefined, step === "mailcheck");
      if (step === "mailback") await gitPersist(cfg.root)("mail backfill");
      break;
    }
    case "redraft": {
      // drafts for written questions still empty on waiting reviews; messages rewritten in place
      const sl = slack();
      await redraftStep(cfg, store, claude(cfg), (id) => refreshMessage(store, sl, id));
      writeQueue(cfg, store);
      await gitPersist(cfg.root)("redraft");
      break;
    }
    case "quick": {
      // her click or reply in Slack: read it and send what she approved (no new jobs, no tailoring)
      const sl = slack();
      const persist = gitPersist(cfg.root);
      await processInbox(cfg, store, sl);
      await pollStep(cfg, store, sl);
      await persist("poll");
      // a button she pressed (Gönder / Atla), relayed by the watcher
      const act = { job: process.env.DS_JOB ?? "", action: process.env.DS_ACT ?? "", user: process.env.DS_USER ?? "" };
      if (act.job && act.action === "refresh") await refreshMessage(store, sl, act.job);
      else if (act.job && act.action) {
        await actionStep(cfg, store, sl, act);
        await persist("action");
      }
      await submitStep(cfg, store, { slack: sl, persist });
      await persist("submit");
      if (act.job) await showOutcome(store, sl, act.job);
      writeQueue(cfg, store);
      await persist("queue");
      break;
    }
    case "submit":
      await submitStep(cfg, store, { slack: slack(), persist: gitPersist(cfg.root) });
      break;
    default:
      console.log("steps: run, quick, drafts, check, repost, redraft, mailcheck, mailback, pick, tailor, prepare, post, poll, submit");
  }
}

main().catch((e: unknown) => {
  log.error("run failed", { step, error: (e as Error).message.split("\n")[0]!.slice(0, 200) });
  process.exit(1);
});
