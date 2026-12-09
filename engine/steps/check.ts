/**
 * Setup check (manual): says which secrets are present (never their values), posts one test message to each
 * Slack channel, logs in to the application Gmail read-only, and opens her Telegram applied list.
 */
import { ImapFlow } from "imapflow";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import { loadAppliedEnc } from "../pick/feed.js";
import { Slack } from "../slack/client.js";

const SECRETS = ["CLAUDE_CODE_OAUTH_TOKEN", "SLACK_BOT_TOKEN", "APPLIED_KEY", "GMAIL_USER", "GMAIL_APP_PASSWORD", "ACCOUNT_PASSWORD", "SYNC_KEY"];

export async function checkStep(cfg: Config): Promise<boolean> {
  const res: Record<string, string> = {};
  for (const s of SECRETS) res[s] = (process.env[s] ?? "").trim() ? "set" : "MISSING";
  const sc = cfg.profile.slack;
  if (!sc) res.slack = "no channels in profile.yaml";
  else if (res.SLACK_BOT_TOKEN === "set") {
    const slack = new Slack();
    for (const [name, ch] of [["applications", sc.applications], ["interviews", sc.interviews]] as const) {
      try {
        await slack.post(ch, name === "applications" ? "👋 Daily Sync bağlandı. Başvurular burada onayına gelecek." : "👋 Daily Sync bağlandı. Mülakat davetleri ve devamı burada olacak.");
        res[`slack ${name}`] = "ok";
      } catch (e) {
        res[`slack ${name}`] = `failed: ${(e as Error).message.slice(0, 100)}`;
      }
    }
  }
  if (res.GMAIL_USER === "set" && res.GMAIL_APP_PASSWORD === "set") {
    const c = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user: process.env.GMAIL_USER!.trim(), pass: process.env.GMAIL_APP_PASSWORD!.replace(/\s+/g, "") }, logger: false });
    try {
      await c.connect();
      const st = await c.status("INBOX", { messages: true });
      res.gmail = `ok (${st ? (st.messages ?? 0) : "?"} mails in inbox)`;
      await c.logout();
    } catch (e) {
      res.gmail = `failed: ${(e as Error).message.slice(0, 100)}`;
    }
  }
  if (res.APPLIED_KEY === "set" || res.SYNC_KEY === "set") {
    try {
      res.applied = `ok (${(await loadAppliedEnc(cfg.profile.feed.appliedEncUrl, process.env.APPLIED_KEY)).length} entries)`;
    } catch (e) {
      res.applied = `failed: ${(e as Error).message.slice(0, 100)}`;
    }
  }
  for (const [k, v] of Object.entries(res)) console.log(`CHECK ${k}: ${v}`);
  log.info("setup check done");
  return !Object.values(res).some((v) => v.startsWith("failed"));
}
