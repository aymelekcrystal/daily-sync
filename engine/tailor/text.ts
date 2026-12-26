/**
 * Word lists and pure text helpers, ported 1:1 from the Resume tailor page (resume-tailor/index.html,
 * version 1794514594-2452). Rule numbers refer to resume_tailor_rules.md. Do not change a list here without
 * changing the rules file first: these lists ARE the rules.
 */

export const COUNTS = [6, 5, 6, 4] as const; // 6.1 Teladoc, Allstate, Pendo, Affirm

export const norm = (t: unknown): string =>
  String(t ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export const esc = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const STOP = new Set(
  "a an the and or of to for with in on at by from into across as via its their her our this that these those using use used through within over under while".split(" "),
);

// 5.7 tool, framework and language names: never in the summary.
export const TOOL_WORDS = ["playwright", "selenium", "selenium grid", "cypress", "appium", "webdriverio", "puppeteer", "postman", "rest assured", "karate", "jest", "pytest", "testng", "junit", "mocha", "cucumber", "gherkin", "jmeter", "k6", "gatling", "locust", "jenkins", "github actions", "github", "gitlab", "git", "jira", "maven", "gradle", "docker", "kubernetes", "azure devops", "java", "python", "typescript", "javascript", "c#", "c sharp", ".net", "kotlin", "swift", "ruby", "golang", "sql", "oracle sql", "postgresql", "mysql", "mongodb", "jdbc", "browserstack", "sauce labs", "testrail", "zephyr", "xray", "node.js", "react", "page object model", "soapui", "loadrunner", "katalon", "robot framework", "tosca", "lambdatest", "allure", "newman", "vitest", "nunit", "xunit", "specflow", "webdriver"];

// 6.31 banned words.
export const BANNED = ["remote", "remote-first", "remote team", "hybrid", "onsite", "on-site", "distributed team", "fast-paced", "passionate", "proven track record", "results-driven", "results-oriented", "dynamic", "leverage", "leveraging", "seamless", "seamlessly", "robust", "cutting-edge", "synergy", "spearhead", "spearheaded", "thrive", "world-class", "best-in-class", "detail-oriented", "self-starter", "innovative", "elevate", "empower", "holistic", "meticulous", "adept", "showcase", "dedicated", "driven professional", "track record", "deep expertise", "in today's"];

export function bannedHits(t: unknown): string[] {
  const n = " " + String(t ?? "").toLowerCase().replace(/[^a-z0-9'\- ]+/g, " ").replace(/\s+/g, " ") + " ";
  return BANNED.filter((b) => n.includes(" " + b + " ") || (b.endsWith("ing") ? false : n.includes(" " + b + "s ")));
}

const GENERIC_WORDS = new Set(
  "application applications writing programming software engineer engineering level levels unit integration test tests testing automated automation framework frameworks ui api apis rest request requests response responses payload payloads data setup set up pull ci cd pipeline pipelines unit backend back end mocking mocking stubbing stub stubs mock mocks contract contracts consumer driven schema validation third party integration integrations performance load browser end to and or of for with in regression functional smoke cross manual exploratory quality assurance qa defect defects tracking management lifecycle risk based strategy plan planning case cases script scripts scripting suite suites coverage version control code review reviews continuous delivery deployment web mobile service services database databases environment environments condition conditions check checks checking acceptance criteria accessibility security usability compatibility e2e bdd tdd sql ai ml llm llms evaluation evals prompt prompts engineering observability monitoring reporting analysis root cause driven decision making ownership attention detail written oral communication self healing powered generative model models microservices integration".split(" "),
);
const ACRONYM: Record<string, string> = { sdet: "SDET", qe: "QE", ui: "UI", api: "API", apis: "APIs", rest: "REST", ci: "CI", cd: "CD", qa: "QA", sql: "SQL", ai: "AI", ml: "ML", llm: "LLM", llms: "LLMs", e2e: "E2E", bdd: "BDD", tdd: "TDD" };

export function isGenericTerm(t: string): boolean {
  const w = norm(t).split(" ").filter(Boolean);
  return w.length > 0 && w.every((x) => GENERIC_WORDS.has(x)) && !/[a-z][A-Z]/.test(String(t).replace(/^[A-Z]+/, ""));
}

export function caseGeneric(t: string): string {
  return String(t)
    .split(/(\s+|-|\/)/)
    .map((p) => {
      const l = p.toLowerCase();
      return ACRONYM[l] ?? (/^\s+$|^-$|^\/$/.test(p) ? p : l);
    })
    .join("");
}

const TITLE_SMALL = new Set(["in", "of", "and", "for", "the", "to", "on", "at", "with"]);
/**
 * The role name only, as a resume title: "Quality Assurance Engineer (Forward Deployed / Agentic AI) US/CAN REMOTE"
 * -> "Quality Assurance Engineer"; "Junior SDET, Trading Platform" -> "Junior SDET"; bilingual "A | B" -> "A".
 */
export function cleanTitle(t: string): string {
  let x = String(t || "").split(/\s+\|\s+/)[0]!;
  x = x.replace(/\([^)]*\)|\[[^\]]*\]/g, " ");
  x = x.split(/\s*,\s*|\s+[-–—]\s+/)[0]!;
  x = x.replace(/\b(us|usa|u\.s\.|can|us\/can|remote|hybrid|on-?site|onsite|contract|full[- ]time|part[- ]time|w2|1099)\b\.?/gi, " ");
  x = x.replace(/[\/]+\s*$/, "").replace(/\s+/g, " ").trim();
  return x || String(t || "").trim();
}

const ROLE_NOUN = /^(engineers?|analysts?|testers?|sdets?|specialists?|developers?|leads?)$/i;
const ROLE_WORD = /^(qa|qe|quality|assurance|tests?|testing|automation|automated|software|development|engineering|manual|functional|mobile|web|api|ui|in|of|and|senior|sr\.?|junior|jr\.?|associate|staff|principal|mid|i{1,3}|iv|[1-4])$/i;
/**
 * The line under her name: the posting's role, in plain role words only. A posting's title also carries tools
 * ("UFT Senior Test Automation Engineer"), requisition numbers, labels ("Evergreen Posting:", "Top Graduate") and
 * levels she does not hold (Manager, Architect); none of that may stand on her resume as her own title
 * ("C - Test Engineer" became the headline "C"). Empty when no plain role name is left: the caller uses her own.
 */
export function roleTitle(t: string): string {
  const parts = String(t || "")
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .split(/\s+\|\s+|\s*[,:;]\s*|\s*[-–—]+\s*/)
    .flatMap((x) => x.split("/")) // "QA Analyst/Business Analyst": the first of the roles that is a plain one
    .map((x) => x.split(/\s+/).filter(Boolean));
  for (const words of parts) {
    if (!words.some((w) => ROLE_NOUN.test(w))) continue;
    let kept = words.filter((w) => ROLE_NOUN.test(w) || ROLE_WORD.test(w)).map((w) => (/^sr\.?$/i.test(w) ? "Senior" : /^jr\.?$/i.test(w) ? "Junior" : /^(i{1,3}|iv)$/i.test(w) ? w.toUpperCase() : w.replace(/^(engineer|analyst|tester|sdet|specialist|developer|lead)s$/i, "$1")));
    // nothing after the role itself but its level ("Engineer in Test", "Engineer II"), no loose ends
    while (kept.length && /^(in|of|and)$/i.test(kept[kept.length - 1]!)) kept.pop();
    while (kept.length && /^(in|of|and)$/i.test(kept[0]!)) kept.shift();
    kept = kept.filter((w, i) => !(i > 0 && /^(in|of|and)$/i.test(w) && /^(in|of|and)$/i.test(kept[i - 1]!)));
    const plain = kept.filter((w) => !/^(in|of|and|senior|junior|associate|staff|principal|mid|I{1,3}|IV|[1-4])$/i.test(w));
    // a testing role, not any engineer ("Sr Software Engineer - QA Automation" is not "Senior Software Engineer")
    if (!plain.some((w) => /^(qa|qe|quality|tests?|testing|testers?|automation|automated|sdet)$/i.test(w))) continue;
    if (plain.length >= 2 || plain.some((w) => /^sdet$/i.test(w))) return fmtTitle(kept.join(" "));
  }
  return "";
}

/** 8.10 title case fix: "Qa Automation Engineer" -> "QA Automation Engineer". */
export function fmtTitle(t: string): string {
  return String(t || "")
    .trim()
    .split(/\s+/)
    .map((w, i) =>
      i > 0 && TITLE_SMALL.has(w.toLowerCase())
        ? w.toLowerCase()
        : ACRONYM[w.toLowerCase()] ?? (ACRONYM[w.toLowerCase().replace(/[^a-z]+$/, "")] ? ACRONYM[w.toLowerCase().replace(/[^a-z]+$/, "")]! + w.slice(w.toLowerCase().replace(/[^a-z]+$/, "").length) : null) ?? (w === w.toLowerCase() || (w === w.toUpperCase() && w.length > 3) ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w),
    )
    .join(" ")
    .trim();
}

export const SOFT_RE = /\b(communicat|collaborat|interpersonal|attention to detail|detail oriented|ownership|team player|teamwork|self|problem solving|analytical|critical thinking|leadership|influenc|stakeholder|time management|organiz|adaptab|curios|passion|motivat|proactive|independen|autonom|mentor|multitask|work ethic|fast learner|initiative|accountab)/i;
export const METHOD_RE = /\b(rag|retrieval augmented generation|llm as a judge|tool calling|red teaming|human in the loop|human evaluation|embeddings|vector databases|semantic search|phi|wcag|hitrust|authentication|authorization|test|tests|testing|qa|quality assurance|validation|verification|defect|bug|regression|automation|agile|scrum|kanban|sdlc|stlc|bdd|tdd|ci|cd|pipeline|pipelines|code review|code reviews|traceability|etl|elt|debugging|root cause|monitoring|observability|accessibility|performance|security|compliance|hipaa|soc|gdpr|pci|microservices|data quality|prompt|llm|ai|machine learning|evaluation|evals)\b/i;
export const VAGUE_RE = /^(software engineering|quality engineering|qa engineering|software quality assurance|quality assurance|software qa|test engineering|developer experience|documentation|logs|scripting|software development|engineering|technology|innovation|best practices|qa best practices|qa methodologies|business processes and workflows|automated test writing|test automation programming|continuous process improvement)$/i;
// 6.26 posting boilerplate.
export const LIFT_RE = /\b(api testing tools|automation tools|testing tools|qa methodologies|best practices|automated test scripts|automated testing (scripts|pipelines)|generate reports|actionable insights|comprehensive test coverage|process improvement initiatives|timely resolution|ensure (timely|efficient|consistent|comprehensive)|efficient and consistent testing|prompt engineering test cases|engineering development|devops pipelines|product quality)\b/i;
export const CONTAINER_RE = /\b(tools?|frameworks?|libraries|library|services|best practices|practices|languages?|methodologies|technologies|platforms?|approaches|concepts|principles|environments?|systems?|scripts?|workflows?|processes|capabilities|solutions|datasets?|benchmarks?)$|^(automated testing|automated test|software testing|testing) (scripts?|pipelines?)$|^(automated testing|software testing)$/i;
// 7.8 terms scanned from the posting in code.
export const KNOWN_METHODS = ["HIPAA", "HITRUST", "SOC 2", "GDPR", "WCAG", "prompt injection", "LLM-as-a-judge", "LLM as a judge", "retrieval-augmented generation", "retrieval augmented generation", "RAG", "tool calling", "human evaluation", "red teaming", "LLM evaluation", "AI evaluation", "model evaluation", "vector databases", "Scrum", "Kanban", "accessibility testing", "accessibility", "shell scripting", "infrastructure as code", "IaC", "unit testing", "integration testing", "end to end testing", "end-to-end testing", "API testing", "UI testing", "performance testing", "load testing", "security testing", "regression testing", "smoke testing", "exploratory testing", "manual testing", "mobile testing", "contract testing", "data driven testing", "code review", "code reviews", "test plans", "test cases", "test strategy", "microservices", "HTML", "CSS"];

export const CASE: Record<string, string> = { api: "API", apis: "APIs", sql: "SQL", nosql: "NoSQL", aws: "AWS", gcp: "GCP", ui: "UI", ux: "UX", llm: "LLM", llms: "LLMs", ai: "AI", ml: "ML", qa: "QA", qe: "QE", bdd: "BDD", tdd: "TDD", e2e: "E2E", ci: "CI", cd: "CD", soc: "SOC", iso: "ISO", hipaa: "HIPAA", gdpr: "GDPR", pci: "PCI", json: "JSON", yaml: "YAML", xml: "XML", html: "HTML", css: "CSS", http: "HTTP", rest: "REST", soap: "SOAP", sdk: "SDK", cli: "CLI", sso: "SSO", oauth: "OAuth", jwt: "JWT", saas: "SaaS", ios: "iOS", macos: "macOS", devops: "DevOps", mlops: "MLOps", rag: "RAG", github: "GitHub", gitlab: "GitLab", javascript: "JavaScript", typescript: "TypeScript", pytest: "Pytest", jmeter: "JMeter", testng: "TestNG", junit: "JUnit", postgresql: "PostgreSQL", mysql: "MySQL", mongodb: "MongoDB", graphql: "GraphQL", langchain: "LangChain", langgraph: "LangGraph", langsmith: "LangSmith", deepeval: "DeepEval", openai: "OpenAI", browserstack: "BrowserStack", saucelabs: "Sauce Labs", webdriver: "WebDriver", webdriverio: "WebdriverIO", restassured: "REST Assured", k8s: "K8s", dotnet: ".NET", nodejs: "Node.js", npm: "npm", cicd: "CI/CD" };

export function jdHas(jd: string, term: string): boolean {
  const j = " " + norm(jd) + " ",
    n = norm(term);
  if (!n) return false;
  return j.includes(" " + n + " ") || j.includes(" " + n + "s ") || (n.endsWith("s") && j.includes(" " + n.slice(0, -1) + " "));
}

export function isToolName(t: string, tools: readonly string[] = []): boolean {
  const n = norm(t);
  return tools.some((x) => norm(x) === n) || TOOL_WORDS.includes(String(t).toLowerCase()) || (!!CASE[n] && !/^(ai|ml|qa|qe|ui|ux|ci|cd|bdd|tdd|e2e)$/.test(n));
}

export const splitSlash = (list: readonly unknown[] | undefined): string[] =>
  (list ?? [])
    .flatMap((x) => (/^ci\s*\/\s*cd/i.test(String(x).trim()) ? [String(x)] : String(x).split(/\s*\/\s*/)))
    .map((x) => String(x).trim())
    .filter(Boolean);

/** 8.9 tidy analysis terms: drop years, adjectives, "experience with" prefixes; split real lists. */
export function cleanTerms(list: readonly unknown[]): string[] {
  const out: string[] = [],
    seen = new Set<string>();
  const tidy = (t: unknown) =>
    String(t ?? "")
      .replace(/^[^:]{1,25}:\s*/, "")
      .replace(/\(.*?\)/g, " ")
      .replace(/\b\d+\+?\s*(years?|yrs?)\b( of)?/gi, " ")
      .replace(/^\s*(strong|clear|exceptional|excellent|solid|proven|deep|demonstrated|good|great|hands on|hands-on)\s+/i, "")
      .replace(/^\s*(experience|background|familiarity|knowledge|expertise|proficiency)\s+(with|in|of)\s+/i, "")
      .replace(/^\s*(or|and)\s+/i, "")
      .replace(/^\s*other\s+/i, "")
      .replace(/\s+who\s+.*$/i, "")
      .replace(/[.;]+$/, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  const add = (t0: string) => {
    const t = tidy(t0);
    if (!t || t.split(" ").length > 5 || (/\d/.test(t) && !/[A-Za-z]\d|\d[A-Za-z]/.test(t)) || bannedHits(t).length) return;
    const n = norm(t);
    if (!n || seen.has(n)) return;
    seen.add(n);
    out.push(t);
  };
  for (const raw of list ?? []) {
    const base = tidy(raw);
    const parts = base.split(/,\s*|\s+or\s+/i).map(tidy).filter(Boolean);
    if (parts.length > 1 && parts.every((p) => p.split(" ").length <= 4)) parts.forEach(add);
    else add(base);
  }
  return out;
}

// ---------- bullets: punctuation, tense, weak verbs (6.2, 6.6, 6.21) ----------
export const YEARS_RE = /\b\d+\+?\s*(years?|yrs?)\b/i;

export function stripYears(t: string): string {
  return String(t || "")
    .replace(/[,;]?\s*\b(with|over|bringing|backed by)\s+(over\s+|more than\s+)?\d+\+?\s*(years?|yrs?)(\s+of\s+[a-z\- ]*?(experience|expertise))?\b,?/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.])/g, "$1")
    .replace(/^[\s,;:]+/, "")
    .trim();
}

