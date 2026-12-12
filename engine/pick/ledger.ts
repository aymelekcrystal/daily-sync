import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { FeedJob, LedgerEntry } from "../core/types.js";
import { normCompany, normTitle, reqIdOf } from "./normalize.js";

export type DupVerdict = "new" | "duplicate" | "uncertain";

/** Every application ever made (by her or by the engine). Private: lives in profile/. */
export class Ledger {
  entries: LedgerEntry[];

  constructor(
    private path: string,
    entries?: LedgerEntry[],
  ) {
    this.entries = entries ?? (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as LedgerEntry[]) : []);
  }

  save(): void {
    const tmp = this.path + ".tmp";
    writeFileSync(tmp, JSON.stringify(this.entries, null, 1) + "\n");
    renameSync(tmp, this.path);
  }

  add(e: LedgerEntry): void {
    this.entries.push({ ...e, reqId: e.reqId ?? reqIdOf(e.id ?? e.url ?? "") });
  }

  /**
   * Same req id, or same company + same normalized title = duplicate. Same company with a title that differs only
   * by level words (senior / 2 / remote) is "uncertain", and uncertain is skipped by the picker.
   */
  check(job: Pick<FeedJob, "id" | "url" | "company" | "title">, extra: LedgerEntry[] = []): DupVerdict {
    const rid = reqIdOf(job.id) ?? reqIdOf(job.url);
    const c = normCompany(job.company);
    const t = normTitle(job.title);
    const core = stripLevel(t);
    let verdict: DupVerdict = "new";
    for (const e of [...this.entries, ...extra]) {
      if (e.id && e.id === job.id) return "duplicate";
      const erid = e.reqId ?? reqIdOf(e.id ?? e.url ?? "");
      // a short number is only unique inside one company's board ("oracle:25968"): it needs the same company too
      if (rid && erid && rid === erid && (strongId(rid) || (c && normCompany(e.company) === c))) return "duplicate";
      if (e.url && sameUrl(e.url, job.url)) return "duplicate";
      // one posting found twice (the company's board and an open dataset give it different ids and addresses)
      if (e.id && e.url && idTail(e.id) === idTail(job.id) && host(e.url) && host(e.url) === host(job.url)) return "duplicate";
      if (normCompany(e.company) !== c || !c) continue;
      if (!e.title) {
        verdict = "uncertain"; // she applied to this company but the role is unknown
        continue;
      }
      const et = normTitle(e.title);
      if (et === t) return "duplicate";
      if (stripLevel(et) === core) verdict = "uncertain";
    }
    return verdict;
  }
}

function stripLevel(t: string): string {
  return t.replace(/\b(senior|junior|lead|staff|principal|1|2|3|4|remote|hybrid|us|usa)\b/g, " ").replace(/\s+/g, " ").trim();
}

/** Long ids (UUIDs, 7+ characters) are unique on their own; "265" is not. */
function strongId(rid: string): boolean {
  return (rid.split(":").pop() ?? "").length >= 7;
}

/** Last part of a job-radar id: the posting's own number on its board. */
function idTail(id: string): string {
  return id.split(":").pop()!.toLowerCase();
}

function host(u: string): string {
  try {
    return new URL(u).host.toLowerCase();
  } catch {
    return "";
  }
}

function sameUrl(a: string, b: string): boolean {
  const n = (u: string) => u.split(/[?#]/)[0]!.replace(/\/+$/, "").toLowerCase();
  return n(a) === n(b);
}
