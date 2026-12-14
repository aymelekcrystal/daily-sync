/**
 * Rehearse the fit check (engine/pick/fit.ts) on what is waiting now: prints each verdict, saves and deletes nothing.
 * Dispatched through page-probe.yml with url "fit" (needs CLAUDE_CODE_OAUTH_TOKEN). Extra job ids are judged too.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../engine/core/config.js";
import { JobStore } from "../engine/core/store.js";
import { ClaudeCli } from "../engine/llm/claude-cli.js";
import { backgroundOf, candidateOf, judgeFit } from "../engine/pick/fit.js";
import { tasteFrom } from "../engine/pick/taste.js";

const cfg = loadConfig();
const store = new JobStore(join(cfg.profileDir, "state"));
const extra = process.argv.slice(2).filter(Boolean);
const recs = [
  ...store.all().filter((r) => extra.some((x) => r.id.includes(x))),
  ...store.inState("posted", "manual").filter((r) => r.slack && !r.slack.applied),
  ...store.inState("picked"),
];
const llm = new ClaudeCli({ models: cfg.profile.tailor.models });
const background = backgroundOf(readFileSync(join(cfg.profileDir, "base_resume.txt"), "utf8"));
const t0 = Date.now();
const { verdicts, errors } = await judgeFit(llm, background, tasteFrom(store.all()), recs.map((r) => candidateOf(r.job, r.description)), "write", new Date(), { twice: true });
for (const r of recs) {
  const v = verdicts.get(r.id);
  console.log(`${v ? (v.thin ? "THIN" : v.unsure ? "UNSR" : v.ok ? "FIT " : "NO  ") : "??  "} ${r.state.padEnd(9)} ${r.job.title.slice(0, 60)} · ${r.job.company.slice(0, 30)} :: ${v?.why ?? ""}`);
}
const no = [...verdicts.values()].filter((v) => !v.ok).length;
const unsure = [...verdicts.values()].filter((v) => v.unsure).length;
console.log(`SUMMARY judged=${verdicts.size} of ${recs.length} no=${no} fit=${verdicts.size - no} (unsure=${unsure}) errors=${errors.length} seconds=${Math.round((Date.now() - t0) / 1000)} calls=${llm.usage.calls} out=${llm.usage.outputTokens}`);
for (const e of errors) console.log("ERROR", e);
