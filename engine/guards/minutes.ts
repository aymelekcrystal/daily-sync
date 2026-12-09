/**
 * Actions minutes guard (design 2): the run keeps its own monthly counter in the state folder (GitHub's billing
 * API needs another token and lags). Past the stop line no new work starts; she is told once.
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
  shouldWarn(stop: number): boolean {
    if (!this.over(stop) || this.m.warned) return false;
    this.m.warned = true;
    writeFileSync(this.file, JSON.stringify(this.m) + "\n");
    return true;
  }
}
