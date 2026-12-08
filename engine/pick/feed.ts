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
  const r = await fetch(url, { headers: { "user-agent": "daily-sync" } });
  if (!r.ok) throw new Error(`GET ${url} -> HTTP ${r.status}`);
  return r.text();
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

export async function loadAppliedEnc(url: string, key: string | undefined): Promise<LedgerEntry[]> {
  if (!key) throw new Error("APPLIED_KEY is not set: refusing to pick without her Telegram applied list");
  return parseAppliedEnc(await getText(url), key);
}