export const PROTECTED = ["CI/CD"];

/** 6.6 only periods and commas between words. */
export function cleanPunct(t: string): string {
  let v = String(t || "");
  const saved: string[] = [];
  [...PROTECTED]
    .sort((a, b) => b.length - a.length)
    .forEach((k) => {
      v = v.replace(new RegExp(esc(k), "gi"), (m) => {
        saved.push(m);
        return "\u0001" + (saved.length - 1) + "\u0002";
      });
    });
  v = v
    .replace(/\s*&\s*/g, " and ")
    .replace(/\s*;\s*/g, ", ")
    .replace(/\s+[–—-]+\s+|[–—]/g, ", ")
    .replace(/([A-Za-z0-9])-(?=[A-Za-z0-9])/g, "$1 ")
    .replace(/([A-Za-z0-9])\s*\/\s*(?=[A-Za-z0-9])/g, "$1 and ")
    .replace(/,\s*,/g, ",")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.])/g, "$1");
  return v.replace(/\u0001(\d+)\u0002/g, (_, i: string) => saved[+i]!).trim();
}

export function cleanBullet(t0: string): string {
  const t = String(t0 || "").trim();
  if (!YEARS_RE.test(t)) return t;
  const segs = t.replace(/\.$/, "").split(/,\s*/);
  let out = [segs[0], ...segs.slice(1).filter((g) => !YEARS_RE.test(g))].join(", ");
  out = out.replace(/,\s+(to|and|for)\b/g, " $1").replace(/\s{2,}/g, " ").trim();
  return out ? out + "." : t;
}

