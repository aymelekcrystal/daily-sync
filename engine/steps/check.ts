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
    const channels = [["applications", sc.applications], ["interviews", sc.interviews], ...(sc.applied ? [["applied", sc.applied]] : [])] as const;
    for (const [name, ch] of channels) {
      try {
        res[`slack ${name}`] = (await slack.isMember(ch)) ? "ok" : "bot is not in the channel: type /invite @Daily Sync there";
        // one-time: remove the hello messages earlier checks posted
        const hello = (await slack.history(ch, String(Date.now() / 1000 - 3 * 86400))).filter((m) => /Daily Sync bağlandı/.test(m.text ?? ""));
        for (const m of hello) await slack.remove(ch, m.ts).catch(() => {});
        res[`slack ${name} hello left`] = String((await slack.history(ch, String(Date.now() / 1000 - 3 * 86400))).filter((m) => /Daily Sync bağlandı/.test(m.text ?? "")).length);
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
