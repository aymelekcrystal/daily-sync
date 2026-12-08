import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { TRANSITIONS, type JobRecord, type JobState, type FeedJob } from "./types.js";

/**
 * One small JSON file per job under <dir>/jobs/. Writes are atomic (temp file + rename) so a crash never
 * leaves half a file. The state machine refuses illegal moves, which is what keeps a job from running twice.
 */
export class JobStore {
  readonly dir: string;

  constructor(stateDir: string) {
    this.dir = join(stateDir, "jobs");
    mkdirSync(this.dir, { recursive: true });
  }

  static fileName(id: string): string {
    const slug = id.replace(/[^A-Za-z0-9]+/g, "-").slice(0, 60);
    return `${slug}-${createHash("sha256").update(id).digest("hex").slice(0, 8)}.json`;
  }

  path(id: string): string {
    return join(this.dir, JobStore.fileName(id));
  }

  has(id: string): boolean {
    return existsSync(this.path(id));
  }

  get(id: string): JobRecord | undefined {
    return this.has(id) ? (JSON.parse(readFileSync(this.path(id), "utf8")) as JobRecord) : undefined;
  }

  all(): JobRecord[] {
    return readdirSync(this.dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(join(this.dir, f), "utf8")) as JobRecord);
  }

  inState(...states: JobState[]): JobRecord[] {
    return this.all().filter((r) => states.includes(r.state));
  }

  save(rec: JobRecord): void {
    const p = this.path(rec.id);
    const tmp = p + ".tmp";
    writeFileSync(tmp, JSON.stringify(rec, null, 1) + "\n");
    renameSync(tmp, p);
  }

  create(job: FeedJob, description: string, now = new Date()): JobRecord {
    if (this.has(job.id)) throw new Error(`job already exists: ${job.id}`);
    const rec: JobRecord = { id: job.id, state: "picked", job, description, history: [{ state: "picked", at: now.toISOString() }] };
    this.save(rec);
    return rec;
  }

  move(rec: JobRecord, to: JobState, note?: string, now = new Date()): JobRecord {
    if (!TRANSITIONS[rec.state].includes(to)) throw new Error(`illegal move ${rec.state} -> ${to} for ${rec.id}`);
    rec.state = to;
    rec.history.push({ state: to, at: now.toISOString(), ...(note ? { note } : {}) });
    this.save(rec);
    return rec;
  }
}
