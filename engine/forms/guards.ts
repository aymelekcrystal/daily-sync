/**
 * Two guards shared by the cloud and the Chrome extension (bundled into read.js, so pure: no node imports).
 *   - asksAboutAutomation: the form asks whether a bot, an automated tool or AI filled in this application.
 *     Code never answers that and Claude never drafts it: the job goes to her (honesty, her choice 2026-12-08).
 *   - neverLearn: answers that must not become a saved answer for every later form (secrets, dates, pay,
 *     links, per-company texts, and the automation question itself).
 */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const AI = String.raw`(ai|a i|artificial intelligence|chat ?gpt|gpt|llms?|large language models?|generative ai|gen ai|genai)`;
const APP = String.raw`(applications?|resumes?|cvs?|cover letters?|this form|submissions?|(your|these|the|my) (answers|responses))`;
const AUTOMATION = [
  /\b(automated applicant|ai agent|bot|automated (tool|tools|system|software|service)(?! (tests?|testing|test suites?|qa|checks?)\b)|auto ?apply|autofill(ed)? (tool|service)|robot)\b/,
  new RegExp(String.raw`\b${AI}\b.*\b${APP}\b`),
  new RegExp(String.raw`\b${APP}\b.*\b${AI}\b`),
  /\b(written|completed|filled( out)?|generated|prepared|submitted|assisted) (by|with|using) (an? )?(ai|human|person|tool|bot|chat ?gpt|software)\b/,
  /\bare you (a )?(real )?(human|person)\b(?! of\b)/,
  // seen on waiting forms 2026-12-24: "Are you applying via an automated script or spoofing?", "To confirm you are a human applicant, select..."
  /\b(automated scripts?|spoofing)\b/,
  /\b(confirm|prove|verify) (that )?you are (a )?(real )?(human|person)\b/,
];

export function asksAboutAutomation(label: string): boolean {
  const k = norm(label);
  return AUTOMATION.some((re) => re.test(k));
}

// a picture code (CAPTCHA) is new on every page: one saved from a Zoho form would be typed into the next (2026-12-24)
const NEVER = /password|captcha|(verification|security|confirmation) code|characters (shown|you see|in the (image|picture))|social security|\bssn\b|date of birth|\bdob\b|driver'?s? licen[cs]e|licen[cs]e number|passport|\bdate\b|salary|compensation|\bpay\b|hourly rate|\brate\b|website|portfolio|github|linkedin|\burl\b|why (do you|are you|us|this|join)|cover letter|tell us about|how did you (hear|find|learn)|where did you (hear|find|see)|referr|link to (this )?(job|posting|position)|(job|posting) (link|url)|requisition/i;

export function neverLearn(label: string): boolean {
  return NEVER.test(label) || asksAboutAutomation(label);
}
