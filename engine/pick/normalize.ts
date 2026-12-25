/** Normalization used for duplicate checks: company + title must match after this, or the req id must. */

const TITLE_SYNONYMS: [RegExp, string][] = [
  [/\bsr\b\.?/g, "senior"],
  [/\bjr\b\.?/g, "junior"],
  [/\beng\b\.?/g, "engineer"],
  [/\bqa\b/g, "qa"],
  [/\bquality assurance\b/g, "qa"],
  [/\bii\b/g, "2"],
  [/\biii\b/g, "3"],
  [/\biv\b/g, "4"],
  [/\bi\b/g, "1"],
];

export function normTitle(t: string): string {
  let s = t.toLowerCase().replace(/\(.*?\)/g, " ");
  // "- Remote", "- US (East Coast)", "- United States only": a place. "- US Payments Platform" is another role.
  s = s.replace(/[–—-]\s*(remote|hybrid|onsite|us|usa|united states)\b(?!\s+[a-z]+\s+(platform|team|products?|payments|market|sales|operations|engineering))[^–—-]*$/g, " ");
  s = s.replace(/[^a-z0-9 ]+/g, " ");
  for (const [re, to] of TITLE_SYNONYMS) s = s.replace(re, to);
  return s.replace(/\s+/g, " ").trim();
}

const COMPANY_SUFFIX = /\b(inc|llc|l\.l\.c|corp|corporation|co|company|ltd|limited|plc|gmbh|group|holdings|technologies|technology|labs|usa|us)\b\.?/g;

export function normCompany(c: string): string {
  return c
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(COMPANY_SUFFIX, " ")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

/** Requisition id from a job-radar id ("greenhouse:acme:8228651003") or a posting url. */
export function reqIdOf(idOrUrl: string): string | undefined {
  const parts = idOrUrl.split(":");
  if (parts.length >= 3 && !idOrUrl.startsWith("http")) return `${parts[0]}:${parts.slice(2).join(":")}`.toLowerCase();
  const m =
    idOrUrl.match(/greenhouse\.io\/[^/]+\/jobs\/(\d+)/) ??
    idOrUrl.match(/[?&]gh_jid=(\d+)/) ??
    idOrUrl.match(/lever\.co\/[^/]+\/([0-9a-f-]{36})/) ??
    idOrUrl.match(/ashbyhq\.com\/[^/]+\/([0-9a-f-]{36})/) ??
    idOrUrl.match(/myworkdayjobs\.com\/.*_(R?-?\d{3,})/i);
  if (!m) return undefined;
  const host = idOrUrl.includes("greenhouse") || idOrUrl.includes("gh_jid") ? "greenhouse" : idOrUrl.includes("lever.co") ? "lever" : idOrUrl.includes("ashbyhq") ? "ashby" : "workday";
  return `${host}:${m[1]}`.toLowerCase();
}
