/**
 * Salary from the posting's own text (her rule): midpoint of the posting's range, also when it is below her range.
 * Hourly ranges stay hourly. No range -> her range / single number.
 */
export interface PostingPay {
  min: number;
  max: number;
  unit: "year" | "hour";
}

const NUM = String.raw`\$\s?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*([kK])?`;
const RANGE = new RegExp(`${NUM}\\s*(?:-|–|—|to)\\s*${NUM}(?:\\s*(?:/|per|a)\\s*(hour|hr|year|yr|annum|month|mo|day|week|wk|daily|weekly))?`, "i");

function toNum(n: string, k?: string): number {
  const v = parseFloat(n.replace(/,/g, ""));
  return k ? v * 1000 : v;
}

export function parsePay(text: string | null | undefined): PostingPay | null {
  if (!text) return null;
  const m = RANGE.exec(text);
  if (!m) return null;
  // "$60 - $80k": the k of the second number is also the first's
  let min = toNum(m[1]!, m[2] ?? (m[4] && parseFloat(m[1]!.replace(/,/g, "")) < 1000 ? m[4] : undefined)),
    max = toNum(m[3]!, m[4] ?? m[2]);
  if (!(min > 0) || max < min) return null;
  const unitWord = (m[5] ?? "").toLowerCase();
  // a day or week rate, or a bonus range, is not her yearly or hourly pay (sixth review B17)
  if (/^(day|week|wk|daily|weekly)/.test(unitWord) || /\b(per|a|\/) ?(day|week)\b|\b(daily|weekly)\b/i.test(text.slice(m.index, m.index + m[0].length + 12))) return null;
  if (/\b(bonus|sign[- ]?on|signing|stipend|relocation)\b/i.test(text.slice(m.index + m[0].length, m.index + m[0].length + 25))) return null;
  // a monthly range is yearly pay twelve times over
  if (/^mo/.test(unitWord)) [min, max] = [min * 12, max * 12];
  const unit = /hour|hr/.test(unitWord) || max < 1000 ? "hour" : "year";
  if (unit === "year" && max < 20000) return null;
  return { min, max, unit };
}

export function midpoint(p: PostingPay): number {
  const mid = (p.min + p.max) / 2;
  return p.unit === "hour" ? Math.round(mid) : Math.round(mid / 1000) * 1000;
}

export const fmtMoney = (n: number): string => "$" + n.toLocaleString("en-US");
