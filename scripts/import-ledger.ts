/**
 * One-time import of past applications from QA-Job-Finder's applied.json into profile/ledger.json.
 * Usage: npx tsx scripts/import-ledger.ts <path/to/applied.json>
 * Safe to run again: entries already in the ledger (same source + company + title + date) are not added twice.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { Ledger } from "../engine/pick/ledger.js";

const App = z.object({
  company: z.string(),
  title: z.string().nullable(),
  reqId: z.string().nullable(),
  date: z.string(),
  source: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
});
const File = z.object({ applications: z.array(App) });

const src = process.argv[2];
if (!src) throw new Error("usage: import-ledger.ts <applied.json>");
const apps = File.parse(JSON.parse(readFileSync(src, "utf8"))).applications;
const ledger = new Ledger(join(process.cwd(), "profile/ledger.json"));
const key = (c: string, t: string, d: string) => `${c}|${t}|${d}`.toLowerCase();
const have = new Set(ledger.entries.map((e) => key(e.company, e.title, e.appliedAt)));
let added = 0;
for (const a of apps) {
  const title = a.title ?? ""; // empty title = role unknown: the picker treats that company as "uncertain"
  if (have.has(key(a.company, title, a.date))) continue;
  ledger.add({
    company: a.company,
    title,
    ...(a.url ? { url: a.url } : {}),
    ...(a.reqId && a.source ? { reqId: `${a.source}:${a.reqId}`.toLowerCase() } : {}),
    appliedAt: a.date,
    source: "qa-job-finder",
  });
  added++;
}
ledger.save();
console.log(`imported ${added} of ${apps.length}; ledger now ${ledger.entries.length}`);
