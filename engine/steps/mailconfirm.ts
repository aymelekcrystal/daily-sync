/**
 * A company's "we received your application" mail settles an application whose page never showed a confirmation
 * (2026-12-24: CareerPlug and Workable sends stayed "waiting" although the companies wrote back, and one was then
 * sent a second time). Only postings on which Submit was really pressed are looked at, and only one clear match counts.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { log } from "../core/log.js";
import type { Mail } from "../mail/watch.js";

const RECEIVED_STRICT = /\b(thank(s| you) for (applying|your application|submitting)|application\b.{0,60}\b(has been|was|is) (received|submitted)|application (has been )?received|(we|we've|we have) (successfully )?received your (application|resume|submission)|successfully (submitted|applied))\b/i;
const NOT_RECEIVED = /\b(not (yet )?(complete|completed|finished|submitted)|incomplete|(finish|complete|continue|resume) your application|account (was|has been|is) (created|set up)|verify your (email|account)|confirm your email)\b/i;

export interface Waiting { id: string; company: string; title: string; state?: string }

const plain = (s: string) => ` ${s.toLowerCase().replace(/&amp;/g, "&").replace(/[^a-z0-9]+/g, " ").trim()} `;
const company = (s: string) => plain(s).replace(/ (inc|llc|ltd|corp|corporation|co|company|careers|gmbh|plc)(?= )/g, "").replace(/\s+/g, " ");

/**
 * The one pressed posting this mail confirms, or null. `all` = every record (any state): when the company has more
 * than one, the mail must name the title, and the title it names must be the pressed one (her other application at
 * the same company may be what the mail is about).
 */
export function confirmedBy(m: Pick<Mail, "from" | "subject" | "text">, pressed: Waiting[], all: Waiting[] = pressed, sentOrPressed: Waiting[] = all): string | null {
  const text = plain(`${m.from} ${m.subject} ${m.text.slice(0, 2000)}`);
  // a name of one word ("System", "Quince") is also an everyday word of such mails ("our applicant tracking system"):
  // it counts only in the sender or the subject, a longer name anywhere
  const head = plain(`${m.from} ${m.subject}`);
  const of = (list: Waiting[]) => list.filter((w) => { const c = company(w.company); return c.trim().length >= 4 && (c.trim().includes(" ") ? text : head).includes(c); });
  const same = of(pressed);
  if (!same.length) return null;
  const plus = (list: Waiting[]) => of([...list, ...pressed.filter((p) => !list.some((a) => a.id === p.id))]);
  // a title the mail names decides, whichever of her records at that company carries it; the longest one counts
  // ("QA Tester" is also inside "Associate QA Tester")
  const named = plus(all).filter((w) => plain(w.title).trim() && text.includes(plain(w.title))).sort((a, b) => b.title.length - a.title.length);
  // the mail names a longer role than the record's ("Senior QA Engineer" for the record "QA Engineer", whose sister
  // record is stored as "Sr. QA Engineer" or "Senior QA Engineer (Remote)" and so is not found): another application
  const LEVEL = /\b(senior|sr|junior|jr|lead|staff|associate|principal|manual|automation|mid|entry|chief|head|assistant|intern)\s*$/;
  const MORE = /^\s*(i{1,3}|iv|[1-4]|lead|manager|architect|intern)\b/;
  if (named.length) {
    const t = plain(named[0]!.title);
    const bare = (() => { for (let i = text.indexOf(t); i >= 0; i = text.indexOf(t, i + 1)) if (!LEVEL.test(text.slice(0, i).trimEnd() + " ".repeat(0)) && !MORE.test(text.slice(i + t.length))) return true; return false; })();
    if (!bare) return null;
    if (named[1] && named[1].title.length === named[0]!.title.length && named[1].title !== named[0]!.title) return null;
    const top = named.filter((w) => w.title === named[0]!.title);
    const hit = top.filter((w) => same.some((x) => x.id === w.id));
    return top.length === 1 && hit.length === 1 ? hit[0]!.id : null;
  }
  // the mail names a role and it is none of her records' (one she applied to by hand): not this application's receipt
  const role = /\bappl(?:ying|ied|ication)\s+(?:to|for)\s+(?:the|our|a|an)?\s*([^.!?\n]{3,80}?)\s+(?:position|role|opening|job|vacancy)\b/i.exec(`${m.subject}. ${m.text.slice(0, 2000)}`)?.[1];
  if (role && plain(role).trim().split(" ").length <= 8 && !same.some((w) => plain(role).includes(plain(w.title)))) return null;
  // no title in the mail: clear only when this is her one application there that could have produced a mail
  return same.length === 1 && plus(sentOrPressed).length === 1 ? same[0]!.id : null;
}

