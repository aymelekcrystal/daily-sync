/**
 * Actions minutes guard (design 2): a monthly counter in the state folder. Every workflow spends minutes (tests,
 * quick runs, drafts), so at the start of a run the counter is raised to what this month's runs really took
 * (read with the run's own token; GitHub's billing API would need another token). Past the stop line no new work
 * starts; she is told once.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

interface Minutes {
  month: string;
  minutes: number;
  warned?: boolean;
}

export class MinutesGuard {
  private file: string;
  private m: Minutes;
  constructor(stateDir: string, now = new Date()) {
    this.file = join(stateDir, "minutes.json");
    const month = now.toISOString().slice(0, 7);
    const old = existsSync(this.file) ? (JSON.parse(readFileSync(this.file, "utf8")) as Minutes) : null;
    this.m = old && old.month === month ? old : { month, minutes: 0 };
  }
  get used(): number {
    return this.m.minutes;
  }
  over(stop: number): boolean {
    return this.m.minutes >= stop;
  }
  /** GitHub bills each job in whole minutes, rounded up. */
  add(ms: number): void {
    this.m.minutes += Math.max(1, Math.ceil(ms / 60000));
    writeFileSync(this.file, JSON.stringify(this.m) + "\n");
  }
  /** This month's runs of every workflow in this repository, each rounded up to whole minutes. */
  async syncFromGitHub(now = new Date()): Promise<void> {
    const token = process.env.GH_TOKEN;
    const repo = process.env.GITHUB_REPOSITORY;
    if (!token || !repo) return;
    let total = 0;
    try {
      for (let page = 1; page <= 20; page++) {
        const r = await fetch(`https://api.github.com/repos/${repo}/actions/runs?per_page=100&page=${page}&created=%3E%3D${this.m.month}-01`, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
        });
        if (!r.ok) return;
        const runs = ((await r.json()) as { workflow_runs: { run_started_at?: string; updated_at: string; status: string }[] }).workflow_runs;
        for (const w of runs) {
          if (!w.run_started_at) continue;
          const end = w.status === "completed" ? Date.parse(w.updated_at) : now.getTime();
          total += Math.max(1, Math.ceil((end - Date.parse(w.run_started_at)) / 60000));
        }
        if (runs.length < 100) break;
      }
    } catch {
      return; // keep our own count
    }
    if (total > this.m.minutes) {
      this.m.minutes = total;
      writeFileSync(this.file, JSON.stringify(this.m) + "\n");
    }
  }

  shouldWarn(stop: number): boolean {
    if (!this.over(stop) || this.m.warned) return false;
    this.m.warned = true;
    writeFileSync(this.file, JSON.stringify(this.m) + "\n");
    return true;
  }
}
