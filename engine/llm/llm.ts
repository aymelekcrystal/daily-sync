/**
 * One interface for every model call. The only provider is claude-cli: her subscription, through the official
 * Claude Code CLI (the only allowed way to use a subscription token).
 */
export type Tier = "write" | "quick";

export interface LlmUsage {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  /** What the same calls would cost on the API (the CLI reports it): a steady measure of plan usage. */
  costUsd?: number;
  /** Calls refused because the plan's limit was reached. */
  limited?: number;
}

export interface Llm {
  readonly name: string;
  text(prompt: string, tier: Tier): Promise<string>;
  usage: LlmUsage;
}

/** Thrown when the plan's limit is reached: the run stops new model work and leaves jobs for the next run. */
export class RateLimited extends Error {
  constructor(msg = "model rate limit reached") {
    super(msg);
    this.name = "RateLimited";
  }
}

/** Ask for JSON and parse the first JSON object in the answer. Throws if there is none. */
export async function json<T = unknown>(llm: Llm, prompt: string, tier: Tier): Promise<T> {
  const t = await llm.text(prompt, tier);
  return parseJsonLoose(t) as T;
}

function parseJsonLoose(t: string): unknown {
  const s = t.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(s);
  } catch {
    const a = s.indexOf("{"),
      b = s.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(s.slice(a, b + 1));
    throw new Error("model answer is not JSON");
  }
}
