/**
 * Keeps the state folder small (it is checked out on every run): processed inbox files and the PDFs of jobs she
 * skipped are removed after two weeks. Sent applications keep their PDFs (also in #applied); git history keeps all.
 */
import { existsSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Config } from "../core/config.js";
import { log } from "../core/log.js";
import type { JobStore } from "../core/store.js";

const DAY = 86_400_000;

export function tidyStep(cfg: Config, store: JobStore, now = new Date(), keepDays = 14): number {
  const cut = now.getTime() - keepDays * DAY;
  let n = 0;
  const inbox = join(cfg.profileDir, "state", "inbox");
  for (const dir of [join(inbox, "done"), join(inbox, "drafts", "done")]) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      // names start with the time: 2026-12-09T16-30-12-970Z-...
      const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})/.exec(f);
      if (m && Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`) < cut) {
        rmSync(join(dir, f));
        n++;
      }
    }
  }
  for (const rec of store.inState("skipped")) {
    const at = Date.parse(rec.history.at(-1)?.at ?? "");
    const pdf = rec.tailor?.pdfPath;
    if (!pdf || !(at < cut)) continue;
    const folder = join(cfg.root, dirname(pdf));
    if (!dirname(folder).endsWith(join("state", "pdf")) || !existsSync(folder)) continue; // only that job's own folder
    rmSync(folder, { recursive: true, force: true });
    n++;
  }
  if (n) log.info("tidy", { removed: n });
  return n;
}
