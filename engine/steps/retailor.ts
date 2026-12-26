/**
 * Waiting reviews with a resume from the old rewrite flow get her fixed resume instead (her ask, 2026-12-23: "yeni
 * rezümeyle"). The PDF is written over the old one at the same path, so whatever sends it next (Gönder, the Chrome
 * extension, auto-send) sends the new one; the new PDF is added to the Slack thread and the review text updated.
 * Nothing is sent by this step.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";
import { RateLimited, type Llm } from "../llm/llm.js";
import type { Slack } from "../slack/client.js";
import { reviewBlocks } from "../slack/review.js";
import { POOL_RULES, poolTailor } from "../tailor/pool.js";
import { reviewJob } from "./review.js";
import { headerFor, loadTailorAssets, pdfPathFor, type TailorAssets } from "./tailor.js";

export interface RetailorResult {
  done: number;
  failed: number;
  left: number;
  stoppedByLimit: boolean;
}

/**
 * Waiting (posted) reviews whose resume is not from the pool yet. With a model, also the ones rebuilt without one
 * (code order and the fixed summary): they get the model's pick and summary, and the new PDF reaches Slack once.
 */
export function needsRetailor(store: JobStore, withModel = true) {
  // also a pool resume built under older rules (a posting's tool or number as her headline, a summary today's gate
  // refuses), and also the ones she sends herself ("manual") or has approved: that PDF is what gets attached
  const waiting = [...store.inState("posted"), ...store.inState("manual"), ...store.inState("approved")];
  return waiting.filter((r) => r.tailor && (r.tailor.mode !== "pool" || (withModel && r.tailor.noModel) || (r.tailor.rules ?? 1) < POOL_RULES) && r.description.trim());
}

export async function retailorStep(
  cfg: Config,
  store: JobStore,
  llm: Llm,
  slack: Slack | undefined,
  opts: { max?: number; parallel?: number; assets?: TailorAssets; noModel?: boolean } = {},
): Promise<RetailorResult> {
  const assets = opts.assets ?? loadTailorAssets(cfg.profileDir);
  const out: RetailorResult = { done: 0, failed: 0, left: 0, stoppedByLimit: false };
  if (cfg.profile.tailor.mode !== "pool" || !assets.pool) return out;
  const all = needsRetailor(store, !opts.noModel);
  const queue = all.slice(0, opts.max ?? all.length);
  const header = headerFor(cfg);
  const one = async (rec: (typeof queue)[number]) => {
    try {
      const r = await poolTailor(llm, {
        jd: rec.description,
        title: rec.job.title,
        company: rec.job.company,
        base: assets.base,
        pool: assets.pool!,
        learn: assets.learn,
        header,
        noModel: opts.noModel,
      });
      const path = rec.tailor?.pdfPath ? join(cfg.root, rec.tailor.pdfPath) : pdfPathFor(cfg.profileDir, rec.id, cfg.profile.pdf.fileStem);
      mkdirSync(join(path, ".."), { recursive: true });
      writeFileSync(path, r.pdf);
      rec.tailor = { pdfPath: path.slice(cfg.root.length + 1), fastPath: false, checksPassed: r.problems.length === 0, problems: r.problems, mode: "pool", rules: POOL_RULES, ...(opts.noModel ? { noModel: true } : {}), picks: r.picks, coverage: r.coverage };
      rec.history.push({ state: rec.state, at: new Date().toISOString(), note: `resume rebuilt from her fixed resume${r.coverage ? `, covers ${r.coverage.pct}%` : ""}` });
      store.save(rec);
      if (slack && rec.slack && !rec.slack.removed) {
        const rj = reviewJob(rec);
        await slack
          .update(rec.slack.channel, rec.slack.ts, `${rj.title} · ${rj.company}`, reviewBlocks(rj, rec.id))
          .catch((e: unknown) => log.warn("review text not updated", { id: rec.id, error: String(e).slice(0, 80) }));
        await slack
          .upload(rec.slack.channel, rec.slack.ts, `${cfg.profile.pdf.fileStem}_Resume.pdf`, r.pdf, "New resume for this job (your fixed resume). This one is sent, not the earlier one.")
          .catch((e: unknown) => log.warn("new resume not uploaded to Slack", { id: rec.id, error: String(e).slice(0, 80) }));
      }
      out.done++;
    } catch (e) {
      if (e instanceof RateLimited) {
        out.stoppedByLimit = true;
        return;
      }
      out.failed++;
      log.error("retailor failed", { id: rec.id, error: (e as Error).message.split("\n")[0]!.slice(0, 160) });
    }
  };
  const worker = async () => {
    for (let rec = queue.shift(); rec && !out.stoppedByLimit; rec = queue.shift()) await one(rec);
  };
  await Promise.all(Array.from({ length: Math.max(1, opts.parallel ?? cfg.profile.tailor.parallel) }, () => worker()));
  out.left = needsRetailor(store, !opts.noModel).length;
  log.info("retailor step", { ...out });
  return out;
}
