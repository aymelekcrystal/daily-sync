/**
 * Entry point. Usage: tsx engine/run.ts <step> [--dry-run]
 *   run     the scheduled run: poll Slack -> submit approved -> pick -> tailor -> prepare -> post
 *   pick | tailor | prepare | post | poll | submit   one step
 * Each step only touches jobs in its own input state, so a crashed run simply continues next time.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, type Config } from "./core/config.js";
import { log } from "./core/log.js";
import { gitPersist } from "./core/persist.js";
import { JobStore } from "./core/store.js";
import { MinutesGuard } from "./guards/minutes.js";
import { classify, interviewText, mailSince, newMail } from "./mail/watch.js";
import { ClaudeCli } from "./llm/claude-cli.js";
import { Slack } from "./slack/client.js";
import { pickStep } from "./steps/pick.js";
import { recordApplied } from "./steps/applied.js";
import { draftRequestsStep, prepareStep, redraftStep } from "./steps/prepare.js";
import { actionStep, pollStep, postStep, repostStep, showOutcome, refreshMessage } from "./steps/review.js";
import { checkStep } from "./steps/check.js";
import { processInbox, writeQueue } from "./steps/queue.js";
import { submitStep } from "./steps/submit.js";
import { tailorStep } from "./steps/tailor.js";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const step = args.find((a) => !a.startsWith("--")) ?? "help";

const claude = (cfg: Config) => {
  if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) throw new Error("CLAUDE_CODE_OAUTH_TOKEN is not set");
  return new ClaudeCli({ models: cfg.profile.tailor.models });
};

async function scheduledRun(cfg: Config, store: JobStore): Promise<void> {
  const t0 = Date.now();
  const persist = gitPersist(cfg.root);
  const minutes = new MinutesGuard(join(cfg.profileDir, "state"));
  const slack = cfg.profile.slack && process.env.SLACK_BOT_TOKEN ? new Slack() : undefined;
  try {
    if (slack) {
      await processInbox(cfg, store, slack); // what she sent herself from the browser
      await pollStep(cfg, store, slack);
      await persist("poll");
      await submitStep(cfg, store, { slack, persist });
      await persist("submit");
    }
    if (slack && process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) {
      // interview invites and follow-ups -> #interviews; rejections are only counted
      const mails = await newMail({ user: process.env.GMAIL_USER.trim(), pass: process.env.GMAIL_APP_PASSWORD.replace(/\s+/g, "") }, join(cfg.profileDir, "state")).catch((e: unknown) => {
        log.warn("mail check failed", { error: (e as Error).message.slice(0, 120) });
        return [];
      });
      const kinds: Record<string, number> = {};
      // follow-ups: later mail from a sender who already invited her goes to #interviews too
      const sendersFile = join(cfg.profileDir, "state", "interview-senders.json");
      const senders = new Set<string>(existsSync(sendersFile) ? (JSON.parse(readFileSync(sendersFile, "utf8")) as string[]) : []);
      const addr = (from: string) => (/[\w.+-]+@[\w.-]+/.exec(from)?.[0] ?? "").toLowerCase();
      for (const m of mails) {
        let k = classify(m);
        if (k === "other" && senders.has(addr(m.from))) k = "interview";
        kinds[k] = (kinds[k] ?? 0) + 1;
        if (k === "interview") {
          senders.add(addr(m.from));
          await slack.post(cfg.profile.slack!.interviews, interviewText(m));
        }
      }
      writeFileSync(sendersFile, JSON.stringify([...senders].filter(Boolean)) + "\n");
      log.info("mail", kinds);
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
      // interview mail since a date into #interviews (mailcheck only lists what it would post)
      const since = new Date(process.env.MAIL_SINCE || "2026-12-01T00:00:00-05:00");
      const mails = await mailSince({ user: process.env.GMAIL_USER!.trim(), pass: process.env.GMAIL_APP_PASSWORD!.replace(/\s+/g, "") }, since);
      const sendersFile = join(cfg.profileDir, "state", "interview-senders.json");
      const senders = new Set<string>(existsSync(sendersFile) ? (JSON.parse(readFileSync(sendersFile, "utf8")) as string[]) : []);
      const postedFile = join(cfg.profileDir, "state", "interview-posted.json");
      const posted = new Set<string>(existsSync(postedFile) ? (JSON.parse(readFileSync(postedFile, "utf8")) as string[]) : []);
      const addr = (from: string) => (/[\w.+-]+@[\w.-]+/.exec(from)?.[0] ?? "").toLowerCase();
      const kinds: Record<string, number> = {};
      const sl = step === "mailback" ? slack() : undefined;
      for (const m of mails.sort((a, b) => a.date.getTime() - b.date.getTime())) {
        let k = classify(m);
        if (k === "other" && senders.has(addr(m.from))) k = "interview";
        kinds[k] = (kinds[k] ?? 0) + 1;
        if (!sl) console.log(`mail ${k.padEnd(12)} ${m.date.toISOString().slice(0, 10)} | ${m.from.replace(/\s+/g, " ").slice(0, 60)} | ${m.subject.slice(0, 100)}`);
        if (!sl && k !== "interview" && /application|follow.?up|status|update|interview|assessment|next step/i.test(m.subject)) console.log(`   > ${m.text.replace(/\s+/g, " ").slice(0, 420)}`);
        if (k !== "interview") continue;
        const id = `${m.date.toISOString()}|${addr(m.from)}|${m.subject}`.slice(0, 300);
        console.log(`interview: ${m.date.toISOString().slice(0, 16)} | ${m.from.replace(/<.*>/, "").trim().slice(0, 40)} | ${m.subject.slice(0, 90)}`);
        senders.add(addr(m.from));
        if (sl && !posted.has(id)) {
          await sl.post(cfg.profile.slack!.interviews, interviewText(m));
          posted.add(id);
        } else if (sl && m.link) {
          // posted before Gmail links existed: give that message its link
          const ch = cfg.profile.slack!.interviews;
          const hit = (await sl.history(ch, String(m.date.getTime() / 1000 - 86400))).find((x) => x.text?.includes(m.subject.replace(/[<>&]/g, "")));
          const hasLink = !!hit?.text?.includes("mail.google.com");
          if (hit && !hasLink) await sl.update(ch, hit.ts, interviewText(m));
          log.info("interview message link", { subject: m.subject.slice(0, 60), found: !!hit, alreadyLinked: hasLink });
        }
      }
      log.info("mail since", { since: since.toISOString(), total: mails.length, ...kinds });
      if (sl) {
        writeFileSync(sendersFile, JSON.stringify([...senders].filter(Boolean)) + "\n");
        writeFileSync(postedFile, JSON.stringify([...posted]) + "\n");
        await gitPersist(cfg.root)("mail backfill");
      }
      break;
    }
    case "applied": {
      // reviews of jobs already sent move to #applied (once the channel is set)
      const sl = slack();
      for (const rec of store.inState("submitted").filter((r) => r.slack && !r.slack.applied)) {
        await recordApplied(cfg, sl, rec, rec.history.at(-1)?.note?.includes("extension") ? "sent by you (browser)" : "sent");
        store.save(rec);
      }
      await gitPersist(cfg.root)("applied");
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
      console.log("steps: run, check, pick, tailor, prepare, post, poll, submit");
  }
}

main().catch((e: unknown) => {
  log.error("run failed", { step, error: (e as Error).message.split("\n")[0]!.slice(0, 200) });
  process.exit(1);
});
