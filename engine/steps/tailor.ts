/**
 * picked -> tailored. One resume per job, at most `tailorPerRun` full (model) tailorings per run, `tailor.parallel`
 * of them at the same time; fast-path resumes do not count. A rate limit stops new model work at once: the job stays "picked" for the next run.
 * Any other failure on one job is logged and that job stays "picked" too (retried next run, never guessed).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";
import { formTarget } from "../forms/adapters.js";
import { RateLimited, type Llm } from "../llm/llm.js";
import type { FixedSummaries } from "../tailor/fastpath.js";
import { parseBank, parseResume, type BankBullet, type Resume } from "../tailor/resume.js";
import type { Learned } from "../tailor/session.js";
import { NeedsFull, tailor } from "../tailor/tailor.js";
import { parsePool, POOL_RULES, poolTailor, type Pool } from "../tailor/pool.js";

export interface TailorAssets {
  base: Resume;
  bank: BankBullet[];
  learn: Learned;
  fixed?: FixedSummaries;
  /** Her approved bullets (pool mode); missing = the rewrite flow is used. */
  pool?: Pool;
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
  const pool = existsSync(join(profileDir, "bullet_pool.yaml")) ? parsePool(read("bullet_pool.yaml")) : undefined;
  return { base: parseResume(read("base_resume.txt")), bank: parseBank(read("bullet_bank.tsv")), learn, fixed, pool };
}

/** File name a recruiter sees: First_Last_Resume.pdf; the folder keeps one per job. */
export function pdfPathFor(profileDir: string, id: string, stem: string): string {
  const safe = id.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 120);
  return join(profileDir, "state", "pdf", safe, `${stem}_Resume.pdf`);
}

/** The resume header: name, location line, phone, email (no LinkedIn, her rule). */
export function headerFor(cfg: Config) {
  const { profile } = cfg;
  return { name: `${profile.person.firstName} ${profile.person.lastName}`, location: profile.pdf.locationLine, phone: profile.pdf.phone, email: profile.person.email };
}

export interface TailorStepResult {
  done: number;
  fast: number;
  failed: number;
  stoppedByLimit: boolean;
  /** Postings found closed before any writing was spent on them. */
  closed: number;
}

export interface TailorStepOptions {
  /** One page load per job before its resume is written: a closed posting costs no model calls. */
  isClosed?: (url: string) => Promise<boolean>;
  /** How long to wait after a burst limit before going on two at a time (default 45 s). */
  limitWaitMs?: number;
}

/** Counts one job's own calls while several jobs share the model at once. */
function ownCounter(llm: Llm): Llm {
  const w: Llm = {
    name: llm.name,
    usage: { calls: 0, inputTokens: 0, outputTokens: 0 },
    text: async (prompt, tier) => {
      const t = await llm.text(prompt, tier);
      w.usage.calls++;
      return t;
    },
  };
  return w;
}

