import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

/**
 * Everything personal lives in profile/. The engine only reads it through these schemas, so a missing or
 * malformed value stops the run at start with a clear message instead of failing halfway through a form.
 */

const Money = z.number().int().positive();

export const ProfileSchema = z.object({
  person: z.object({
    firstName: z.string().min(1),
    // her legal first name, for a box that asks for the legal name; every other name box gets firstName
    legalFirstName: z.string().min(1).optional(),
    lastName: z.string().min(1),
    email: z.string().email(),
    phone: z.object({ digits: z.string().regex(/^\d{10}$/), display: z.string(), type: z.enum(["mobile", "home", "work"]) }),
    city: z.string(),
    state: z.string().length(2),
    street: z.string().optional(),
    zip: z.string().optional(),
    country: z.string().default("United States"),
    linkedin: z.string().url().optional(),
  }),
  pdf: z.object({ fileStem: z.string(), locationLine: z.string(), phone: z.string() }),
  feed: z.object({
    jobsUrl: z.string().url(),
    descUrl: z.string().url(),
    appliedEncUrl: z.string().url(),
    /** Which job-radar tabs feed the engine. */
    kinds: z.array(z.string()).nonempty(),
    /** Title patterns (regex, any case) never picked: jobs for another profession that only share a word with hers. */
    titleExclude: z.array(z.string()).default([]),
    /** Like titleExclude, but also for titles that say QA/test ("Utilization Management QA RN", "ADAS ... Test Engineer"). */
    titleExcludeAlways: z.array(z.string()).default([]),
  }),
  limits: z.object({
    /** Max new jobs picked per calendar day (US Eastern). */
    dailyCap: z.number().int().positive(),
    /** Max full (model) tailorings per run; the rest wait for the next run. */
    tailorPerRun: z.number().int().positive(),
    /** Stop new work past this many Actions minutes in the month. */
    minutesStop: z.number().int().positive(),
    maxAgeDays: z.number().int().positive(),
    /** Automatic sending in her browser (extension option): a ready application qualifies only when its resume has at
     *  most this many open check notes. 0 = only resumes that pass every check. */
    autoMaxProblems: z.number().int().nonnegative().default(0),
    /** automatic sending switched on from here (the extension's own checkbox does the same on her side) */
    autoSend: z.boolean().default(false),
    /** at most this many automatic sends in total (0 = no cap): for a first trial */
    autoTotal: z.number().int().nonnegative().default(0),
    /** Reviews she has not touched (no send, no Atla) close by themselves after this many days; 0 = never. */
    expireDays: z.number().int().nonnegative().default(7),
    /** Waiting reviews older than this many days move to the old-reviews channel (slack.old); 0 = never. */
    moveOldDays: z.number().int().nonnegative().default(14),
    /** At most this many jobs from one company in 30 days (staffing firms post the same role in ten cities); 0 = no limit. */
    perCompany: z.number().int().nonnegative().default(0),
    /** The window perCompany counts in: earlier applications and waiting reviews of a company within this many days. */
    perCompanyDays: z.number().int().positive().default(30),
  }),
  tailor: z
    .object({
      /** Claude Code CLI model names per tier (rules 11.1: analysis/repairs "quick", writing "write"). */
      models: z.object({ write: z.string().min(1), quick: z.string().min(1) }),
      /** Plan step before bullets (rules 11.2); kept after the 2026-12-08 side-by-side. */
      usePlan: z.boolean().default(true),
      /** Bullets and summary in one writing call (her choice after the side-by-side, 2026-12-08). */
      oneCall: z.boolean().default(true),
      /** Resumes written at the same time (Actions minutes are billed per run, not per resume). */
      parallel: z.number().int().min(1).max(16).default(1),
      /** pool: pick and order her approved bullets (profile/bullet_pool.yaml), one call per resume (her choice,
       *  2026-12-23). rewrite: the older flow that writes every bullet fresh per posting. */
      mode: z.enum(["pool", "rewrite"]).default("pool"),
    })
    .default({ models: { write: "sonnet", quick: "haiku" }, usePlan: true, oneCall: true, parallel: 1, mode: "pool" }),
  /** Slack channel ids and her member id (not secrets); the bot token is the SLACK_BOT_TOKEN secret. */
  slack: z
    .object({ applications: z.string().regex(/^[CG][A-Z0-9]+$/), interviews: z.string().regex(/^[CG][A-Z0-9]+$/), applied: z.string().regex(/^[CG][A-Z0-9]+$/).optional(), old: z.string().regex(/^[CG][A-Z0-9]+$/).optional(),
      /** Her split (2026-12-28): applications ready to send, and postings that mean relocating, each in a channel of
       *  their own. A channel id or a channel name (found at run start); until it is found everything stays in
       *  `applications`. */
      ready: z.string().min(1).optional(), relocation: z.string().min(1).optional(), owner: z.string().regex(/^[UW][A-Z0-9]+$/) })
    .optional(),
  phase: z.enum(["A", "B"]).default("A"),
});
export type Profile = z.infer<typeof ProfileSchema>;

export const AnswersSchema = z.object({
  salary: z.object({
    rangeMin: Money,
    rangeMax: Money,
    single: Money,
    /** true: when the posting gives a range, answer its midpoint (also when below rangeMin). */
    usePostingMidpoint: z.boolean(),
  }),
  startDate: z.object({ text: z.string(), daysFromToday: z.number().int().nonnegative() }),
  workAuthorization: z.object({ authorized: z.boolean(), needsSponsorship: z.boolean(), citizenship: z.string() }),
  relocation: z.string(),
  links: z.object({ linkedinOnlyWhenRequired: z.boolean(), githubRequired: z.literal("manual") }),
  eeo: z.object({
    gender: z.string(),
    race: z.string(),
    hispanicOrLatino: z.boolean(),
    veteran: z.string(),
    disability: z.string(),
  }),
  /** Learned answers: normalized question text -> answer. Filled from her Slack replies. */
  learned: z.record(z.string(), z.string()).default({}),
  /** Her one-time fact sheet (engine/forms/facts.ts Facts): degree, clearance, background check, years per skill... */
  facts: z.record(z.string(), z.unknown()).optional(),
  /** New wordings the model matched to one of her facts (engine/forms/factmap.ts): question key -> fact + answer.
   *  "from" is the fact's value at that time: when she changes the fact, the entry no longer applies. */
  factMap: z.record(z.string(), z.object({ fact: z.string(), answer: z.string(), from: z.string() })).default({}),
});
export type Answers = z.infer<typeof AnswersSchema>;

function readYaml(path: string): unknown {
  if (!existsSync(path)) throw new Error(`Missing config file: ${path}`);
  return parse(readFileSync(path, "utf8"));
}

function validated<S extends z.ZodTypeAny>(schema: S, data: unknown, path: string): z.output<S> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const issues = r.error.issues.map((i) => `  ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n");
    throw new Error(`Invalid config ${path}:\n${issues}`);
  }
  return r.data;
}

export interface Config {
  root: string;
  profileDir: string;
  profile: Profile;
  answers: Answers;
}

export function loadConfig(root = process.cwd(), profileDir = join(root, "profile")): Config {
  const pPath = join(profileDir, "profile.yaml");
  const aPath = join(profileDir, "answers.yaml");
  return {
    root,
    profileDir,
    profile: validated(ProfileSchema, readYaml(pPath), pPath),
    answers: validated(AnswersSchema, readYaml(aPath), aPath),
  };
}
