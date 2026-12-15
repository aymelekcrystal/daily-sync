/**
 * When the last full run took new jobs (state/slot.json). GitHub starts scheduled runs hours late at busy times and
 * the Slack watcher then starts a backup run; when the late one arrives as well, it must not take a second batch
 * (that used up the day's cap in the morning and left the evening run, with fresher postings, nothing to do).
 * A run she starts by hand always takes jobs.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const file = (stateDir: string) => join(stateDir, "slot.json");

/** run.yml's cron times (UTC hour, minute): keep in step with .github/workflows/run.yml. */
export const RUN_SLOTS_UTC: [number, number][] = [
  [2, 17],
  [14, 17],
];

/** The latest cron time at or before `now` (a scheduled run belongs to it, however late GitHub starts it). */
export function slotStart(now: number, slots = RUN_SLOTS_UTC): number {
  const d = new Date(now);
  const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const times = [-86_400_000, 0].flatMap((off) => slots.map(([h, m]) => day + off + (h * 60 + m) * 60_000));
  return Math.max(...times.filter((x) => x <= now));
}

/**
 * A scheduled run takes no new jobs when a run already took them for its slot (2026-12-15: the 02:17 schedule
 * started at 11:25, nine hours late, after the backup run of 02:20 had done the slot, and tailored a second batch),
 * or within `hours` of the last pick.
 */
export function slotTaken(stateDir: string, event: string | undefined, now = Date.now(), hours = 5): boolean {
  if (event !== "schedule" || !existsSync(file(stateDir))) return false;
  try {
    const at = Date.parse((JSON.parse(readFileSync(file(stateDir), "utf8")) as { pickedAt?: string }).pickedAt ?? "");
    return now - at < hours * 3_600_000 || at >= slotStart(now) - 10 * 60_000;
  } catch {
    return false;
  }
}

export function markSlot(stateDir: string, now = new Date()): void {
  writeFileSync(file(stateDir), JSON.stringify({ pickedAt: now.toISOString() }) + "\n");
}