export const WEAK_VERBS = new Set(["used", "use", "worked", "work", "helped", "help", "assisted", "assist", "responsible", "was", "did", "handled", "utilized"]);
export const PAST_IRREG = new Set(["built", "led", "wrote", "ran", "drove", "set", "took", "made", "kept", "held", "grew", "brought", "taught", "oversaw", "undertook", "upheld", "split", "rebuilt", "rewrote", "found", "sought", "fed", "shaped"]);
export const PIPELINE_BUILD = /\b(build|built|create|created|set up|setup|stand up|stood up|architect|architected|establish|established)\s+(?:(?:a|an|new|the)\s+){0,2}(ci\/cd\s+|ci\s+|jenkins\s+|deployment\s+|release\s+)?pipelines?\b/i;

const PAST_OF: Record<string, string> = { build: "Built", lead: "Led", drive: "Drove", write: "Wrote", run: "Ran", set: "Set", keep: "Kept", hold: "Held", grow: "Grew", bring: "Brought", teach: "Taught", oversee: "Oversaw", rebuild: "Rebuilt", rewrite: "Rewrote", find: "Found", make: "Made", take: "Took", split: "Split", feed: "Fed", shape: "Shaped" };
const PRESENT_OF: Record<string, string> = Object.fromEntries(Object.entries(PAST_OF).map(([k, v]) => [v.toLowerCase(), k.charAt(0).toUpperCase() + k.slice(1)]));

