/**
 * picked -> tailored. One resume per job, at most `tailorPerRun` full (model) tailorings per run; fast-path
 * resumes do not count. A rate limit stops new model work at once: the job stays "picked" for the next run.
 * Any other failure on one job is logged and that job stays "picked" too (retried next run, never guessed).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";
import { RateLimited, type Llm } from "../llm/llm.js";
import type { FixedSummaries } from "../tailor/fastpath.js";
import { parseBank, parseResume, type BankBullet, type Resume } from "../tailor/resume.js";
import type { Learned } from "../tailor/session.js";
import { NeedsFull, tailor } from "../tailor/tailor.js";

export interface TailorAssets {
  base: Resume;
  bank: BankBullet[];
  learn: Learned;
  fixed?: FixedSummaries;
}

export function loadTailorAssets(profileDir: string): TailorAssets {
  const read = (f: string) => readFileSync(join(profileDir, f), "utf8");
  const learn = parse(read("learned.yaml")) as Learned;
  const fx = join(profileDir, "fixed_summaries.yaml");
  let fixed: FixedSummaries | undefined;
  if (existsSync(fx)) {
    const f = parse(readFileSync(fx, "utf8")) as { approved?: boolean; ai?: string; noAi?: string };
    // the fast path is used only after she approved both versions (design 5)
    if (f.approved === true && f.ai?.includes("{title}") && f.noAi?.includes("{title}")) fixed = { ai: f.ai, noAi: f.noAi };
  }
  return { base: parseResume(read("base_resume.txt")), bank: parseBank(read("bullet_bank.tsv")), learn, fixed };
}

/** File name a recruiter sees: First_Last_Resume.pdf; the folder keeps one per job. */
export function pdfPathFor(profileDir: string, id: string, stem: string): string {
  const safe = id.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 120);
  return join(profileDir, "state", "pdf", safe, `${stem}_Resume.pdf`);
}

export interface TailorStepResult {
  done: number;
  fast: number;
  failed: number;
  stoppedByLimit: boolean;
}

export async function tailorStep(cfg: Config, store: JobStore, llm: Llm, assets = loadTailorAssets(cfg.profileDir)): Promise<TailorStepResult> {
  const { profile } = cfg;
  const header = {
    name: `${profile.person.firstName} ${profile.person.lastName}`,
    location: profile.pdf.locationLine,
    phone: profile.pdf.phone,
    email: profile.person.email,
  };
  const out: TailorStepResult = { done: 0, fast: 0, failed: 0, stoppedByLimit: false };
  let full = 0;
  for (const rec of store.inState("picked")) {
    if (full >= profile.limits.tailorPerRun && !assets.fixed) break;
    if (!rec.description.trim()) {
      store.move(rec, "failed", "posting has no description");
      out.failed++;
      continue;
    }
    try {
      const r = await tailor(llm, {
        jd: rec.description,
        company: rec.job.company,
        title: rec.job.title,
        base: assets.base,
        learn: assets.learn,
        bank: assets.bank,
        header,
        usePlan: profile.tailor.usePlan,
        oneCall: profile.tailor.oneCall,
        fixedSummaries: assets.fixed,
        onlyFast: full >= profile.limits.tailorPerRun,
      });
      if (!r.fastPath) full++;
      const path = pdfPathFor(cfg.profileDir, rec.id, profile.pdf.fileStem);
      mkdirSync(join(path, ".."), { recursive: true });
      writeFileSync(path, r.pdf);
      rec.tailor = { pdfPath: path.slice(cfg.root.length + 1), fastPath: r.fastPath, checksPassed: r.problems.length === 0, problems: r.problems };
      store.move(rec, "tailored", r.fastPath ? "fast path" : `${r.modelCalls} model calls`);
      out.done++;
      if (r.fastPath) out.fast++;
      log.info("tailored", { id: rec.id, fast: r.fastPath, calls: r.modelCalls, problems: r.problems.length });
    } catch (e) {
      if (e instanceof NeedsFull) continue; // per-run cap reached and this job needs the models: next run
      if (e instanceof RateLimited) {
        out.stoppedByLimit = true;
        log.warn("model limit reached; remaining jobs wait for the next run", { id: rec.id });
        break;
      }
      out.failed++;
      log.error("tailor failed", { id: rec.id, error: (e as Error).message.split("\n")[0]!.slice(0, 160) });
      // a job that keeps failing stops holding a place in the backlog (picked jobs count against new picks)
      rec.tailorFails = (rec.tailorFails ?? 0) + 1;
      if (rec.tailorFails >= 2) store.move(rec, "failed", `tailoring failed twice: ${(e as Error).message.slice(0, 80)}`);
      else store.save(rec);
    }
  }
  log.info("tailor step", { ...out, modelCalls: llm.usage.calls });
  return out;
}
