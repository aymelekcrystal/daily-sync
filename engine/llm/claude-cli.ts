import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RateLimited, type Llm, type LlmUsage, type Tier } from "./llm.js";
import { SYSTEM } from "../tailor/prompts.js";

/**
 * Claude through her own subscription, ONLY via the unmodified Claude Code CLI (design 5; Anthropic's terms allow
 * an end user signing in to the Claude Code binary with their own subscription; the Agent SDK or direct API calls
 * with the subscription token are not allowed and are never used).
 *
 * Hardening (a job posting is untrusted text): no tools at all, one turn, no settings/CLAUDE.md/hooks/MCP, empty
 * temp working folder, no session saved, and the child process gets only PATH/HOME and the OAuth token.
 */
export interface ClaudeCliOptions {
  models: Record<Tier, string>;
  bin?: string;
  timeoutMs?: number;
}

export class ClaudeCli implements Llm {
  readonly name = "claude-cli";
  usage: LlmUsage = { calls: 0, inputTokens: 0, outputTokens: 0 };

  constructor(private o: ClaudeCliOptions) {}

  args(tier: Tier): string[] {
    return [
      "-p",
      "--model", this.o.models[tier],
      "--tools", "",
      "--max-turns", "1",
      "--setting-sources", "",
      "--strict-mcp-config",
      "--disable-slash-commands",
      "--no-session-persistence",
      "--system-prompt", SYSTEM,
      "--output-format", "json",
    ];
  }

  async text(prompt: string, tier: Tier): Promise<string> {
    // a token copied from a narrow terminal can carry line breaks; tokens never contain whitespace
    const token = process.env.CLAUDE_CODE_OAUTH_TOKEN?.replace(/\s+/g, "");
    if (!token) throw new Error("CLAUDE_CODE_OAUTH_TOKEN is not set");
    const cwd = mkdtempSync(join(tmpdir(), "llm-"));
    try {
      const out = await run(this.o.bin ?? "claude", this.args(tier), prompt, cwd, {
        PATH: process.env.PATH ?? "",
        HOME: cwd,
        CLAUDE_CODE_OAUTH_TOKEN: token,
        DISABLE_AUTOUPDATER: "1",
        DISABLE_TELEMETRY: "1",
      }, this.o.timeoutMs ?? 300_000);
      return this.parse(out);
    } catch (e) {
      if (e instanceof RateLimited) this.usage.limited = (this.usage.limited ?? 0) + 1;
      throw e;
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }

  parse(stdout: string): string {
    let r: { is_error?: boolean; result?: string; subtype?: string; total_cost_usd?: number; usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number } };
    try {
      r = JSON.parse(stdout);
    } catch {
      if (/rate limit|usage limit|limit reached|429/i.test(stdout)) throw new RateLimited();
      throw new Error("claude CLI did not return JSON");
    }
    this.usage.calls++;
    this.usage.inputTokens += (r.usage?.input_tokens ?? 0) + (r.usage?.cache_read_input_tokens ?? 0) + (r.usage?.cache_creation_input_tokens ?? 0);
    this.usage.outputTokens += r.usage?.output_tokens ?? 0;
    this.usage.costUsd = (this.usage.costUsd ?? 0) + (Number(r.total_cost_usd) || 0);
    const text = String(r.result ?? "");
    if (r.is_error || r.subtype !== "success") {
      if (/rate limit|usage limit|limit reached|429|overloaded/i.test(text)) throw new RateLimited(text.slice(0, 120));
      throw new Error(`claude CLI error: ${text.slice(0, 160)}`);
    }
    return text;
  }
}

function run(bin: string, args: string[], input: string, cwd: string, env: NodeJS.ProcessEnv, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"] });
    let out = "",
      err = "";
    const timer = setTimeout(() => {
      p.kill("SIGKILL");
      reject(new Error("claude CLI timed out"));
    }, timeoutMs);
    p.stdout.on("data", (d: Buffer) => (out += d.toString()));
    p.stderr.on("data", (d: Buffer) => (err += d.toString()));
    p.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on("close", (code) => {
      clearTimeout(timer);
      if (out.trim()) resolve(out);
      else if (/rate limit|usage limit|429/i.test(err)) reject(new RateLimited());
      else reject(new Error(`claude CLI exited ${code}: ${err.slice(0, 160)}`));
    });
    p.stdin.end(input);
  });
}