function toPast(w: string): string {
  const l = w.toLowerCase();
  if (PAST_OF[l]) return PAST_OF[l];
  if (/ed$/.test(l) || PRESENT_OF[l]) return w;
  const p = /e$/.test(l) ? l + "d" : /[^aeiou]y$/.test(l) ? l.slice(0, -1) + "ied" : /^(plan|ship|stop|map|scan)$/.test(l) ? l + l.slice(-1) + "ed" : l + "ed";
  return p.charAt(0).toUpperCase() + p.slice(1);
}

const VERBS = "accelerate adapt add align analyze apply architect assess audit automate benchmark build calibrate capture catch champion clarify coach collaborate compare configure connect consolidate construct convert coordinate create cut debug define deliver deploy design detect develop diagnose document drive eliminate enable engineer enhance establish evaluate execute expand extend facilitate gate generate govern guide identify implement improve increase inspect instrument integrate introduce investigate isolate launch lead maintain manage map measure mentor migrate model modernize monitor optimize orchestrate organize own partner perform pilot plan prepare prioritize produce profile prototype provision publish query reconcile reduce refactor refine reproduce resolve restructure review run scale schedule scope screen seed select ship simplify simulate stabilize standardize streamline strengthen support surface test trace track train translate triage troubleshoot unify upgrade validate verify write own report log file draft generate check confirm share present merge release label tag record mock stub observe explain demo communicate fix compare debug triage"
  .split(" ")
  .filter((v, i, a) => a.indexOf(v) === i);
