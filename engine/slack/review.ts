/**
 * The #applications review flow (design 7), pure functions so they are fully tested:
 *   - one message per job: title, company, link, why it fits, every question with its drafted answer
 *     (salary and EEO shown as "standard answers"), and what she must answer;
 *   - her ✅ / ❌ reaction decides; only her user id counts;
 *   - corrections and answers are thread replies: "3: new answer" (number = question number).
 */
import type { SlackMessage } from "./client.js";

export interface ReviewItem {
  n: number;
  label: string;
  required: boolean;
  /** Field type, to find the same field again when the form is re-opened at submit time. */
  type?: string;
  /** Drafted answer; undefined = she must answer. */
  answer?: string;
  /** "eeo" and salary answers are shown as standard answers unless she asks. */
  standard?: boolean;
  /** Why it needs her (new question, do-it-yourself reason). */
  need?: string;
}

export interface ReviewJob {
  title: string;
  company: string;
  url: string;
  why: string;
  checksPassed: boolean;
  problems: string[];
  items: ReviewItem[];
  manual?: string;
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function reviewText(j: ReviewJob): string {
  const lines = [`*${esc(j.title)}* at *${esc(j.company)}*`, `<${j.url}|Posting>  ·  ${esc(j.why || "fits your criteria")}`];
  if (j.manual) lines.push(`:raised_hand: *Do it yourself:* ${esc(j.manual)}. The resume is ready below.`);
  if (!j.checksPassed) lines.push(`:warning: *Please check the resume:* ${esc(j.problems.slice(0, 5).join("; "))}`);
  const open = j.items.filter((i) => i.answer === undefined && i.required);
  if (open.length) lines.push(`:question: *Needs your answer:* ${open.map((i) => i.n).join(", ")} (reply in the thread: \`3: your answer\`)`);
  lines.push("", "*Questions*");
  for (const i of j.items) {
    const a = i.answer === undefined ? `_${esc(i.need ?? "your answer needed")}_` : i.standard ? "_standard answer_" : esc(i.answer);
    lines.push(`${i.n}. ${esc(i.label)}${i.required ? " *" : ""}: ${a}`);
  }
  lines.push("", ":white_check_mark: send   :x: skip   ·   corrections in the thread: `3: new answer`");
  return lines.join("\n");
}

export type Decision = "approved" | "skipped" | "waiting";

/** Her reaction on the job message; ❌ wins over ✅ if both are there. */
export function decision(msg: SlackMessage | undefined, owner: string): Decision {
  const by = (names: string[]) => (msg?.reactions ?? []).some((r) => names.includes(r.name) && r.users.includes(owner));
  if (by(["x", "no_entry", "no_entry_sign"])) return "skipped";
  if (by(["white_check_mark", "heavy_check_mark", "ballot_box_with_check"])) return "approved";
  return "waiting";
}

/** "3: answer" lines from her thread replies, oldest first, so a later reply wins. */
export function corrections(replies: SlackMessage[], owner: string, rootTs: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const m of replies) {
    if (m.ts === rootTs || m.user !== owner || !m.text) continue;
    for (const line of m.text.split("\n")) {
      const r = /^\s*(\d{1,3})\s*[:.)-]\s*(.+?)\s*$/.exec(line);
      if (r) out.set(Number(r[1]), r[2]!.replace(/^["“]|["”]$/g, ""));
    }
  }
  return out;
}

/** Approval only counts when nothing required is still unanswered. */
export function readyToSubmit(j: ReviewJob, fixes: Map<number, string>): boolean {
  if (j.manual) return false;
  return j.items.every((i) => !i.required || i.answer !== undefined || fixes.has(i.n));
}