export async function tailorStep(cfg: Config, store: JobStore, llm: Llm, assets = loadTailorAssets(cfg.profileDir), opts: TailorStepOptions = {}): Promise<TailorStepResult> {
  const { profile } = cfg;
  const header = headerFor(cfg);
  const out: TailorStepResult = { done: 0, fast: 0, failed: 0, stoppedByLimit: false, closed: 0 };
  // writing slots left in this run: a job takes one when it starts and gives it back if it turns out fast-path
  let slots = profile.limits.tailorPerRun;
  const wide = profile.tailor.parallel > 2;
  let slow = false;
  const queue = store.inState("picked");
  const usePool = profile.tailor.mode === "pool" && !!assets.pool;

  async function one(rec: (typeof queue)[number]): Promise<void> {
    if (opts.isClosed && slots > 0) {
      const url = formTarget(rec.job)?.url ?? rec.job.url;
      if (await opts.isClosed(url).catch(() => false)) {
        rec.form = { ats: rec.job.ats, url, fieldsHash: "", questions: [], items: [], closed: true };
        store.move(rec, "skipped", "the posting is closed");
        out.closed++;
        return;
      }
    }
    const full = slots > 0;
    if (usePool && !full) return; // one call per resume, the per-run cap still holds
    if (!full && (!assets.fixed || rec.needsFull)) return; // no writing slot left and the fast path cannot help
    if (!rec.description.trim()) {
      store.move(rec, "failed", "posting has no description");
      out.failed++;
      return;
    }
    if (full) slots--;
    if (usePool) {
      try {
        const r = await poolTailor(ownCounter(llm), { jd: rec.description, title: rec.job.title, company: rec.job.company, base: assets.base, pool: assets.pool!, learn: assets.learn, header });
        const path = pdfPathFor(cfg.profileDir, rec.id, profile.pdf.fileStem);
        mkdirSync(join(path, ".."), { recursive: true });
        writeFileSync(path, r.pdf);
        rec.tailor = { pdfPath: path.slice(cfg.root.length + 1), fastPath: false, checksPassed: r.problems.length === 0, problems: r.problems, mode: "pool", rules: POOL_RULES, picks: r.picks, coverage: r.coverage };
        delete rec.analysis;
        delete rec.needsFull;
        store.move(rec, "tailored", `fixed resume, ${r.modelCalls} model call${r.modelCalls === 1 ? "" : "s"}${r.coverage ? `, covers ${r.coverage.pct}%` : ""}`);
        out.done++;
        log.info("tailored", { id: rec.id, mode: "pool", calls: r.modelCalls, coverage: r.coverage?.pct ?? -1, fixedSummary: r.summaryFallback });
      } catch (e) {
        if (full) slots++;
        if (e instanceof RateLimited && wide && !slow) {
          // the same one-time wait as below: a short burst limit is not the plan's limit (one refused call left six
          // picked postings waiting twelve hours)
          slow = true;
          log.warn("model limit while writing many resumes at once: waiting, then two at a time", { id: rec.id });
          queue.unshift(rec);
          await new Promise((ok) => setTimeout(ok, opts.limitWaitMs ?? (process.env.VITEST ? 0 : 45_000)));
          return;
        }
        if (e instanceof RateLimited) {
          if (!out.stoppedByLimit) log.warn("model limit reached; remaining jobs wait for the next run", { id: rec.id });
          out.stoppedByLimit = true;
          return;
        }
        out.failed++;
        log.error("tailor failed", { id: rec.id, error: (e as Error).message.split("\n")[0]!.slice(0, 160) });
        rec.tailorFails = (rec.tailorFails ?? 0) + 1;
        if (rec.tailorFails >= 2) store.move(rec, "failed", `tailoring failed twice: ${(e as Error).message.slice(0, 80)}`);
        else store.save(rec);
      }
      return;
    }
    try {
      const r = await tailor(ownCounter(llm), {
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
        onlyFast: !full,
        analysis: rec.analysis,
        onAnalysis: (raw) => (rec.analysis = raw),
      });
      if (full && r.fastPath) slots++;
      const path = pdfPathFor(cfg.profileDir, rec.id, profile.pdf.fileStem);
      mkdirSync(join(path, ".."), { recursive: true });
      writeFileSync(path, r.pdf);
      rec.tailor = { pdfPath: path.slice(cfg.root.length + 1), fastPath: r.fastPath, checksPassed: r.problems.length === 0, problems: r.problems };
      delete rec.analysis;
      delete rec.needsFull;
      store.move(rec, "tailored", r.fastPath ? "fast path" : `${r.modelCalls} model calls`);
      out.done++;
      if (r.fastPath) out.fast++;
      log.info("tailored", { id: rec.id, fast: r.fastPath, calls: r.modelCalls, problems: r.problems.length });
    } catch (e) {
      if (full) slots++; // a failed job did not use its slot
      if (e instanceof NeedsFull) {
        // per-run cap reached and this job needs the models: it waits, and its analysis is kept for that run
        rec.needsFull = true;
        store.save(rec);
        return;
      }
      if (e instanceof RateLimited && wide && !slow) {
        // many resumes at once can trip a short burst limit that is not the plan's limit: wait once, go on two at a
        // time, and stop for real only if the limit answers again
        slow = true;
        log.warn("model limit while writing many resumes at once: waiting, then two at a time", { id: rec.id });
        queue.unshift(rec);
        if (rec.analysis) store.save(rec);
        await new Promise((ok) => setTimeout(ok, opts.limitWaitMs ?? (process.env.VITEST ? 0 : 45_000)));
        return;
      }
      if (e instanceof RateLimited) {
        if (!out.stoppedByLimit) log.warn("model limit reached; remaining jobs wait for the next run", { id: rec.id });
        out.stoppedByLimit = true;
        if (rec.analysis) store.save(rec);
        return;
      }
      out.failed++;
      log.error("tailor failed", { id: rec.id, error: (e as Error).message.split("\n")[0]!.slice(0, 160) });
      // a job that keeps failing stops holding a place in the backlog (picked jobs count against new picks)
      rec.tailorFails = (rec.tailorFails ?? 0) + 1;
      if (rec.tailorFails >= 2) store.move(rec, "failed", `tailoring failed twice: ${(e as Error).message.slice(0, 80)}`);
      else store.save(rec);
    }
  }

  // several resumes at once (profile tailor.parallel): the run takes a fraction of the Actions minutes
  const worker = async (k: number) => {
    for (let rec = queue.shift(); rec && !out.stoppedByLimit; rec = queue.shift()) {
      await one(rec);
      if (slow && k >= 2) return; // after a burst limit only two workers go on
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, profile.tailor.parallel) }, (_, k) => worker(k)));
  log.info("tailor step", { ...out, modelCalls: llm.usage.calls });
  return out;
}
