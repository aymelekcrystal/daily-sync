/**
 * Build-time side-by-side (design 5, build step 3): 5 real postings x 3 variants, for her to review.
 *   A: plan step on, two writing calls (the page's current flow)
 *   B: plan step off, two writing calls
 *   C: plan step on, bullets and summary in one call
 * Output: side-by-side/<n>-<company>/<variant>.pdf + report.md (text, checks, model calls, tokens).
 * Runs only in GitHub Actions with CLAUDE_CODE_OAUTH_TOKEN (her subscription, official CLI).
 * Usage: tsx scripts/side-by-side.ts [jobId ...]   (no ids: picks 5 varied postings from the feed)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../engine/core/config.js";
import { ClaudeCli } from "../engine/llm/claude-cli.js";
import { loadFeed } from "../engine/pick/feed.js";
import { loadTailorAssets } from "../engine/steps/tailor.js";
import { tailor } from "../engine/tailor/tailor.js";
import type { FeedJob } from "../engine/core/types.js";

const VARIANTS = [
  { key: "A-plan-two-calls", usePlan: true, oneCall: false },
  { key: "B-no-plan-two-calls", usePlan: false, oneCall: false },
  { key: "C-plan-one-call", usePlan: true, oneCall: true },
] as const;

function choose(jobs: FeedJob[], desc: Record<string, string>, ids: string[]): FeedJob[] {
  if (ids.length) return ids.map((id) => jobs.find((j) => j.id === id)).filter((j): j is FeedJob => !!j);
  const ok = jobs
    .filter((j) => j.kind === "ok" && (desc[j.id] ?? "").length > 1500)
    .sort((a, b) => b.posted.localeCompare(a.posted));
  const out: FeedJob[] = [];
  const seen = new Set<string>();
  const take = (f: (j: FeedJob) => boolean, n: number) => {
    for (const j of ok) {
      if (out.length >= 5 || n <= 0) break;
      if (seen.has(j.company) || !f(j)) continue;
      out.push(j);
      seen.add(j.company);
      n--;
    }
  };
  take((j) => j.ai, 2); // AI-heavy postings test the AI bullet rules
  take((j) => /sdet|automation/i.test(j.title), 2);
  take(() => true, 5);
  return out;
}

async function main(): Promise<void> {
  const cfg = loadConfig();
  const p = cfg.profile;
  const feed = await loadFeed(p.feed.jobsUrl, p.feed.descUrl);
  const jobs = choose(feed.jobs, feed.desc, process.argv.slice(2));
  const assets = loadTailorAssets(cfg.profileDir);
  const header = { name: `${p.person.firstName} ${p.person.lastName}`, location: p.pdf.locationLine, phone: p.pdf.phone, email: p.person.email };
  const root = join(cfg.root, "side-by-side");
  const report: string[] = ["# Side-by-side", ""];
  for (const [n, j] of jobs.entries()) {
    const dir = join(root, `${n + 1}-${j.company.replace(/[^a-zA-Z0-9]+/g, "_").slice(0, 40)}`);
    mkdirSync(dir, { recursive: true });
    report.push(`## ${n + 1}. ${j.title} at ${j.company}`, j.url, "");
    for (const v of VARIANTS) {
      const llm = new ClaudeCli({ models: p.tailor.models });
      const t0 = Date.now();
      try {
        const r = await tailor(llm, { jd: feed.desc[j.id]!, company: j.company, title: j.title, base: assets.base, learn: assets.learn, bank: assets.bank, header, usePlan: v.usePlan, oneCall: v.oneCall });
        writeFileSync(join(dir, `${v.key}.pdf`), r.pdf);
        const u = llm.usage;
        report.push(`### ${v.key}`, `calls ${u.calls}, tokens in ${u.inputTokens} / out ${u.outputTokens}, ${Math.round((Date.now() - t0) / 1000)}s, open checks ${r.problems.length}`, "");
        report.push(`**Summary:** ${r.resume.summary}`, "", `**Skills:**`, ...r.resume.skills.map((s) => `- ${s}`), "");
        for (const job of r.resume.jobs) report.push(`**${job.title}, ${job.company}**`, ...job.bullets.map((b) => `- ${b}`), "");
        if (r.problems.length) report.push("**Open checks:**", ...r.problems.map((x) => `- ${x}`), "");
      } catch (e) {
        report.push(`### ${v.key}`, `FAILED: ${(e as Error).message.slice(0, 200)}`, "");
        if ((e as Error).name === "RateLimited") break;
      }
      writeFileSync(join(root, "report.md"), report.join("\n"));
    }
  }
  console.log(`side-by-side: ${jobs.length} postings written to side-by-side/`);
}

main().catch((e: unknown) => {
  console.error((e as Error).message.split("\n")[0]);
  process.exit(1);
});