const PAST_TO_PRESENT: Record<string, string> = Object.fromEntries(VERBS.map((v) => [toPast(v).toLowerCase(), v.charAt(0).toUpperCase() + v.slice(1)]));

function toPresent(w: string): string {
  const l = w.toLowerCase();
  if (PRESENT_OF[l]) return PRESENT_OF[l];
  return PAST_TO_PRESENT[l] ?? w;
}

const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

/** 6.21 "Used X to draft Y" -> "Drafted Y with X"; other weak openers get a plain strong verb. */
function fixWeakVerb(text: string, ji: number): string {
  const t = String(text || "");
  const tense = (w: string) => (ji === 0 ? PAST_TO_PRESENT[w.toLowerCase()] ?? w : toPast(w));
  let m = t.match(/^(Used|Use|Utilized|Utilize|Leveraged|Leverage)\s+(.+?)\s+to\s+([a-z]+)\s+(.*)$/s);
  if (m && !/^(the|a|an|be|have|make)$/.test(m[3]!)) {
    const rest = m[4]!.replace(/\.\s*$/, ""),
      k = rest.search(/,\s+[a-z]+ing\b/);
    return k >= 0 ? cap(tense(m[3]!)) + " " + rest.slice(0, k) + " with " + m[2] + rest.slice(k) + "." : cap(tense(m[3]!)) + " " + rest + " with " + m[2] + ".";
  }
  if (/^(Helped|Help|Assisted|Assist)\s/.test(t)) {
    const tk = t.replace(/\.\s*$/, "").split(/\s+/);
    for (let i = 2; i < tk.length - 1; i++) {
      const v = tk[i]!.toLowerCase();
      if ((VERBS.includes(v) || PAST_OF[v]) && !/,$/.test(tk[i - 1]!))
        return cap(tense(v)) + " " + tk.slice(i + 1).join(" ") + " with " + tk.slice(1, i).join(" ").replace(/^to\s+/, "") + ".";
    }
  }
  m = t.match(/^(Helped|Help|Assisted|Assist)\s+to\s+([a-z]+)\s+(.*)$/s);
  if (m) return cap(tense(m[2]!)) + " " + m[3];
  const MAP: Record<string, string> = { used: "Applied", use: "Apply", utilized: "Applied", utilize: "Apply", worked: "Partnered", work: "Partner", helped: "Supported", help: "Support", assisted: "Supported", assist: "Support", handled: "Managed", handle: "Manage" };
  m = t.match(/^([A-Za-z]+)\b/);
  if (!m) return t;
  const w = m[1]!.toLowerCase();
  if (/^responsible for\b/i.test(t)) return (ji === 0 ? "Own" : "Owned") + t.replace(/^responsible for/i, "");
  if (MAP[w]) {
    let v = MAP[w];
    v = ji === 0 ? PAST_TO_PRESENT[v.toLowerCase()] ?? v.replace(/ed$/, "") : v.endsWith("ed") ? v : toPast(v);
    return cap(v) + t.slice(m[1]!.length);
  }
  return t;
}

