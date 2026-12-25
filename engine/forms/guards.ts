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
  /\b(automated applicant|automated (tool|tools|system|software|service)(?! (tests?|testing|test suites?|qa|checks?)\b)|auto ?apply|autofill(ed)? (tool|service)|robot)\b/,
  new RegExp(String.raw`\b${AI}\b.*\b${APP}\b`),
  new RegExp(String.raw`\b${APP}\b.*\b${AI}\b`),
  /\b(written|completed|filled( out)?|generated|prepared|submitted|assisted) (by|with|using) (an? )?(ai|human|person|tool|bot|chat ?gpt|software)\b/,
  /\bare you (a )?(real )?(human|person)\b(?! of\b)/,
  // seen on waiting forms 2026-12-24: "Are you applying via an automated script or spoofing?", "To confirm you are a human applicant, select..."
  /\b(automated scripts?|spoofing)\b/,
  // declarations that she did not use automation or AI ("I did not use any auto-fill extension", "my own original work")
  /\b(did not|didn t|do not|will not|agree not to|not to|without( the)?( use of)?) (use|using|used|rely on)?\b.*\b(automation|automated|auto ?fill\w*|extensions?|bots?|generative ai|gen ai|ai tools?|ai|chat ?gpt|llms?)\b/,
  /\b(my|our|their) own (original )?work\b|\boriginal work\b|\bnot (written|generated|produced|created) (by|with|using)\b/,
  /\b(confirm|prove|verify) (that )?you are (a )?(real )?(human|person)\b/,
];

// "a bot", "an AI agent", "a robot" ask about the applicant only when the question is not about her work with them
const AGENT = /\b(ai agent|bot|robot)\b/;
const WORK_WITH = /\b(worked|work|built|build|develop\w*|test\w*|platforms?|frameworks?|experience|responsibilit\w*|projects?|products?|automation|evaluat\w*)\b/;

export function asksAboutAutomation(label: string): boolean {
  // "AI-powered applications" are products she tests, not her job application
  const k = norm(label).replace(/\b(ai|a i|llm|gen ai|genai|generative ai) (powered|based|driven|enabled|native|backed|first) (applications?|apps?|products?|systems?|features?)\b/g, "ai products");
  if (AGENT.test(k) && !WORK_WITH.test(k)) return true;
  return AUTOMATION.some((re) => re.test(k));
}

// a picture code (CAPTCHA) is new on every page: one saved from a Zoho form would be typed into the next (2026-12-24)
const NEVER = /password|captcha|(verification|security|confirmation) code|characters (shown|you see|in the (image|picture))|social security|\bssn\b|date of birth|\bdob\b|driver'?s? licen[cs]e|licen[cs]e number|passport|\bdate\b|salary|compensation|\bpay\b|hourly rate|\brate\b|website|portfolio|github|linkedin|\burl\b|why (do you|are you|us|this|join)|cover letter|tell us about|how did you (hear|find|learn)|where did you (hear|find|see)|referr|link to (this )?(job|posting|position)|(job|posting) (link|url)|requisition|https?|\blinks?\b|\bstart\b|\bavailab\w*|notice period|\b(with|for|at|by|join) us\b|\bour (company|team|organization)\b|\b(applied|worked|been employed|interviewed) (for|at|with|by|here)\b|\bbefore\b|\bwhich (location|position|role|office|team|job)\b|\b(location|position|role|office) (are you|you are) applying\b|\boffice (do you )?prefer|\bprefer\w* (office|location)\b|\brecruiter\b/i;

export function neverLearn(label: string): boolean {
  return NEVER.test(label) || asksAboutAutomation(label);
}
