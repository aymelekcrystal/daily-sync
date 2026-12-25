import { scryptSync } from "node:crypto";
import { z } from "zod";
import { FeedJob, type LedgerEntry } from "../core/types.js";
import { fernetDecrypt } from "./fernet.js";

const FeedFile = z.object({ updated: z.string().optional(), jobs: z.array(z.unknown()) });

export interface Feed {
  jobs: FeedJob[];
  desc: Record<string, string>;
  skipped: number;
}

async function getText(url: string): Promise<string> {
  // a passing 503 from the file host failed a whole slot run (2026-12-24): three tries, a little apart
  let last = "";
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { "user-agent": "daily-sync" } });
      if (r.ok) return await r.text();
      last = `HTTP ${r.status}`;
      if (r.status < 500 && r.status !== 429) break;
    } catch (e) { last = (e as Error).message.slice(0, 80); }
    await new Promise((ok) => setTimeout(ok, 4000 * (i + 1)));
  }
  throw new Error(`GET ${url} -> ${last}`);
}

/** Parse job-radar's jobs.json + desc.json. Postings that do not fit the schema are counted, not fatal. */
export function parseFeed(jobsJson: string, descJson: string): Feed {
  const raw = FeedFile.parse(JSON.parse(jobsJson));
  const jobs: FeedJob[] = [];
  let skipped = 0;
  for (const j of raw.jobs) {
    const r = FeedJob.safeParse(j);
    if (r.success) jobs.push(r.data);
    else skipped++;
  }
  return { jobs, desc: z.record(z.string(), z.string()).parse(JSON.parse(descJson)), skipped };
}

export async function loadFeed(jobsUrl: string, descUrl: string): Promise<Feed> {
  const [j, d] = await Promise.all([getText(jobsUrl), getText(descUrl)]);
  return parseFeed(j, d);
}

/** Her Telegram "Mark as applied" list from job-radar (encrypted). Read-only. */
export function parseAppliedEnc(token: string, key: string): LedgerEntry[] {
  const items = z
    .array(z.object({ id: z.string().optional(), title: z.string().nullish(), company: z.string().nullish(), url: z.string().nullish(), applied_at: z.string() }))
    .parse(JSON.parse(fernetDecrypt(token, key).toString("utf8")));
  return items
    .filter((a) => a.company || a.id || a.url)
    .map((a) => ({
      ...(a.id ? { id: a.id } : {}),
      company: a.company ?? "",
      title: a.title ?? "",
      ...(a.url ? { url: a.url } : {}),
      appliedAt: a.applied_at,
      source: "job-radar-telegram" as const,
    }));
}

/** Fernet key from her SYNC_KEY passphrase; must match job-radar jr/vault.py sync_fernet (scrypt, same salt). */
export function syncFernetKey(passphrase: string): string {
  const raw = scryptSync(passphrase.trim(), "daily-sync/applied/v1", 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return raw.toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
}

/**
 * Her applied list. With APPLIED_KEY: job-radar's own file. Otherwise with SYNC_KEY (a passphrase she chose, also
 * set in job-radar): the copy job-radar keeps for us, data/applied.sync.enc. Neither: refuse.
 */
export async function loadAppliedEnc(url: string, key: string | undefined, syncPass = process.env.SYNC_KEY): Promise<LedgerEntry[]> {
  if (key?.trim()) return parseAppliedEnc(await getText(url), key.trim());
  if (syncPass?.trim()) return parseAppliedEnc(await getText(url.replace(/applied\.enc$/, "applied.sync.enc")), syncFernetKey(syncPass));
  throw new Error("neither APPLIED_KEY nor SYNC_KEY is set: refusing to pick without her Telegram applied list");
}