/** 6.2 Teladoc present tense, other jobs past tense, including inner "..., and review" verbs. */
export function fixTense(text0: string, ji: number): string {
  let text = fixWeakVerb(text0, ji);
  text = String(text || "").replace(/(,?\s+and\s+|,\s+then\s+)([a-z]+)\b/g, (all, sep: string, w: string) => {
    if (ji === 0) {
      const p = PAST_TO_PRESENT[w] ?? PRESENT_OF[w];
      return p ? sep + p.toLowerCase() : all;
    }
    return VERBS.includes(w) || PAST_OF[w] ? sep + toPast(w).toLowerCase() : all;
  });
  const m = String(text || "").match(/^(\s*)([A-Za-z]+)(.*)$/s);
  if (!m) return text;
  const l = m[2]!.toLowerCase();
  const w = ji === 0 ? toPresent(m[2]!) : VERBS.includes(l) || PAST_OF[l] ? toPast(m[2]!) : m[2]!;
  return m[1] + w + m[3];
}

// ---------- AI (6.38-6.41) ----------
export const AI_RE = /\b(AI|LLMs?|GenAI|generative|machine learning|ML|model (outputs?|responses?|versions?|behavior)|prompts?|prompt injection|Copilot|RAG|retrieval augmented|embeddings?|evaluation datasets?|chatbot|agentic)\b/i;

