import { z } from "zod";

/** One posting as job-radar publishes it in docs/jobs.json (only the fields the engine uses). */
export const FeedJob = z.object({
  id: z.string(),
  ats: z.string(),
  board: z.string().default(""),
  title: z.string(),
  company: z.string(),
  location: z.string().default(""),
  url: z.string(),
  posted: z.string(),
  first_seen: z.string().default(""),
  salary: z.string().default(""),
  kind: z.string(),
  why: z.string().default(""),
  ai: z.boolean().default(false),
  via: z.string().default("direct"),
  direct_link: z.boolean().default(false),
  /** Platform postings: the employer's career system the link leads to (job-radar wide.ats_of), else null. */
  link_ats: z.string().nullish(),
  /** Location verdict (ok / check), kept also for platform postings. */
  loc: z.string().optional(),
  stale: z.boolean().default(false),
});
export type FeedJob = z.infer<typeof FeedJob>;

/** Life of one job inside the engine. Each job lives in exactly one state. */
export const JOB_STATES = [
  "picked",
  "tailored",
  "prepared",
  "posted",
  "approved",
  "skipped",
  "submitting",
  "submitted",
  "failed",
  "unsure",
  "manual", // "do it yourself": CAPTCHA, unsupported form, ID check ...
] as const;
export type JobState = (typeof JOB_STATES)[number];

/** Allowed moves. Anything else is a bug and throws. */
export const TRANSITIONS: Record<JobState, readonly JobState[]> = {
  picked: ["tailored", "manual", "skipped", "failed"],
  tailored: ["prepared", "manual", "skipped", "failed"],
  prepared: ["posted", "manual", "skipped", "failed"],
  posted: ["approved", "skipped", "prepared", "tailored", "manual"], // back when the form changed or the review is redone
  approved: ["submitting", "posted", "manual", "skipped"], // back to posted when new questions appear
  skipped: ["submitted"], // she sent it herself after all (her Chrome reports it)
  submitting: ["submitted", "unsure", "failed", "manual"],
  submitted: [],
  failed: ["picked"], // only a person can retry, by hand
  unsure: ["submitted", "manual"],
  manual: ["submitted", "skipped"], // she sends it herself (extension) or presses Atla
};

export interface JobRecord {
  id: string;
  state: JobState;
  job: FeedJob;
  /** Plain text description from job-radar desc.json. */
  description: string;
  history: { state: JobState; at: string; note?: string }[];
  /** Tailoring errors so far (not limits): after two the job is "failed" and stops taking a picking slot. */
  tailorFails?: number;
  /** The model's reading of the posting, kept so a job waiting for a free tailoring slot is analysed only once. */
  analysis?: unknown;
  /** The fast path was already tried and the job needs full tailoring: later runs do not try it again. */
  needsFull?: boolean;
  /** Does the posting fit her background (engine/pick/fit.ts)? Automatic sending needs ok: true. */
  fit?: { ok: boolean; why: string; at: string; v?: number; thin?: boolean; unsure?: boolean };
  /** Filled by later steps. */
  tailor?: { pdfPath: string; fastPath: boolean; checksPassed: boolean; problems: string[]; mode?: "pool" | "rewrite"; noModel?: boolean; rules?: number; picks?: string[]; coverage?: { pct: number; missing: string[] } };
  form?: {
    ats: string;
    url: string;
    fieldsHash: string;
    questions: Question[];
    /** What she reviews in Slack: numbered questions with drafted answers. */
    items: import("../slack/review.js").ReviewItem[];
    /** Cover letter PDF written for this job (only when the form requires one), repo-relative. */
    coverPath?: string;
    /** Set when the system cannot submit (bot check, account, GitHub link...): she applies herself. */
    manual?: string;
    /** The posting page says it is closed (or sends to "not found"): the job is skipped, nothing to review. */
    closed?: boolean;
  };
  /** removed: the review was deleted from Slack (closed posting, another profession, one per company). */
  slack?: { channel: string; ts: string; askedOpen?: boolean; applied?: boolean; removed?: boolean };
  /** Slack time (seconds) of the last re-read of the form: thread replies older than this number the old questions. */
  repliesAfter?: string;
  /** Last time a waiting review was checked for a closed posting (recheck step). */
  checkedAt?: string;
  answers?: Record<string, string>;
  result?: { confirmation: "page" | "email" | "none"; note?: string };
}

export interface Question {
  key: string;
  label: string;
  type: "text" | "textarea" | "select" | "multiselect" | "checkbox" | "radio" | "file" | "date" | "number" | "email" | "phone" | "url";
  required: boolean;
  options?: string[];
}

export interface LedgerEntry {
  /** job-radar id when known (e.g. "greenhouse:acme:123"). */
  id?: string;
  company: string;
  title: string;
  url?: string;
  /** Requisition id from the ATS when it can be read from the id or url. */
  reqId?: string;
  appliedAt: string;
  source: "autoapply" | "qa-job-finder" | "job-radar-telegram" | "manual";
}
