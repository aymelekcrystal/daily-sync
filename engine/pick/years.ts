/**
 * How many years of experience a posting asks for (Crystal 2026-12-13: one application per company, and when a
 * company has several fitting openings, the one asking for the fewest years).
 */

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15 };
const N = String.raw`(\d{1,2}|${Object.keys(NUM).join("|")})`;
// "3+ years", "3-5 years", "3 to 5 years", "minimum of 3 years", "three (3) years"
const YEARS = new RegExp(String.raw`\b${N}\s*(?:\(\d{1,2}\)\s*)?\+?\s*(?:(?:-|–|to)\s*${N}\s*\+?\s*)?(?:years?|yrs?)\b`, "gi");
const EXPERIENCE = /\bexperience|\bexperienced\b|\bbackground\b|\bworking (in|as|with)\b|\bhands[- ]on\b|\bprofessional\b/i;
const NOT_REQUIREMENT = /\b(founded|old|anniversary|history|in business|company|serving|since|track record of|years? (ago|old))\b/i;

const num = (s: string) => NUM[s.toLowerCase()] ?? Number(s);

/** The lowest number of years a requirement line asks for, or undefined when the posting does not say. */
export function requiredYears(description: string): number | undefined {
  let best: number | undefined;
  for (const m of description.matchAll(YEARS)) {
    const at = m.index ?? 0;
    const around = description.slice(Math.max(0, at - 60), at + m[0].length + 80);
    const near = description.slice(Math.max(0, at - 25), at + m[0].length + 15);
    if (!EXPERIENCE.test(around) || NOT_REQUIREMENT.test(near)) continue;
    const n = num(m[1]!);
    if (!(n >= 0 && n <= 25)) continue;
    best = best === undefined ? n : Math.min(best, n);
  }
  return best;
}

/** Seniority from the title, used when the description gives no number (and to break ties). */
export function titleLevel(title: string): number {
  if (/\b(principal|staff|architect|director|head|manager)\b/i.test(title)) return 4;
  if (/\b(lead|leader|senior|sr\.?|iii|iv)\b/i.test(title)) return 3;
  if (/\b(junior|jr\.?|entry|associate|intern|graduate|i)\b/i.test(title)) return 1;
  return 2;
}

/** Lower is easier to get: years asked (unknown counts as a typical mid-level 4), then title level. */
export function experienceScore(title: string, description: string): number {
  const level = titleLevel(title);
  const y = requiredYears(description) ?? [0, 1, 4, 6, 8][level]!;
  return y * 10 + level;
}
