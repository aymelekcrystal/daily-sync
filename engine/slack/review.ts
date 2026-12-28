/**
 * The #applications review flow (design 7), pure functions so they are fully tested:
 *   - one message per job: title, company, application link, why it fits, only what is new on this form
 *     (questions she must answer, answers written for this job); saved answers are just counted;
 *   - buttons: Gönder (only when ready) and Düzelt open the page in her Chrome, Sil (action ds_skip, was "Atla")
 *     deletes the review and skips the job;
 *     a ✅ / ❌ reaction from her (only her user id counts) still works;
 *   - corrections and answers are thread replies: "3: new answer" (number = question number).
 */
import type { SlackMessage } from "./client.js";

export interface ReviewItem {
  /** Which of the form's boxes with these words and this type the item was made from (0 = the first). */
  at?: number;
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
  /** She typed this answer herself (a reply in the thread): rule changes never replace it. */
  byHer?: boolean;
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
  /** How much of the posting's requirements the resume shows (pool mode); shown, never blocks. */
  coverage?: { pct: number; missing: string[] };
  items: ReviewItem[];
  manual?: string;
  /** Shown on the line under the title (2026-12-28 look); optional. */
  location?: string;
  salary?: string;
  /** Posting date (YYYY-MM-DD...). */
  posted?: string;
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function reviewText(j: ReviewJob, footer = true): string {
  const lines = [`*${esc(j.title)}*  ·  ${esc(j.company)}`, `<${j.url}|Open the application>  ·  ${esc(j.why || "fits your criteria")}`, ""];
  const open = j.items.filter((i) => i.answer === undefined && i.required);
  // only what is new for this job is listed: questions that need her and answers written for this job;
  // everything else comes from her saved answers and is visible in the screenshot of the filled form
  const fresh = j.items.filter((i) => i.answer === undefined || i.drafted || i.fillFailed);
  if (j.coverage) lines.push(`:page_facing_up: Resume covers ${j.coverage.pct}% of the posting's requirements${j.coverage.missing.length ? ` (not shown: ${esc(j.coverage.missing.slice(0, 4).join(", "))})` : ""}`);
  if (j.manual) lines.push(`:raised_hand: *Do it yourself:* ${esc(j.manual)}. Your tailored resume is in the thread.`);
  else if (open.length || j.items.some((i) => i.fillFailed)) {
    if (open.length) lines.push(`:question: *Needs your answer:* question ${open.map((i) => i.n).join(", ")}. Press *Düzelt* and fill it in the browser, or reply here like \`${open[0]!.n}: your answer\``);
    const ff = j.items.filter((i) => i.fillFailed);
    if (ff.length) lines.push(`:wrench: *I could not fill:* question ${ff.map((i) => i.n).join(", ")} (the box stayed empty). Press *Düzelt* to finish it in your browser.`);
  }
  else lines.push(`:white_check_mark: *Ready to send.* The screenshot of the filled form is in the thread.`);
  if (!j.manual && fresh.length) {
    lines.push("", "*New on this form*");
    for (const i of fresh) {
      const label = `\`${i.n}\` :new: ${esc(i.label)}${i.required ? " *" : ""}`;
      if (i.answer === undefined) lines.push(`${label}  →  :question: _${esc(i.need ?? "your answer needed")}_`);
      else if (i.fillFailed && !i.drafted) lines.push(`${label}  →  :wrench: _not filled on the page; answer would be:_ ${esc(i.answer)}`);
      else lines.push(`${label}  →  :writing_hand: _written for this job:_`, `>${esc(i.answer).replace(/\n+/g, " ")}`);
    }
  }
  const known = j.items.length - fresh.length;
  if (!j.manual && known > 0) lines.push("", `_${known} other answer${known > 1 ? "s" : ""} filled from your saved answers: see the screenshot._`);
  if (footer) lines.push("", j.manual ? "*Düzelt* opens the application in your Chrome, filled by the extension." : (readyToSubmit(j, new Map()) ? "*Gönder* opens it in your Chrome and sends it  ·  " : "") + "*Düzelt* opens it filled in your Chrome so you can check and finish  ·  change an answer: reply `3: new answer`");
  return lines.join("\n");
}

/**
 * The box an item stands for among boxes with the same words and type. New items carry the box's place ("at"). An
 * older item without it: where a twin box was skipped (fewer items than boxes), the item belongs to a box that is
 * required like itself (an optional "LinkedIn Profile" above a required one took the required one's answer away).
 */
export function twinOf<Q extends { label: string; type: string; required: boolean }>(items: ReviewItem[], i: ReviewItem, boxes: Q[]): Q | undefined {
  const same = items.filter((x) => x.label === i.label && (x.type ?? "") === (i.type ?? ""));
  const qs = boxes.filter((x) => x.label === i.label && (!i.type || x.type === i.type));
  if (i.at !== undefined || same.some((x) => x.at !== undefined)) return qs[i.at ?? 0];
  if (same.length < qs.length) {
    const alike = qs.filter((q) => q.required === i.required);
    const mine = same.filter((x) => x.required === i.required);
    if (alike.length === mine.length) return alike[mine.indexOf(i)];
  }
  return qs[Math.max(0, same.indexOf(i))] ?? qs[qs.length - 1];
}

export type Decision = "approved" | "skipped" | "waiting";

/** Her reaction on the job message; ❌ wins over ✅ if both are there. */
export function decision(msg: SlackMessage | undefined, owner: string): Decision {
  const by = (names: string[]) => (msg?.reactions ?? []).some((r) => names.includes(r.name) && r.users.includes(owner));
  if (by(["x", "no_entry", "no_entry_sign"])) return "skipped";
  if (by(["white_check_mark", "heavy_check_mark", "ballot_box_with_check"])) return "approved";
  return "waiting";
}

/** What she typed, not Slack's wire form: "&amp;" is "&", "<https://x|x>" is the address or its shown text. */
export const plainSlack = (t: string): string =>
  t.replace(/<mailto:([^|>]+)(?:\|[^>]*)?>/g, "$1").replace(/<(https?:\/\/[^|>]+)(?:\|[^>]*)?>/g, "$1").replace(/<[#@!][^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** "3: answer" lines from her thread replies, oldest first, so a later reply wins. */
export function corrections(replies: SlackMessage[], owner: string, rootTs: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const m of replies) {
    if (m.ts === rootTs || m.user !== owner || !m.text) continue;
    // A numbered list inside one answer ("4: I do it in three steps:" / "1. Review" / "2. Plan" / "3. Automate") is
    // part of that answer: its lines replaced First Name, Last Name and Email. Lines "1." "2." ... in order, right
    // under a correction, written as a list ("1." or "1)", not "1:"), stay with the answer above them.
    const lines = m.text.split("\n");
    const num = (l: string): number | null => { const x = /^\s*(\d{1,3})\s*[.)]\s+\S/.exec(l); return x ? Number(x[1]) : null; };
    let cur: number | null = null, next = 1;
    for (let k = 0; k < lines.length; k++) {
      const line = lines[k]!;
      const n = num(line);
      if (cur !== null && n === next && (n > 1 || lines.slice(k + 1).some((l) => num(l) === 2))) {
        out.set(cur, (out.get(cur) ?? "") + "\n" + plainSlack(line).trim());
        next++;
        continue;
      }
      const r = /^\s*(\d{1,3})\s*(?:[:)]\s*(?!\d{2}\b)|(?:\.\s+|\s-\s+|-\s+)(?!\d+\s*(?:weeks?|months?|years?|days?|hours?|hafta|g[uü]n|ay|y[ıi]l|saat|k\b|%)))(?!(?:ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık|january|february|march|april|may|june|july|august|september|october|november|december)\b)(.+?)\s*$/i.exec(line);
      if (r) { cur = Number(r[1]); next = 1; out.set(cur, plainSlack(r[2]!).replace(/^["“]|["”]$/g, "").trim()); }
    }
  }
  return out;
}