/** Postings on which Submit was pressed without a confirmation on the page, with the time of the first press. */
export function pressedAt(stateDir: string): Map<string, number> {
  const dir = join(stateDir, "autolog");
  const ids = new Map<string, number>();
  if (!existsSync(dir)) return ids;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    try {
      const d = JSON.parse(readFileSync(join(dir, f), "utf8")) as unknown;
      for (const e of (Array.isArray(d) ? d : [d]) as { id?: string; job?: string; text?: string; at?: string }[]) {
        const id = e.id ?? e.job ?? "";
        if (!id || !/Submit (pressed|was already pressed)/.test(e.text ?? "")) continue;
        const at = Date.parse(e.at ?? "") || 0;
        if (!ids.has(id) || at < ids.get(id)!) ids.set(id, at);
      }
    } catch { /* not a log file */ }
  }
  return ids;
}
export const pressedIds = (stateDir: string) => new Set(pressedAt(stateDir).keys());

/** Press notes plus "sent" files of her browser that no run has recorded yet: all of them mean "never press again". */
export function pressedOrSent(stateDir: string): Set<string> {
  const ids = pressedIds(stateDir);
  for (const sub of ["inbox", join("inbox", "answers"), join("inbox", "failed")]) {
    const d = join(stateDir, sub);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d).filter((x) => x.endsWith(".json"))) {
      try {
        const m = JSON.parse(readFileSync(join(d, f), "utf8")) as { job?: string; sent?: boolean };
        if (m.sent === true && typeof m.job === "string" && m.job) ids.add(m.job);
      } catch { /* not readable: nothing to learn from it */ }
    }
  }
  return ids;
}

/** Writes one "sent" inbox file per confirmed posting; the next run records it like any other send. */
export function confirmByMail(stateDir: string, received: Mail[], all: Waiting[]): string[] {
  const pressed = pressedAt(stateDir);
  let left = all.filter((w) => ["posted", "manual", "skipped", "unsure"].includes(w.state ?? "posted") && pressed.has(w.id));
  // only records that could have produced a mail count as "her other application there": sent or pressed ones
  const rel = all.filter((w) => w.state === "submitted" || pressed.has(w.id));
  const out: string[] = [];
  for (const m of received) {
    // "thank you for your interest ... your application is not complete yet" and "your account was created" are not
    // a company saying it received the application
    const body = `${m.subject} ${m.text.slice(0, 3000)}`;
    if (!RECEIVED_STRICT.test(body) || NOT_RECEIVED.test(body)) continue;
    // a mail from before the press is about something else (an earlier application at the same company)
    const id = confirmedBy(m, left.filter((w) => m.date.getTime() >= pressed.get(w.id)! - 5 * 60 * 1000), all, rel);
    if (!id) continue;
    left = left.filter((w) => w.id !== id);
    const at = m.date.toISOString();
    const dir = join(stateDir, "inbox", "answers");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${at.replace(/[:.]/g, "-")}-${id.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 60)}.json`), JSON.stringify({ job: id, url: "", submittedAt: at, sent: true, auto: true, answers: [] }, null, 1) + "\n");
    out.push(id);
    log.info("confirmed by mail", { id });
  }
  return out;
}
