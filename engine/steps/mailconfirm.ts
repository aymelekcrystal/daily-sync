/**
 * A company's "we received your application" mail settles an application whose page never showed a confirmation
 * (2026-12-24: CareerPlug and Workable sends stayed "waiting" although the companies wrote back, and one was then
 * sent a second time). Only postings on which Submit was really pressed are looked at, and only one clear match counts.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { log } from "../core/log.js";
import type { Mail } from "../mail/watch.js";

export interface Waiting { id: string; company: string; title: string }

const plain = (s: string) => ` ${s.toLowerCase().replace(/&amp;/g, "&").replace(/[^a-z0-9]+/g, " ").trim()} `;
const company = (s: string) => plain(s).replace(/ (inc|llc|ltd|corp|corporation|co|company|careers|gmbh|plc)(?= )/g, "").replace(/\s+/g, " ");

/** The one waiting posting this mail confirms, or null when none or more than one fits. */
export function confirmedBy(m: Pick<Mail, "from" | "subject" | "text">, waiting: Waiting[]): string | null {
  const text = plain(`${m.from} ${m.subject} ${m.text.slice(0, 2000)}`);
  const same = waiting.filter((w) => { const c = company(w.company); return c.trim().length >= 4 && text.includes(c); });
  if (same.length === 1) return same[0]!.id;
  const byTitle = same.filter((w) => text.includes(plain(w.title)));
  return byTitle.length === 1 ? byTitle[0]!.id : null;
}

/** Postings on which the extension pressed Submit without seeing a confirmation (its log in state/autolog). */
export function pressedIds(stateDir: string): Set<string> {
  const dir = join(stateDir, "autolog");
  const ids = new Set<string>();
  if (!existsSync(dir)) return ids;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    try {
      const d = JSON.parse(readFileSync(join(dir, f), "utf8")) as unknown;
      for (const e of (Array.isArray(d) ? d : [d]) as { id?: string; job?: string; text?: string }[]) {
        if (/^Submit (pressed|was already pressed)/.test(e.text ?? "")) ids.add(e.id ?? e.job ?? "");
      }
    } catch { /* not a log file */ }
  }
  ids.delete("");
  return ids;
}

/** Writes one "sent" inbox file per confirmed posting; the next run records it like any other send. */
export function confirmByMail(stateDir: string, received: Mail[], waiting: Waiting[]): string[] {
  const pressed = pressedIds(stateDir);
  let left = waiting.filter((w) => pressed.has(w.id));
  const out: string[] = [];
  for (const m of received) {
    const id = confirmedBy(m, left);
    if (!id) continue;
    left = left.filter((w) => w.id !== id);
    const at = m.date.toISOString();
    const dir = join(stateDir, "inbox", "answers");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${at.replace(/[:.]/g, "-")}-${id.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 60)}.json`), JSON.stringify({ job: id, url: "", submittedAt: at, sent: true, auto: true, answers: [] }, null, 1) + "\n");
    out.push(id);
    log.info("confirmed by mail", { id, subject: m.subject.slice(0, 80) });
  }
  return out;
}
