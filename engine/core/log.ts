/**
 * Logger for CI. Only ids, states and counts are ever logged: never form values, answers, passwords or codes.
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

