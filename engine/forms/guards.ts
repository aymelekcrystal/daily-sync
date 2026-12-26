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
  // who or what filled in the application (fifth review, 2026-12-25): "personally completed", "answers are my own",
  // "submitting manually", "not used any software ... on my behalf", "I typed these responses myself", "I am a human"
  new RegExp(String.raw`\b(automation|automated|auto ?fill\w*|browser extensions?|plug ?ins?|third ?party( services?| tools?| software| apps?)?|copilot|language models?|generative|chat ?gpt|llms?|software|tools?|bots?|someone else|anyone else|another person)\b.*\b(this application|to apply|(your|this|my) (application|submission)|this form|on (your|my) behalf|(these|my) (answers|responses))\b`),
  new RegExp(String.raw`\b(this application|(your|this|my) (application|submission)|this form)\b.*\b(automation|automated|auto ?fill\w*|browser extensions?|plug ?ins?|third ?party|copilot|language models?|generative|chat ?gpt|llms?|bots?|someone else|anyone else|another person)\b`),
  /\bpersonally (fill\w*|complet\w*|wr[io]t\w*|typed|submitt\w*|prepared|answered)\b|\b(answers|responses) (are|were) (all )?(my|your) own\b|\btyped\b.*\b(myself|yourself)\b/,
  /\bmanually\b.*\b(appl\w*|submit\w*|form)\b|\b(appl\w*|submit\w*|form)\b.*\b(manually|by hand)\b/,
  /\bi am (a )?(human|real person|the person applying)\b|\bthe person applying\b/,
  /\bif you are an? (ai|bot|llm|robot|machine|(large )?language model)\b|\b(type|include|write|enter) the word\b/,
  // sixth review X7: named assistants, agents and services next to this application or its answers
  new RegExp(String.raw`\b(claude|gemini|copilot|chat ?gpt|gpt\w*|bard|perplexity|grok|ai assistants?|chat ?bots?|ai agents?|an agent|third ?part\w*( services?| tools?| software| apps?)?|browser extensions?|yourself|someone else|anyone else|another person)\b.*\b(this application|(your|my) application|to apply|these answers|(your|my) (answers|responses)|this submission|this form|questions on this page|(prepare|prepared|write|wrote|written|complete|completed|fill|filled|answer|answered) (this|these|it))\b`),
  // seventh review B13: a tool / AI / script within a few words of applying or answering, and "are you an AI"
  /\b(tools?|ai|automation|bots?|assistants?|software|extensions?|scripts?|plugins?)\b(\s+\w+){0,4}\s+(apply|applying|answering|(this|your|the) application|(answer|answering) (this|these|the) questions?|fill(ing)?( in| out)? (this|the) (form|questionnaire|application)|this questionnaire|submit(ting)? (this|your))\b/,
  /\bare you (an? )?(ai|bot|robot|machine|(ai |large )?language model|llm|human)\b/,
  /\b(written|prepared|completed|filled( out)?|answered|submitted|typed) by (you|yourself)\b|\bby yourself\b|\b(did|has|have) (anyone|someone|somebody) (else )?help\w*\b|\bmass apply\w*\b|\bapplication services?\b|\b(this application|(your|this|my) (application|submission)|this form)\b.*\b(on (your|my) behalf|agents?|assistants?|claude|gemini|copilot|chat ?bots?|someone|anyone|somebody)\b/,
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
const NEVER = /password|captcha|(verification|security|confirmation) code|characters (shown|you see|in the (image|picture))|social security|\bssn\b|date of birth|\bdob\b|driver'?s? licen[cs]e|licen[cs]e number|passport|\bdate\b|salary|compensation|\bpay\b|hourly rate|\b(desired|expected|target|bill|billing|pay|day|daily|contract) rate\b|\brate (expectation|requirement)s?\b|website|portfolio|github|linkedin|\burl\b|why (do you|are you|us|this|join)|cover letter|tell us about|how did you (hear|find|learn)|where did you (hear|find|see)|referr|link to (this )?(job|posting|position)|(job|posting) (link|url)|requisition|https?|\blinks?\b|\bstart\b|\bavailab\w*|notice period|\b(with|for|at|by|join) us\b|\bour (company|team|organization)\b|\b(applied|worked|been employed|interviewed) (for|at|with|by|here)\b|\bbefore\b|\bwhich (location|position|role|office|team|job)\b|\b(location|position|role|office) (are you|you are) applying\b|\boffice (do you )?prefer|\bprefer\w* (office|location)\b|\brecruiter\b/i;

// private topics and pay, whatever the wording (fifth review B38: these were learned into the public repository)
const PRIVATE = /\b(born|earn\w*|making|paid|salary|tobacco|nicotine|drugs?|marijuana|cannabis|alcohol|medication\w*|physical (exam\w*|limitation\w*)|native (language|tongue)|first language|mother tongue|lift\w*|wages?|ctc|ote|income|bonus\w*|guilty|no contest|probation|parole|dui|dwi|disciplin\w*|drug tests?|code sent|security questions?|maiden name|gender|sex|race|ethnic\w*|hispanic|latin[oax]|veteran|origin|nationality|citizen\w*|immigration|visa|birth\w*|over \d+|dependents?|allerg\w*|vaccin\w*|accommodat\w*|height|weight|affiliation|union|credit|address|emergency|references?|smok\w*|person of colou?r|identify as|alien|registration|sexual|orientation|pronouns?|religio\w*|disabilit\w*|medical|health|criminal|convict\w*|felony|arrest\w*|marital|pregnan\w*|age)\b/i;
// what may be learned at all: her skills and work set-up, the same for every employer (an allow-list, not a deny-list)
const LEARN_OK = /\b(how many years|years of|years experience|rate your|rating of|proficiency level|skill level|(testing|test|qa|automation) tools?|tools (do you|have you)|programming languages?|operating systems?|experience\w*|knowledge|understanding|familiar\w*|proficien\w*|skills?|expertise|frameworks?|technolog\w*|platforms?|configuration|setup|tools?|languages?|environments?|servers?|devices?|laptop|computer|operating systems?|comfortable|willing|worked with|tested|testing|automation|qa|certifications?|fundamentals|git|aws|api|degree|major|field of study|school|university|college|job title|title|city|state|shifts?|schedule|hours|prefer\w*|(first|last|middle|given|family|preferred|full|legal) name|surname|e ?mail)\b/i;

/** A private topic (health, record, pay, age, origin ...), whatever the answer's length: never leaves her browser. */
export const privateTopic = (label: string): boolean => PRIVATE.test(norm(label));

/** Secrets, pay, links, per-company texts, private topics and the automation question: never kept or reused. */
export function unsafeToKeep(label: string): boolean {
  return PRIVATE.test(norm(label)) || NEVER.test(label) || asksAboutAutomation(label);
}

export function neverLearn(label: string): boolean {
  return !LEARN_OK.test(norm(label)) || unsafeToKeep(label);
}
