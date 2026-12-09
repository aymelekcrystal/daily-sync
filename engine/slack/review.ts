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
  /** We have the answer but the page box stayed empty after filling (custom widget): she fixes it in the browser. */
  fillFailed?: boolean;
  /** Her last reply that matched none of the options (asked once to pick). */
  askedPick?: string;
  /** Written by Claude for an open-ended question: shown as a draft for her to check. */
  drafted?: boolean;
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
  const lines = [`*${esc(j.title)}*  ·  ${esc(j.company)}`, `<${j.url}|Open the application>  ·  ${esc(j.why || "fits your criteria")}`, ""];
  const open = j.items.filter((i) => i.answer === undefined && i.required);
  // only what is new for this job is listed: questions that need her and answers written for this job;
  // everything else comes from her saved answers and is visible in the screenshot of the filled form
  const fresh = j.items.filter((i) => i.answer === undefined || i.drafted);
  if (j.manual) lines.push(`:raised_hand: *Do it yourself:* ${esc(j.manual)}. Your tailored resume is in the thread.`);
  else if (open.length) lines.push(`:question: *Needs your answer:* question ${open.map((i) => i.n).join(", ")}. Reply in the thread like \`${open[0]!.n}: your answer\``);
  else lines.push(`:white_check_mark: *Ready to send.* The screenshot of the filled form is in the thread.`);
  if (!j.manual && fresh.length) {
    lines.push("", "*New on this form*");
    for (const i of fresh) {
      const label = `\`${i.n}\` :new: ${esc(i.label)}${i.required ? " *" : ""}`;
      if (i.answer === undefined) lines.push(`${label}  →  :question: _${esc(i.need ?? "your answer needed")}_`);
      else lines.push(`${label}  →  :writing_hand: _written for this job:_`, `>${esc(i.answer).replace(/\n+/g, " ")}`);
    }
  }
  const known = j.items.length - fresh.length;
  if (!j.manual && known > 0) lines.push("", `_${known} other answer${known > 1 ? "s" : ""} filled from your saved answers: see the screenshot._`);
  lines.push("", j.manual ? ":x: hide this job" : ":white_check_mark: send   ·   :x: skip   ·   change an answer: reply `3: new answer`");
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
  return j.items.every((i) => !i.required || ((i.answer !== undefined || fixes.has(i.n)) && !i.fillFailed));
}
