/**
 * The bridge to her Chrome extension (2026-12-09):
 *   - queue.json: every job waiting for her (or for her browser), with the drafted answers per question and where
 *     its tailored resume / cover letter are, plus her answer bank; the extension reads it to fill a form at once;
 *   - inbox/: what the extension writes back when she presses Submit herself: the answers she typed (learned for
 *     next time) and that the job was sent. Processed at the start of every run.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { addExamples, isDraftable } from "../forms/draft.js";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";
import { questionKey } from "../forms/answers.js";
import { Ledger } from "../pick/ledger.js";
import type { Slack } from "../slack/client.js";
import { decidedBlocks } from "../slack/review.js";
import { learnAnswers, reviewJob } from "./review.js";

export function writeQueue(cfg: Config, store: JobStore): number {
  const p = cfg.profile;
  const jobs = store.inState("posted", "approved", "manual").map((r) => ({
    id: r.id,
    state: r.state,
    company: r.job.company,
    title: r.job.title,
    url: r.form?.url ?? r.job.url,
    resume: r.tailor?.pdfPath,
    cover: r.form?.coverPath,
    items: (r.form?.items ?? []).map((i) => ({ n: i.n, label: i.label, type: i.type, required: i.required, answer: i.answer, drafted: i.drafted })),
  }));
  const bank: Record<string, string> = {
    "first name": p.person.firstName,
    "last name": p.person.lastName,
    "full name": `${p.person.firstName} ${p.person.lastName}`,
    name: `${p.person.firstName} ${p.person.lastName}`,
    email: p.person.email,
    "email address": p.person.email,
    phone: p.person.phone.display,
    "phone number": p.person.phone.display,
    city: p.person.city,
    state: p.person.state,
    country: p.person.country ?? "United States",
    location: `${p.person.city}, ${p.person.state}`,
    linkedin: p.person.linkedin ?? "",
    "linkedin profile": p.person.linkedin ?? "",
    ...cfg.answers.learned,
  };
  const out = join(cfg.profileDir, "state", "queue.json");
  writeFileSync(out, JSON.stringify({ updated: new Date().toISOString(), resumeStem: p.pdf.fileStem, jobs, bank }, null, 1) + "\n");
  return jobs.length;
}

const Inbox = z.object({
  job: z.string().default(""),
  url: z.string().default(""),
  submittedAt: z.string(),
  /** true only when the site showed its confirmation after she pressed Submit */
  sent: z.boolean().default(false),
  answers: z.array(z.object({ label: z.string(), value: z.string(), drafted: z.boolean().optional() })).default([]),
});

/** Never learned: passwords, ids, dates of birth and the like, and open "why us" texts that are per company. */
const NEVER = /password|social security|\bssn\b|date of birth|\bdob\b|driver'?s? licen[cs]e|passport|why (do you|are you|us|this)|cover letter|tell us about|link to (this )?(job|posting|position)|job (link|url)/i;

export async function processInbox(cfg: Config, store: JobStore, slack?: Slack): Promise<number> {
  const dir = join(cfg.profileDir, "state", "inbox");
  if (!existsSync(dir)) return 0;
  const done = join(dir, "done");
  mkdirSync(done, { recursive: true });
  const learned: Record<string, string> = {};
  const ledger = new Ledger(join(cfg.profileDir, "ledger.json"));
  let n = 0;
  // inbox/*.json = she sent it (starts the quick workflow); inbox/answers/*.json = answers saved while typing (no run of its own)
  const ans = join(dir, "answers");
  const files = [
    ...readdirSync(dir).filter((x) => x.endsWith(".json")).map((x) => ({ f: x, path: join(dir, x) })),
    ...(existsSync(ans) ? readdirSync(ans).filter((x) => x.endsWith(".json")).map((x) => ({ f: x, path: join(ans, x) })) : []),
  ].sort((a, b) => a.f.localeCompare(b.f));
  for (const { f, path } of files) {
    try {
      const m = Inbox.parse(JSON.parse(readFileSync(path, "utf8")));
      const times: Record<string, number> = {};
      for (const a of m.answers) times[questionKey(a.label)] = (times[questionKey(a.label)] ?? 0) + 1;
      // written questions (her rewrite of a draft, or her own essay): kept as voice examples for future drafts
      const essays = m.answers.filter((a) => a.drafted || (a.value.trim().length > 150 && isDraftable({ label: a.label, type: "textarea" })));
      addExamples(join(cfg.profileDir, "essay_examples.json"), essays.map((a) => ({ question: a.label, answer: a.value.trim() })));
      for (const a of m.answers) {
        if (essays.includes(a)) continue;
        if ((times[questionKey(a.label)] ?? 0) > 1) continue; // one question text for several boxes: ambiguous
        const v = a.value.trim();
        if (!v || v.length > 500 || NEVER.test(a.label) || /^(true|false|on)$/i.test(v)) continue;
        learned[questionKey(a.label)] = v;
      }
      const rec = store.all().find((r) => r.id === m.job);
      if (m.sent && rec && ["posted", "approved", "manual"].includes(rec.state)) {
        if (rec.state === "posted" || rec.state === "approved") store.move(rec, "manual", "she finished it in her browser");
        store.move(rec, "submitted", "sent by her (extension)");
        ledger.add({ id: rec.id, company: rec.job.company, title: rec.job.title, url: rec.job.url, appliedAt: m.submittedAt, source: "manual" });
        if (slack && rec.slack) await slack.update(rec.slack.channel, rec.slack.ts, `${rec.job.title} · ${rec.job.company}`, decidedBlocks(reviewJob(rec), ":white_check_mark: Sent by you (browser)")).catch(() => {});
      }
      n++;
    } catch (e) {
      log.warn("inbox file skipped", { file: f, error: (e as Error).message.slice(0, 100) });
    }
    renameSync(path, join(done, f));
  }
  if (n) {
    ledger.save();
    learnAnswers(join(cfg.profileDir, "answers.yaml"), learned);
    log.info("inbox", { files: n, learned: Object.keys(learned).length });
  }
  return n;
}
