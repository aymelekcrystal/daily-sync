/**
 * Logger for CI. Only ids, states and counts are ever logged: never form values, answers, passwords or codes.
 * Secrets that appear at runtime (generated passwords, verification codes) are masked in GitHub Actions output.
 */
type Level = "info" | "warn" | "error";

function line(level: Level, msg: string, data?: Record<string, string | number | boolean>): void {
  const extra = data ? " " + Object.entries(data).map(([k, v]) => `${k}=${v}`).join(" ") : "";
  const out = `[${new Date().toISOString()}] ${level.toUpperCase()} ${msg}${extra}`;
  if (level === "error") console.error(out);
  else console.log(out);
}

export const log = {
  info: (msg: string, data?: Record<string, string | number | boolean>) => line("info", msg, data),
  warn: (msg: string, data?: Record<string, string | number | boolean>) => line("warn", msg, data),
  error: (msg: string, data?: Record<string, string | number | boolean>) => line("error", msg, data),
};

/** Hide a value from GitHub Actions logs the moment it exists. */
export function mask(secret: string): void {
  if (process.env.GITHUB_ACTIONS === "true" && secret) {
    for (const part of secret.split(/\r?\n/)) if (part) process.stdout.write(`::add-mask::${part}\n`);
  }
}
