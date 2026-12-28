import { parse } from "yaml";

/**
 * Her wish (2026-12-28): (almost) no postings from consulting, IT-outsourcing or staffing companies, and no effort
 * spent preparing them. job-radar drops them from the feed; this is the same rule for what the engine already took.
 * The company list lives in job-radar's config.yaml (consulting_companies / consulting_keep), so there is one list.
 * Keep the patterns below in step with job-radar jr/filters.py (class Consulting).
 */
const NAME = /\b(consult\w*|staffing|recruit\w*|talent|manpower|placements?|hires?|it careers|infotek|infotech)\b/i;
const TEXT = /\b(c2c|corp(?:oration)?[- ]to[- ]corp(?:oration)?|h-?1b transfers?|w-?2 only|only w-?2|prime vendor|end[- ]client)\b/i;
// "for our client's team" is a placement; "join our Client QA team" (PlayStation) is not, hence a lower-case "client"
const CLIENT = /\b(?:[Ff]or|[Aa]t|[Jj]oin|[Jj]oining|[Oo]n behalf of) (?:our|a) client(?:'s|\u2019s)?(?!s)\b(?! (?:qa|team|partners|success|services)\b)|\b[Oo]ur client (?:is|has|seeks|is seeking|requires|needs)\b/;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function namesRe(names: unknown): RegExp | undefined {
  const xs = (Array.isArray(names) ? names : []).map((n) => String(n ?? "").trim().toLowerCase()).filter(Boolean);
  return xs.length ? new RegExp(`(?<![a-z0-9])(?:${xs.map(esc).join("|")})(?![a-z0-9])`, "i") : undefined;
}

export class Consulting {
  private names?: RegExp;
  private keep?: RegExp;
  constructor(cfg: { consulting_companies?: unknown; consulting_keep?: unknown }) {
    this.names = namesRe(cfg.consulting_companies);
    this.keep = namesRe(cfg.consulting_keep);
  }

  /** "name" / "list" / "text" when the posting comes from a consulting or staffing firm, else "". */
  why(company: string, text = ""): "" | "name" | "list" | "text" {
    const c = company ?? "";
    if (this.keep?.test(c)) return "";
    if (NAME.test(c)) return "name";
    if (this.names?.test(c)) return "list";
    const t = text.slice(0, 20000);
    if (t && (TEXT.test(t) || CLIENT.test(t))) return "text";
    return "";
  }
}

export function consultingFrom(configYaml: string): Consulting {
  return new Consulting((parse(configYaml) ?? {}) as Record<string, unknown>);
}

/** job-radar's config.yaml sits next to docs/jobs.json in the same repository. */
export function configUrlOf(jobsUrl: string): string {
  return jobsUrl.replace(/\/docs\/jobs\.json$/, "/config.yaml");
}

export async function loadConsulting(jobsUrl: string): Promise<Consulting> {
  const r = await fetch(configUrlOf(jobsUrl), { headers: { "user-agent": "daily-sync" } });
  if (!r.ok) throw new Error(`GET config.yaml -> HTTP ${r.status}`);
  return consultingFrom(await r.text());
}