/** Approval only counts when nothing required is still unanswered. */
export function readyToSubmit(j: Pick<ReviewJob, "manual" | "items">, fixes: Map<number, string>): boolean {
  if (j.manual) return false;
  return j.items.every((i) => !i.required || ((i.answer !== undefined || fixes.has(i.n)) && !i.fillFailed));
}

/** Where Düzelt goes: the application page, tagged with the job id so the Chrome extension knows what to fill. */
export function fixUrl(url: string, id: string): string {
  if (url.includes("#")) return url; // hash-routed sites: the extension finds the job by its address instead
  return `${url}#ds=${encodeURIComponent(id)}`;
}

const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

/** "25 Ara" from a posting date; nothing for a date it cannot read. */
function postedOn(d?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d ?? "");
  return m ? `İlan: ${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : "";
}

/** Ten-step bar for the resume match. */
const bar = (pct: number) => "█".repeat(Math.round(Math.max(0, Math.min(100, pct)) / 10)).padEnd(10, "░");

/** Section blocks for a long text: Slack takes at most 3000 characters in one. */
function sections(text: string): unknown[] {
  const out: string[] = [];
  let cur = "";
  for (const line of text.split("\n")) {
    if ((cur + "\n" + line).length > 2900) {
      out.push(cur);
      cur = line;
    } else cur = cur ? cur + "\n" + line : line;
  }
  if (cur) out.push(cur);
  return out.map((c) => ({ type: "section", text: { type: "mrkdwn", text: c } }));
}

/**
 * The review message as Slack blocks (look she picked 2026-12-28, few emoji): the title as a header, one grey line
 * with company, place, pay, posting date and the link, the status in one bold line, resume match and form counts
 * side by side, only the questions that are new on this form, the buttons, and a short grey help line.
 */
export function reviewBlocks(j: ReviewJob, id: string, footer = true): unknown[] {
  const meta = [`*${esc(j.company)}*`, j.location && esc(j.location), j.salary && esc(j.salary), postedOn(j.posted), `<${j.url}|Başvuru sayfası>`].filter(Boolean).join("   |   ");
  const open = j.items.filter((i) => i.answer === undefined && i.required);
  const ff = j.items.filter((i) => i.fillFailed);
  const fresh = j.items.filter((i) => i.answer === undefined || i.drafted || i.fillFailed);
  const known = j.items.length - fresh.length;
  const ready = readyToSubmit(j, new Map());
  const status = j.manual
    ? `*Kendin doldurman gerekiyor:* ${esc(j.manual)}`
    : open.length
      ? `*${open.length} soru cevabını bekliyor*${ff.length ? `  ·  ${ff.length} kutu sayfada dolmadı` : ""}`
      : ff.length
        ? `*${ff.length} kutu sayfada dolmadı:* Düzelt ile tamamla`
        : `*Gönderilmeye hazır*  ·  ${j.items.length} cevabın hepsi dolu`;
  const blocks: unknown[] = [
    { type: "header", text: { type: "plain_text", text: j.title.slice(0, 150) || "Başvuru", emoji: false } },
    { type: "context", elements: [{ type: "mrkdwn", text: meta }] },
    { type: "section", text: { type: "mrkdwn", text: status } },
  ];
  const fields: { type: "mrkdwn"; text: string }[] = [];
  if (j.coverage) fields.push({ type: "mrkdwn", text: `*Resume uyumu*\n${bar(j.coverage.pct)}  ${j.coverage.pct}%${j.coverage.missing.length ? `\n_Eksik: ${esc(j.coverage.missing.slice(0, 4).join(", "))}_` : ""}` });
  if (!j.manual && j.items.length) fields.push({ type: "mrkdwn", text: `*Form*\n${known} hazır cevap${fresh.length ? `  ·  ${fresh.length} bu forma özel` : ""}` });
  if (fields.length) blocks.push({ type: "section", fields });
  if (!j.manual && fresh.length) {
    const lines: string[] = [];
    for (const i of fresh) {
      const label = `\`${i.n}\`  ${esc(i.label)}${i.required ? " *" : ""}`;
      if (i.answer === undefined) lines.push(`${label}${i.need && i.need !== "new question" ? `  _(${esc(i.need)})_` : ""}`);
      else if (i.fillFailed && !i.drafted) lines.push(`${label}  _sayfada dolmadı; cevap:_ ${esc(i.answer)}`);
      else { const a = i.answer.replace(/\n+/g, " "); lines.push(label, `>${esc(a.length > 600 ? a.slice(0, 600).replace(/\s+\S*$/, "") + " …" : a)}`); } // the whole text is on the page (Düzelt)
    }
    blocks.push(...sections(lines.join("\n")));
  }
  if (!footer) return blocks;
  const buttons: unknown[] = [];
  // Gönder opens the page in her Chrome with &send=1: the extension fills it and presses Submit (only when ready)
  const go = fixUrl(j.url, id);
  if (ready && go.includes("#ds=")) buttons.push({ type: "button", action_id: "ds_send", text: { type: "plain_text", text: "Gönder" }, style: "primary", url: `${go}&send=1`, value: id });
  buttons.push({ type: "button", action_id: "ds_fix", text: { type: "plain_text", text: "Düzelt" }, ...(ready ? {} : { style: "primary" }), url: fixUrl(j.url, id), value: id });
  buttons.push({ type: "button", action_id: "ds_skip", text: { type: "plain_text", text: "Sil" }, style: "danger", value: id });
  blocks.push({ type: "actions", block_id: "ds_actions", elements: buttons });
  const help = j.manual
    ? "Düzelt başvuruyu Chrome'da açar; eklenti doldurur. Resume thread'de."
    : `${ready ? "Gönder Chrome'da açıp gönderir  ·  " : ""}Düzelt formu Chrome'da dolu açar  ·  Cevap değiştirmek için yanıtla: \`${(open[0] ?? fresh[0])?.n ?? 3}: yeni cevap\`  ·  Resume, cover letter ve form görüntüsü thread'de`;
  blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: help }] });
  return blocks;
}

/** After a decision: the same text, the buttons replaced by what happened.
 *  With `stillOpen` (not sent, she has to finish it) Düzelt and Atla stay under it. */
export function decidedBlocks(j: ReviewJob, status: string, stillOpen?: string): unknown[] {
  const b = reviewBlocks(j, stillOpen ?? "x", false);
  const out: unknown[] = [...b, { type: "section", text: { type: "mrkdwn", text: status } }];
  if (stillOpen)
    out.push({
      type: "actions",
      block_id: "ds_actions",
      elements: [
        { type: "button", action_id: "ds_fix", text: { type: "plain_text", text: "Düzelt" }, style: "primary", url: fixUrl(j.url, stillOpen), value: stillOpen },
        { type: "button", action_id: "ds_skip", text: { type: "plain_text", text: "Sil" }, style: "danger", value: stillOpen },
      ],
    });
  return out;
}
