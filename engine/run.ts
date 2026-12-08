/**
 * Entry point. Usage: tsx engine/run.ts <step> [--dry-run]
 * Steps run in the order the schedule gives them; each step only touches jobs in its own input state,
 * so a crashed run simply continues next time.
 */
import { join } from "node:path";
import { loadConfig } from "./core/config.js";
import { log } from "./core/log.js";
import { JobStore } from "./core/store.js";
import { pickStep } from "./steps/pick.js";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const step = args.find((a) => !a.startsWith("--")) ?? "help";

async function main(): Promise<void> {
  const cfg = loadConfig();
  const store = new JobStore(join(cfg.profileDir, "state"));
  switch (step) {
    case "pick":
      await pickStep(cfg, store, { dryRun });
      break;
    default:
      console.log("steps: pick");
  }
}

main().catch((e: unknown) => {
  log.error("run failed", { step, error: (e as Error).message.split("\n")[0]!.slice(0, 200) });
  process.exit(1);
});