export function jdAiHeavy(jd: string, title: string): boolean {
  if (/\b(ai|ml|llm|genai|machine learning|evaluation|evals?)\b/i.test(title)) return true;
  return (String(jd || "").match(/\b(ai|llm|llms|genai|generative|machine learning|model|models|prompt|prompts|evaluation|evaluations|rag)\b/gi) ?? []).length >= 12;
}

export function jdWantsAI(jd: string): boolean {
  return /\b(ai|a\.i\.|ml|llm|llms|genai|gen ai|generative|machine learning|large language|copilot|agentic|prompt engineering|model evaluation)\b/i.test(String(jd || ""));
}

export type AiTargets = Record<number, [number, number]>;
export function aiTargets(jd: string, title: string): AiTargets {
  if (jdAiHeavy(jd, title)) return { 0: [4, 99], 1: [3, 99], 2: [0, 2], 3: [0, 0] };
  return jdWantsAI(jd) ? { 0: [2, 3], 1: [2, 3], 2: [0, 1], 3: [0, 0] } : { 0: [1, 1], 1: [0, 0], 2: [0, 0], 3: [0, 0] };
}

export const INFRA_RE = /\b(cdk|terraform|cloudformation|pulumi|ansible|aws|azure|gcp|google cloud|kubernetes|k8s|docker|helm|argo cd|argocd|openshift)\b/i;

// ---------- coverage matching ----------
const FILL = new Set(["and", "or", "the", "a", "an", "of", "for", "with", "in", "to", "on", "using"]);
const stem = (w: string) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w.replace(/s$/, ""));
const setupWords = (t: string) => (" " + t + " ").replace(/ (set|sets|setting) up /g, " setup ").trim();

function coversLoose(hay: string, n: string): boolean {
  const want = setupWords(n)
    .split(" ")
    .filter((w) => w && !FILL.has(w))
    .map(stem);
  if (!want.length) return true;
  const words = setupWords(hay.trim())
    .split(" ")
    .filter((w) => w && !FILL.has(w))
    .map(stem);
  const span = want.length + 4;
  for (let i = 0; i < words.length; i++) {
    if (!want.includes(words[i]!)) continue;
    const win = new Set(words.slice(i, i + span));
    if (want.every((w) => win.has(w))) return true;
  }
  return false;
}

