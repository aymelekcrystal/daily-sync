import { createHash } from "node:crypto";
import type { Question } from "../core/types.js";

/** Same questions (label, type, required, options) = same hash; order does not matter. */
export function fieldsHash(qs: Question[]): string {
  const norm = qs.map((q) => [q.label.toLowerCase().replace(/\s+/g, " ").trim(), q.type, q.required, (q.options ?? []).join("|")].join("~")).sort();
  return createHash("sha256").update(norm.join("\n")).digest("hex").slice(0, 16);
}
