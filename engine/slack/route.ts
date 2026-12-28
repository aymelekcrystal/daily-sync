/**
 * Which channel a waiting review lives in (Crystal 2026-12-28): postings that mean relocating go to their own
 * channel, applications ready to send (every required answer there, nothing to do by hand) to theirs, everything
 * else stays in #applications. Remote stays her priority: the relocation channel is the one she looks at last.
 */
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobRecord } from "../core/types.js";
import type { Slack } from "./client.js";
import { readyToSubmit } from "./review.js";

const ID = /^[CG][A-Z0-9]+$/;

/** Postings at an office in another state (job-radar kind "move"): she would have to relocate. */
export function isRelocation(rec: Pick<JobRecord, "job">): boolean {
  return rec.job.kind === "move";
}

/** Ready to send: a form that was read and filled, nothing to do by hand, every required box answered. */
export function isReady(rec: JobRecord): boolean {
  if (rec.state !== "posted" && rec.state !== "prepared") return false;
  if (!rec.form?.items.length) return false;
  return readyToSubmit({ manual: rec.form.manual, items: rec.form.items }, new Map());
}

/** The channel this review belongs in now. A channel that is not set (or not found at run start) means #applications. */
export function channelFor(cfg: Config, rec: JobRecord): string {
  const s = cfg.profile.slack!;
  const id = (c?: string) => (c && ID.test(c) ? c : undefined);
  if (isRelocation(rec)) return id(s.relocation) ?? s.applications;
  if (isReady(rec)) return id(s.ready) ?? s.applications;
  return s.applications;
}

/** The review channels (where a message can be moved between): never #applied, #interviews or the old-reviews one. */
export function reviewChannels(cfg: Config): string[] {
  const s = cfg.profile.slack!;
  return [s.applications, s.ready, s.relocation].filter((c): c is string => !!c && ID.test(c));
}

/**
 * Channel names in profile.yaml become ids, once per run (she only creates the channel and adds the bot; no id to
 * copy). A name that is not found, or a channel the bot is not in, is dropped for this run: those reviews stay in
 * #applications until it is there.
 */
export async function resolveChannels(cfg: Config, slack: Slack): Promise<void> {
  const s = cfg.profile.slack;
  if (!s) return;
  const keys = (["ready", "relocation"] as const).filter((k) => s[k]);
  if (!keys.length) return;
  let list: Awaited<ReturnType<Slack["channels"]>> = [];
  try {
    list = await slack.channels();
  } catch (e) {
    log.warn("slack channel list not readable: ready / relocation reviews stay in #applications", { error: String(e).slice(0, 120) });
  }
  for (const k of keys) {
    const want = s[k]!.replace(/^#/, "").toLowerCase();
    const hit = list.find((c) => c.id === s[k] || c.name.toLowerCase() === want);
    if (hit?.is_member) s[k] = hit.id;
    else {
      log.warn(hit ? "bot is not in the channel yet: add the Daily Sync app to it" : "slack channel not found", { channel: k, name: want });
      delete s[k];
    }
  }
}