/** hay must be " " + norm(text) + " ". */
export function covers(hay: string, term: string): boolean {
  const n = norm(term);
  if (!n) return true;
  if (coversLoose(hay, n)) return true;
  if (hay.includes(" " + n + " ")) return true;
  const sq = (x: string) => x.replace(/ /g, "");
  if (n.includes(" ") && sq(hay).includes(sq(n))) return true;
  if (!n.endsWith("s") && hay.includes(" " + n + "s ")) return true;
  if (n.endsWith("s") && hay.includes(" " + n.slice(0, -1) + " ")) return true;
  return false;
}

export const has = (text: string, term: string): boolean => covers(" " + norm(text) + " ", term);

const GENERIC = new Set("test tests testing automation automated suite suites quality engineer engineering across using with ensure ensuring based release releases workflow workflows team teams product products application applications coverage support".split(" "));
export function contentWords(t: string): Set<string> {
  return new Set(
    norm(t)
      .split(" ")
      .filter((w) => w.length > 3 && !STOP.has(w) && !GENERIC.has(w))
      .map((w) => w.replace(/(ing|ed|es|s)$/, "")),
  );
}
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let i = 0;
  a.forEach((x) => {
    if (b.has(x)) i++;
  });
  return i / (a.size + b.size - i);
}

// ---------- summary (5.x) ----------
export function summaryToolNames(txt: string): string[] {
  const hay = " " + String(txt).toLowerCase().replace(/[^a-z0-9#.+ ]+/g, " ").replace(/\s+/g, " ") + " ";
  const found = TOOL_WORDS.filter((w) => hay.includes(" " + w + " ") || hay.includes(" " + w + ". ") || hay.includes(" " + w + ", "));
  return [...new Set(found)].filter((x) => !(x === "git" && /\bgithub\b/.test(hay)) && !(x === "selenium" && found.includes("selenium grid")));
}
export function summaryAllowed(t: string): boolean {
  const n = norm(t);
  return isGenericTerm(t) || /\b(ai|llm|llms|ml|machine learning|model|models|prompt|prompts|evals?|evaluation|ci|cd|genai|generative)\b/.test(n);
}
export const LETTER_RE = /\b(i|i'm|i've|i am|my|me|you|your|we|our|excited|eager|thrilled|passionate|opportunity|join|joining|look forward|looking forward|contribute to|would love|hiring manager|dear)\b/i;

// ---------- output (3.8) ----------
export function atsSafe(t: string): string {
  return String(t || "")
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/\s*[–—−]\s*/g, ", ")
    .replace(/…/g, "...")
    .replace(/[   ]/g, " ")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.])/g, "$1")
    .trim();
}

const SMALL = new Set(["and", "or", "of", "for", "in", "with", "to", "on", "the", "a", "an", "via"]);
export function fmtSkill(t0: string, tools: readonly string[] = []): string {
  const t = String(t0 || "").replace(/\s+/g, " ").trim();
  if (!t) return t;
  if (tools.includes(t)) return t;
  if (/^llm-as-a-judge$/i.test(t)) return "LLM-as-a-judge";
  if (/^(hipaa|hitrust|phi|wcag|rag|gdpr|soc 2)$/i.test(t)) return t.toUpperCase();
  return t
    .split(" ")
    .map((w, i) =>
      w
        .split(/([/-])/)
        .map((part, j) => {
          if (!part || part === "/" || part === "-") return part;
          const low = part.toLowerCase();
          if (CASE[low]) return CASE[low];
          if (/[A-Z]/.test(part.slice(1)) || /\d/.test(part)) return part.charAt(0).toUpperCase() + part.slice(1);
          if ((i > 0 || j > 0) && SMALL.has(low)) return low;
          return low.charAt(0).toUpperCase() + low.slice(1);
        })
        .join(""),
    )
    .join(" ");
}
