/**
 * When the last full run took new jobs (state/slot.json). GitHub starts scheduled runs hours late at busy times and
 * the Slack watcher then starts a backup run; when the late one arrives as well, it must not take a second batch
 * (that used up the day's cap in the morning and left the evening run, with fresher postings, nothing to do).
 * A run she starts by hand always takes jobs.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const file = (stateDir: string) => join(stateDir, "slot.json");

export function slotTaken(stateDir: string, event: string | undefined, now = Date.now(), hours = 5): boolean {
  if (event !== "schedule" || !existsSync(file(stateDir))) return false;
  try {
    const at = Date.parse((JSON.parse(readFileSync(file(stateDir), "utf8")) as { pickedAt?: string }).pickedAt ?? "");
    return now - at < hours * 3_600_000;
  } catch {
    return false;
  }
}

export function markSlot(stateDir: string, now = new Date()): void {
  writeFileSync(file(stateDir), JSON.stringify({ pickedAt: now.toISOString() }) + "\n");
}
