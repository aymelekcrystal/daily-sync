/**
 * Two workflows can write the state at the same time (the scheduled run, a quick run after a button or a send from
 * her Chrome, a draft run). When the push finds a conflicting change, the state files are merged here instead of
 * giving up (a failed push loses that run's records):
 *   - queue.json is derived: ours is kept and the caller writes it again from the merged jobs;
 *   - a job file: the version with the longer history (it moved further) wins; equally long ones are merged field by field;
 *   - lists (ledger, posted mail ids, senders, style examples): both sides' entries, no duplicates;
 *   - answers.yaml: ours, plus learned answers and fact matches only the other side has;
 *   - anything else: ours.
 */
import { parseDocument } from "yaml";

type Item = { n?: number; label?: string; answer?: unknown; byHer?: boolean; drafted?: boolean };
type Rec = { form?: { items?: Item[] }; fit?: { at?: string }; slack?: { ts?: string }; checkedAt?: string; [k: string]: unknown };

/** Two versions of a job file that moved equally far (a draft run and a full run): ours, plus what only the other
 *  side has: her answers and drafts, a newer fit verdict, a newer Slack message, the later check time. */
function mergeJob(up: Rec, ours: Rec): Rec {
  const out: Rec = { ...up, ...ours };
  if (up.form?.items && ours.form?.items && up.form.items.length === ours.form.items.length) {
    out.form = { ...ours.form, items: ours.form.items.map((it, i) => {
      const u = up.form!.items![i]!;
      if (u.n !== it.n || u.label !== it.label) return it;
      if (u.byHer && !it.byHer) return u;
      if (u.answer !== undefined && it.answer === undefined) return u;
      return it;
    }) };
  }
  if (up.fit && (!ours.fit || (up.fit.at ?? "") > (ours.fit.at ?? ""))) out.fit = up.fit;
  if (up.slack && (!ours.slack || Number(up.slack.ts ?? 0) > Number(ours.slack.ts ?? 0))) out.slack = up.slack;
  if ((up.checkedAt ?? "") > (ours.checkedAt ?? "")) out.checkedAt = up.checkedAt;
  return out;
}

/**
 * What the side that lost a merge alone knew and must not be lost with it: her own answers, a written draft, and
 * her approval (her Gönder met a run that had only added a note: the record went back to "waiting").
 */
function carry(win: Rec, lose: Rec): Rec {
  const out: Rec = { ...win };
  const wi = win.form?.items, li = lose.form?.items;
  if (wi && li && wi.length === li.length) {
    out.form = { ...win.form, items: wi.map((it, i) => {
      const l = li[i]!;
      if (l.n !== it.n || l.label !== it.label) return it;
      if (l.byHer && !it.byHer) return l;
      if (l.answer !== undefined && it.answer === undefined) return l;
      return it;
    }) };
  }
  if (lose.state === "approved" && win.state === "posted") {
    const h = (lose.history as { state?: string; at?: string }[] | undefined) ?? [];
    const at = [...h].reverse().find((x) => x.state === "approved")?.at ?? new Date().toISOString();
    out.state = "approved";
    out.history = [...((win.history as unknown[] | undefined) ?? []), { state: "approved", at, note: "her approval, kept across two runs that wrote at once" }];
  }
  return out;
}

export function mergeState(path: string, upstream: string, ours: string): string {
  if (/\/queue\.json$/.test(path)) return ours;
  if (/\/answers\.ya?ml$/.test(path)) {
    const up = parseDocument(upstream).toJSON() as { learned?: Record<string, string>; factMap?: Record<string, unknown> } | null;
    const doc = parseDocument(ours);
    for (const [k, v] of Object.entries(up?.learned ?? {})) if (!doc.hasIn(["learned", k])) doc.setIn(["learned", k], v);
    for (const [k, v] of Object.entries(up?.factMap ?? {})) if (!doc.hasIn(["factMap", k])) doc.setIn(["factMap", k], doc.createNode(v));
    return doc.toString();
  }
  if (!path.endsWith(".json")) return ours;
  let a: unknown, b: unknown;
  try {
    a = JSON.parse(upstream);
    b = JSON.parse(ours);
  } catch {
    return ours;
  }
  const out = (v: unknown) => (path.includes("/jobs/") || path.endsWith("ledger.json") ? JSON.stringify(v, null, 1) : JSON.stringify(v)) + "\n";
  if (Array.isArray(a) && Array.isArray(b)) {
    const seen = new Set(a.map((x) => JSON.stringify(x)));
    return out([...a, ...b.filter((x) => !seen.has(JSON.stringify(x)))]);
  }
  const hist = (v: unknown) => ((v as { history?: unknown[] })?.history ?? []).length;
  if (path.includes("/jobs/")) {
    // a recorded send is never lost to a merge: the side that says "submitted" wins
    const st = (v: unknown) => (v as { state?: string })?.state;
    if (st(a) === "submitted" && st(b) !== "submitted") return out(a);
    if (st(b) === "submitted") return ours;
    // nor "maybe sent", "being sent" or her own skip: the side further along wins before history length counts
    const rank = (v: unknown) => ["unsure", "submitting"].indexOf(st(v) ?? "") >= 0 ? 2 : st(v) === "skipped" ? 1 : 0;
    if (rank(a) !== rank(b)) return rank(a) > rank(b) ? out(a) : ours;
    if (hist(a) !== hist(b)) return out(hist(a) > hist(b) ? carry(a as Rec, b as Rec) : carry(b as Rec, a as Rec));
    return out(carry(mergeJob(a as Rec, b as Rec), a as Rec));
  }
  return ours;
}
