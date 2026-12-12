/**
 * Read-only rehearsal of the prepare step on jobs that already wait in Slack: a copy of the job files goes
 * through the real prepare code (open the form, read, answer, fill; never submits, no Claude, no Slack, nothing
 * saved) and the outcome is printed next to what the live record says. Used to check a reader change on real
 * pages before it goes live.
 * Usage (page-probe workflow, url = "survey"): tsx scripts/form-survey.ts [filter regex on id/ats] [max]
 */
import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../engine/core/config.js";
import { JobStore } from "../engine/core/store.js";
import type { JobRecord } from "../engine/core/types.js";
import { prepareStep } from "../engine/steps/prepare.js";
import { reviewJob } from "../engine/steps/review.js";
import { readyToSubmit } from "../engine/slack/review.js";

const filter = new RegExp(process.argv[2] || ".", "i");
const max = Number(process.argv[3] || 500);
const cfg = loadConfig();
const tmp = mkdtempSync(join(tmpdir(), "survey-"));
cpSync(join(cfg.profileDir, "state", "jobs"), join(tmp, "jobs"), { recursive: true });
const store = new JobStore(tmp);

const verdict = (r: JobRecord): string => {
  if (r.form?.closed) return "closed";
  if (r.form?.manual) return `manual: ${r.form.manual}`;
  const rj = reviewJob(r);
  if (readyToSubmit(rj, new Map())) return "ready";
  const open = rj.items.filter((i) => i.required && (i.answer === undefined || i.fillFailed));
  return `open ${open.length}: ${open.map((i) => `${i.fillFailed ? "[fill] " : ""}${i.label.slice(0, 60)}`).join(" | ")}`;
};

const was = new Map<string, string>();
for (const rec of store.inState("posted", "manual").filter((r) => filter.test(`${r.id} ${r.form?.ats ?? r.job.ats}`)).slice(0, max)) {
  was.set(rec.id, verdict(rec));
  rec.state = "tailored";
  store.save(rec);
}
console.log(`survey: ${was.size} jobs`);
await prepareStep(cfg, store, { parallel: 4 });
const count: Record<string, number> = {};
const kind = (v: string) => v.split(/[ :]/)[0]!;
for (const [id, before] of was) {
  const rec = store.get(id)!;
  const now = verdict(rec);
  count[`${kind(before)} -> ${kind(now)}`] = (count[`${kind(before)} -> ${kind(now)}`] ?? 0) + 1;
  console.log(JSON.stringify({ id, ats: rec.form?.ats, n: rec.form?.items.length ?? 0, was: before.slice(0, 80), now: now.slice(0, 400), url: rec.form?.url?.slice(0, 110) }));
}
console.log("totals:", JSON.stringify(count, null, 1));
