// Daily Sync extension, page side: finds the prepared application for this page, fills it (answers, tailored
// resume, cover letter), marks what is still empty, and when she presses Submit, saves the answers she typed.
(() => {
  if (window.__dsLoaded) return;
  window.__dsLoaded = true;

  // the application systems' own hosts, by the end of the host name ("clever.com" is not lever.co)
  const ATS_HOST = /(^|\.)(icims\.com|greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|jobvite\.com|bamboohr\.com|comeet\.(co|com)|recruitee\.com|teamtailor\.com|breezy\.hr|applytojob\.com|myworkdayjobs\.com|myworkdaysite\.com|oraclecloud\.com|taleo\.net|paylocity\.com|ultipro\.com|ukg\.(com|net)|adp\.com|rippling\.com|personio\.(com|de)|pinpointhq\.com|freshteam\.com|zohorecruit\.(com|eu|in)|careers-page\.com|jazzhr\.com|jazz\.co|paycomonline\.net|paycom\.com|dayforcehcm\.com|successfactors\.(com|eu)|eightfold\.ai|phenompeople\.com|phenom\.com|careerplug\.com|isolvedhire\.com|applicantpro\.com|manatal\.com|gusto\.com|trinethire\.com|clearcompany\.com|avature\.net|csod\.com)$/i;
  const noAcc = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const OPTION = '[role="option"], [class*="select__option"], [id*="-option-"]';
  const SUBMIT_RE = /^\s*(submit( (my|your|the))?( job)?( application)?|apply( now)?|send( (my|your))?( application)?|complete application|finish)\s*$/i;
  // what a page says after a real send ("thank you for your interest" is left out: job postings say it too)
  const CONFIRM_RE = /thank(s| you) for (applying|your (application|submission)|submitting)|application (has been |was |is )?(received|submitted|complete)|we('ve| have) received your (application|submission)|successfully (submitted|applied)(?! (filters?|changes|settings|coupon|code))|application[^.!?]{0,60}successfully sent|successfully sent your application|your application (is|has been) (on its way|sent)/i;
  // the confirmation phrases a text holds; a page confirms a send only with one it did not show before the press (a
  // posting can say "once your application is received", and the real thank-you page then says something else)
  const phrases = (t) => [...new Set((String(t || "").match(new RegExp(CONFIRM_RE.source, "gi")) || []).map((x) => x.toLowerCase().replace(/\s+/g, " ")))];
  // a refusal counts only in a sentence that holds the new confirmation words: "If you have not received a
  // confirmation email, check your spam folder" under a real thank-you is no refusal
  const confirms = (text, before) => {
    const had = new Set(before || []);
    const sentences = String(text || "").split(/(?<=[.!?])\s+|\n+/);
    // "Thank you for applying. Unfortunately something went wrong ...", "Thanks for applying! One more step: verify
    // your email to complete your application": the sentence itself or the one after it says it did not go
    const BAD = /\b(errors?|went wrong|could not|couldn['’]t|unable to|unsuccessful(ly)?|incomplete|except for|one more step|verify your|confirm your e-?mail|try again|not (yet )?(complete|finished|submitted)|required fields?|is missing|are missing|unfortunately|draft|not quite|has not been|have not been|was blocked|were blocked|only when|now complete|attempt|security code)\b/i;
    const fresh = sentences.filter((x, i) => phrases(x).some((y) => !had.has(y)) && !BAD.test(x) && !BAD.test(sentences[i + 1] || ""));
    if (!sentences.some((x) => phrases(x).some((y) => !had.has(y)))) return phrases(text).some((x) => !had.has(x)) && !REFUSED_RE.test(text) && !BAD.test(text);
    if (!fresh.length) return false;
    if (/couldn['’]t process your request/i.test(text)) return false;
    return fresh.some((x) => !REFUSED_RE.test(x) && !/\b(are you sure|once (your|the) application|before (you|your)|after (you|your)|until|will not|won['’]t|cannot|can['’]t|will be|if you|when you|to make sure|make sure|so that|in order to|to ensure)\b/i.test(x))
      // a question box over the form ("Are you sure you want to submit?" with Cancel / Yes) is not the thank-you page
      && ![...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open]')].some((d) => { const r = d.getBoundingClientRect(); return r.width > 0 && r.height > 0 && d.querySelectorAll("button, [role=button], input[type=button], input[type=submit]").length >= 2 && /are you sure|confirm|cancel/i.test(d.innerText || ""); });
  };
  // a password box by what it is, whatever it is called ("Passcode", "Confirm"): never filled, read, learned or recorded
  const pwBox = (f) => { const e = f && f.key ? el(f.key) : null; return !!e && (e.type === "password" || e.hasAttribute("data-ds-code") || /password/i.test(e.getAttribute("autocomplete") || "")); };
  const SECRET = /password|passcode|\bpin\b|social security|\bssn\b|date of birth|\bdob\b|passport|licen[cs]e number|national id|\bid number\b|tax id|\bitin\b|bank|account number|routing|card number|\bcvv\b|security (answer|question)|maiden name|verification code|\d[- ]digit code|one[- ]time (code|password)|\botp\b|code (we|that we|you) (sent|emailed|texted|received)/i;
  // a button that only opens the form (Zoho Recruit)
  // wording that contains the confirmation words but says the opposite
  const REFUSED_RE = /(not|n't|could not|unable to|failed to|before (your|the) application (is|can be)) (be |been )?(successfully )?(submitted|received|sent|processed|complete)|couldn['’]t process your request/i;
  const OPEN_RE = /^(i['’]m interested|quick apply|apply( for (this|the) (job|position|role))?( now)?)$/i; // Zoho Recruit; BambooHR's "Apply for This Job"; Paycom's "Quick Apply" (no account)
  const NEXT_RE = /\b(next|continue|save|back|previous|review|upload|search|add|apply for this|start)\b/i;
  // the button that only goes to the next page of a form with several pages (Workday, Oracle): it sends nothing
  const STEP_RE = /^\s*(next|continue|save (and|&) continue|next step)\s*$/i;
  // Workday: its own buttons and screens, by their stable data-automation-id names
  const WD = (id) => `[data-automation-id="${id}"]`;
  const WD_PROMPT = '[data-uxi-widget-type="selectinput"]';
  // a page of an application with several pages, which may hold one box only (Workday's resume page, Oracle's email page)
  const flowPage = () => !!document.querySelector(`${WD("applyFlowPage")}, quick-email-verification-form, .apply-flow__content`);
  const isWorkday = () => /myworkdayjobs\.com$|myworkdaysite\.com$/.test(location.hostname) || !!document.querySelector(`${WD("applyFlowPage")}, ${WD("adventureButton")}`);
  // never filled from saved answers and never saved (the engine's own rule, bundled into read.js)
  const NEVER = { test: (l) => (typeof self.__dsNeverLearn === "function" ? self.__dsNeverLearn(l) : /password|social security|\bssn\b|date of birth|passport|\bdate\b|salary|website|linkedin|github/i.test(l)) };
  const STOP = new Set(["a", "an", "the", "you", "your", "do", "are", "is", "of", "to", "in", "for", "with", "and", "or", "if", "please", "what", "this", "have", "we", "us", "our", "on", "at", "be"]);

  const send1 = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, (r) => res(r || { ok: false, error: chrome.runtime.lastError?.message })));
  // writes to the repo are retried (GitHub can refuse one while another write lands): a send is never lost silently
  const send = async (msg) => {
    let r = await send1(msg);
    for (let i = 0; i < 3 && !r.ok && msg.type === "inbox"; i++) { await new Promise((ok) => setTimeout(ok, 3000 * (i + 1))); r = await send1(msg); }
    return r;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // the engine's own key (read.js): C++, C# and .NET stay apart from C and NET
  const key = (l) => (self.__dsKey ? self.__dsKey(l || "") : (l || "").toLowerCase().replace(/\*|\(required\)|\(optional\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim());
  const words = (k) => new Set(k.split(" ").filter((w) => w && !STOP.has(w)));
  const norm = (t) => (t || "").replace(/\s+/g, " ").trim().toLowerCase();
  const el = (k) => document.querySelector(`[data-aa-key="${k}"]`);
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

  let state = { job: null, data: null, filled: {}, saved: {}, tried: {}, fields: [], panel: null, learnSent: false };

  // the same question in other words: the same meaningful words, only filler words differ (like the engine)
  function similar(k, keys) {
    // the engine's rule: same meaningful words in the same order ("Java or Python" is not "Java and Python")
    if (self.__dsSimilar) return self.__dsSimilar(k, keys);
    const a = words(k);
    if (a.size < 2) return undefined;
    return keys.find((x) => { const b = words(x); return b.size === a.size && [...a].every((w) => b.has(w)); });
  }

  function findJob(data) {
    // Gönder in Slack opens the page with #ds=<id>&send=1: fill and press Submit by itself (once)
    if (/[#&]auto=1\b/.test(location.hash)) { try { sessionStorage.setItem("ds-auto", "1"); } catch { /* private mode */ } }
    // "try every waiting one": fill and tell what is left, never press Submit (probe=1)
    if (/[#&]probe=1\b/.test(location.hash)) { try { sessionStorage.setItem("ds-probe", "1"); history.replaceState(null, "", location.href.replace(/&probe=1\b/, "").replace(/[#&]auto=1\b/, "")); } catch { /* private mode */ } }
    const m0 = /[#&]ds=([^&]+)/.exec(location.hash);
    if (/[#&]send=1\b/.test(location.hash)) {
      state.autoSend = true;
      // the next page of a form with several pages may be a new document (sign-in, next step): it may still send
      try { if (m0) sessionStorage.setItem("ds-send", decodeURIComponent(m0[1])); } catch { /* private mode */ }
      try { history.replaceState(null, "", location.href.replace(/&send=1\b/, "").replace(/&auto=1\b/, "")); } catch { /* keep going */ }
    }
    const m = /[#&]ds=([^&]+)/.exec(location.hash);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const j = data.jobs.find((x) => x.id === id);
      if (j) { try { sessionStorage.setItem("ds-job", id); } catch { /* private mode */ } return j; }
    }
    // the next step of the same application (the address changes, the #ds tag is gone): only on that posting's own path
    let saved = null;
    try { saved = sessionStorage.getItem("ds-job"); } catch { /* private mode */ }
    if (saved) {
      const j = data.jobs.find((x) => x.id === saved);
      if (j && samePosting(j.url)) {
        try { if (sessionStorage.getItem("ds-send") === j.id) state.autoSend = true; } catch { /* private mode */ }
        return j;
      }
    }
    const here = (location.host + location.pathname).replace(/\/+$/, "").toLowerCase();
    // by address: the same path or one below it, never a longer name that only starts alike (/qa-engineer is not
    // /qa-engineer-ii). A posting's own number or code (in the path or as ?gh_jid=...) must be in this address too:
    // two postings that differ only after "?" are different postings, and the site's front page is none of them.
    const path = (j) => { try { const u = new URL(j.url); return (u.host + u.pathname).replace(/\/+$/, "").toLowerCase(); } catch { return ""; } };
    const fit = data.jobs.filter((j) => {
      const p = path(j), t = jobToken(j.url);
      if (!p) return false;
      if (p === here || here.startsWith(p + "/")) return t ? hasToken(t) : queryFits(j.url);
      return p.startsWith(here + "/") && !!t && hasToken(t); // the posting's page above its form
    });
    fit.sort((a, b) => (path(b) === here) - (path(a) === here) || path(b).length - path(a).length);
    // two that fit equally well: no telling which one this page is
    if (fit[1] && path(fit[1]) === path(fit[0]) && jobToken(fit[1].url) === jobToken(fit[0].url)) return null;
    if (fit[0]) return fit[0];
    // the form on another address of the same company site (ClearCompany: the posting is on apply.clearcompany.com, its
    // Apply opens <company>.clearcompany.com in a new tab, and the tag is gone): a code that is the only one of its kind
    // in the world (a UUID) says which posting it is, wherever on that site it stands
    const twin = data.jobs.filter((j) => {
      const t = jobToken(j.url);
      return UUID_RE.test(t) && hasToken(t) && sameSite(j.url);
    });
    return twin.length === 1 ? twin[0] : null;
  }
  const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const reg = (h) => String(h || "").toLowerCase().split(".").slice(-2).join(".");
  const sameSite = (url) => { try { return location.protocol === "https:" && reg(new URL(url).hostname) === reg(location.hostname); } catch { return false; } };
  // this page's address without the "#..." part: the #ds tag names the posting itself and survives a redirect, so
  // it proves nothing about where the link really led
  const safeHref = () => { const a = location.host + location.pathname + location.search; try { return decodeURIComponent(a).toLowerCase(); } catch { return a.toLowerCase(); } };
  // the posting's number or code as a whole part of the address: /jobs/1234 is not /jobs/12345
  // ... in the path, or as the value of an id key of the query: "?ref=<the code>" on another company's page is no proof
  const ID_KEY = /^(gh_jid|jid|job|jobid|job_id|id|token|req|reqid|req_id|pid|career_job_req_id|jobreqid|jobseqno|opportunityid|requisitionid|postingid|posting_id|vacancyid|positionid|position_id|jobcode|job_code|oid|rid)$/i;
  const hasToken = (t) => {
    if (!t) return false;
    const re = new RegExp("(^|[^a-z0-9])" + String(t).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^a-z0-9]|$)");
    let p = location.host + location.pathname; try { p = decodeURIComponent(p); } catch { /* as it is */ }
    if (re.test(p.toLowerCase())) return true;
    try { for (const [k, v] of new URLSearchParams(location.search)) if (ID_KEY.test(k) && re.test(String(v).toLowerCase())) return true; } catch { /* no query */ }
    return false;
  };
  // a posting whose address has no code of its own but a query ("?opportunity=abc"): every part of that query, apart
  // from tracking parts, must be in this address too
  const queryFits = (url) => {
    try {
      const want = [...new URL(url).searchParams].filter(([k]) => !/^(utm_|src$|source$|ref$|referrer$|lang$|locale$|gh_src$|codes$)/i.test(k));
      const have = new URLSearchParams(location.search);
      return want.every(([k, v]) => have.getAll(k).includes(v));
    } catch { return true; }
  };
  // the part of a posting's address that is its own: an id in the query, else the last path part with a number in it
  function jobToken(url) {
    try {
      const u = new URL(url);
      for (const [k, v] of u.searchParams) if (ID_KEY.test(k) && /^[\w-]{3,}$/.test(v)) return v.toLowerCase();
      const segs = u.pathname.split("/").filter(Boolean).filter((x) => !/^(apply|application|applications|new|form|thanks)$/i.test(x));
      const last = (segs[segs.length - 1] || "").toLowerCase();
      if (last.length >= 4 && /\d/.test(last)) return decodeURIComponent(last);
      // a step of the posting (Oracle ".../job/92860/apply/email", iCIMS "/jobs/1808/<title>/job"): the number after /job(s)/
      const all = u.pathname.split("/").filter(Boolean);
      // (also applytojob "/apply/6ORBbIJZ59/<title>", BambooHR "/careers/293", "/details/200694940/<title>", "/job/R-10407617/<title>")
      const code = (x) => /^[\w-]*\d[\w-]*$/.test(x) && (/^\d{2,}$/.test(x) || x.length >= 6);
      const at = all.findIndex((x, i) => /^(jobs?|requisitions?|postings?|positions?|vacanc(y|ies)|careers?|details|apply|o)$/i.test(x) && code(all[i + 1] || ""));
      return at >= 0 ? decodeURIComponent(all[at + 1]).toLowerCase() : "";
    } catch { return ""; }
  }
  // the posting itself, whatever id the records gave it: its site and its own code
  const postingKey = (j) => { try { const t = jobToken(j.url); return t ? new URL(j.url).hostname.toLowerCase() + "|" + t : ""; } catch { return ""; } };
  // Is this page still that posting? A link that lands on the company's job list, another posting or another site
  // (closed postings do that) must not get this posting's answers, and never its Submit.
  function onPosting() {
    const j = state.job;
    if (!j) return false;
    if (window.top !== window) return state.frameOk !== false; // a frame: the page around it answers for the tab, and is asked again and again
    if (samePosting(j.url)) return true;
    const t = jobToken(j.url);
    if (!hasToken(t)) return false;
    // another site: the posting's code in the address is no proof by itself (anyone can write such a link). It counts
    // on an application system's own host, on the posting's own site, or in a tab this extension opened at the
    // posting itself and the site led on from there
    let home = ""; try { home = new URL(j.url).hostname; } catch { /* no address */ }
    return ATS_HOST.test(location.hostname) || (!!home && reg(home) === reg(location.hostname)) || state.vouched === j.id;
  }

  // the posting's own path (first segments, without /application or /apply): another posting on the same site is not it
  function samePosting(url) {
    try {
      const u = new URL(url);
      if (u.host !== location.host) return false;
      // a posting with a number or code of its own is that posting only where the address holds it (Paylocity's
      // /Recruiting/Jobs/Apply/111 and /222 share every other part)
      const t = jobToken(url);
      if (t) return hasToken(t);
      if (!queryFits(url)) return false;
      const seg = u.pathname.replace(/\/(application|apply)\/?$/, "").split("/").filter(Boolean);
      const here = location.pathname.split("/").filter(Boolean);
      if (seg.length && seg.every((s, i) => here[i] === s)) return true;
      // Workday adds a language to the address on the way ("/en-US/..."): the posting's own name still says it
      const last = u.pathname.replace(/\/(application|apply)\/?$/, "").split("/").filter(Boolean).pop() || "";
      return isWorkday() && last.length > 8 && here.includes(last);
    } catch { return false; }
  }

  // order: this job's prepared answer, then the engine's rules (her fixed answers win over anything learned),
  // then saved answers. A rule that says "leave it" (optional link, automation question) stops here.
  // (a box that was left as the site had it, a pre-set country or a remembered town, is not "put by this code": the
  // last look then leaves that one application to her instead of calling it this code's mistake and halting all)
  function noteFilled(f) { state.filled[key(f.label)] = valueOf(f); if (state.kept && state.kept[f.key]) return; state.put = state.put || {}; state.put[f.key] = 1; }
  // A box under a heading about somebody or something else (a reference, an emergency contact, a row of a work or
  // school history) is never hers to answer from her own details: "First Name" there is the reference's name.
  const OTHERS = /\b(references?|referees?|emergency contact|next of kin|work experience|employment history|work history|professional experience|previous employ\w*|past employ\w*|education(al)?( history| background)?|my experience|certifications?|languages?)\b/i;
  function foreignSection(f) {
    const e = el(f.key) || (f.optionKeys && el(Object.values(f.optionKeys)[0]));
    if (!e) return false;
    if (e.closest('[data-automation-id^="workExperience"], [data-automation-id^="education"], [data-automation-id^="language"], [data-automation-id^="certification"]')) return true;
    let last = null;
    // a section's title is not always a heading element: a short bold or "title" line without a box of its own counts
    const HEADY = 'h1, h2, h3, h4, h5, h6, legend, [role="heading"], [class*="title" i], [class*="header" i], [class*="heading" i], strong, b, p[class*="group" i], div[class*="section" i] > span';
    const PERSON = /\b(references?|referees?|emergency contact|next of kin)\b/i;
    // ... nor any marked element at all: a plain short line that names another person's section counts too
    const titles = [...document.querySelectorAll(HEADY + ", div, p, span, td, th, li, dt")]
      .filter((h) => h.matches(HEADY) || (h.childElementCount === 0 && PERSON.test(h.textContent || "")))
      .filter((h) => !h.closest("label") && !h.querySelector("input, select, textarea, [role=combobox], button") && !(state.panel && state.panel.host.contains(h)) && (h.textContent || "").trim().length > 2 && (h.textContent || "").trim().length < 60);
    for (const h of titles) {
      if (h.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING) { if (/^H\d$|LEGEND/.test(h.tagName) || !h.matches(HEADY) || h.getAttribute("role") === "heading" || OTHERS.test(h.textContent || "") || !last || !OTHERS.test(last.textContent || "") || /title|header|heading/i.test(h.className || "")) last = h; }
      else if (!h.contains(e)) break;
    }
    const t = last ? (last.innerText || last.textContent || "").trim() : "";
    if (!t || t.length >= 60 || !OTHERS.test(t) || key(t) === key(f.label)) return false;
    // the heading's own block (a section wrapped in a box of its own) ...
    let a = last.parentElement;
    while (a && !a.contains(e)) a = a.parentElement;
    const sb = submitButton();
    // (only for sections about another person: screening questions often follow an "Education" block with no heading
    // of their own, and those are hers to answer)
    const person = /\b(references?|referees?|emergency contact|next of kin)\b/i.test(t);
    if (person && a && a.tagName !== "FORM" && a !== document.body && !(sb && a.contains(sb))) return true;
    // ... or, where the form is one flat run of boxes, the boxes after it that ask for a person, a place or a date
    return /\b(name|e-?mail|phone|address|city|state|country|company|employer|organi[sz]ation|title|position|location|dates?|school|university|degree|major|discipline|relationship)\b/i.test(f.label)
      && !/\b(united states|authori[sz]ed|sponsor\w*|legally|eligible)\b/i.test(f.label);
  }
  // a box inside a row of a work or school history (Workday's "My Experience": workExperience-1, education-1): that
  // row is a past job or school, never her own name, town or employer; Workday fills it from the resume
  const HISTORY_ROW = '[data-automation-id^="workExperience-"], [data-automation-id^="education-"]';
  const inHistory = (f) => { const e = f && f.key ? el(f.key) : null; return !!e && !!e.closest(HISTORY_ROW); };
  // "Please write your response yourself, and don't rely on AI tools" under a written question (Akoya 2026-12-26): what
  // the helper drafted is not put there, the question is hers
  const AI_WORD = "\\b(ai|a\\.i\\.|chat ?gpt|gpt|llms?|artificial intelligence|language models?)\\b";
  const NO_AI = new RegExp(`\\b(don['’]?t|do not|not|without|avoid|refrain|no|never|rather than|instead of|prohibit\\w*)\\b[^.?!]{0,60}${AI_WORD}|${AI_WORD}[^.?!]{0,60}\\b(not (be )?(permitted|allowed|accepted|considered|used)|prohibited|forbidden|discouraged|disqualif\\w*|reject\\w*)\\b`, "i");
  function ownWords(f) {
    if (f.type !== "textarea" && !(f.type === "text" && draftable(f))) return false;
    if (NO_AI.test(f.label)) return true;
    const e = el(f.key);
    for (let a = e && e.parentElement, i = 0; a && i < 6 && a !== document.body && a.tagName !== "FORM"; i++, a = a.parentElement) {
      if (a.querySelectorAll('input:not([type=hidden]), select, textarea').length > 1) break;
      if (NO_AI.test((a.innerText || "").slice(0, 1500))) return true;
    }
    return false;
  }
  function answerFor(f) {
    if (inHistory(f)) return undefined;
    if (ownWords(f)) return undefined;
    const job = state.job;
    if (foreignSection(f)) return undefined;
    const unit = payUnit(f);
    if (unit) return unit;
    const login = (x) => { let a = el(x.key); for (let i = 0; a && i < 4; i++) { a = a.parentElement; if (!a || a === document.body) break; if (a.querySelector('input[type="password"]')) return a.querySelectorAll("[data-aa-key]").length <= 3; if (a.tagName === "FORM") break; } return false; };
    // her name, e-mail, phone and employer are asked once: a later box of the same kind ("Name" after "Full name",
    // "Email address" after "Email") is about somebody else, whatever its heading looks like
    {
      const kind = (l) => /confirm|verify|re-?enter|re-?type|repeat|again/i.test(l) ? "" : /e-?mail/i.test(l) ? "email" : /\b(phone|mobile|cell)\b/i.test(l) && !/type|country|code|extension/i.test(l) ? "phone" : /^(current |present |most recent )?(company|employer)( name)?\W*$/i.test(l.trim()) ? "company"
        : /\b(first|given) name\b/i.test(l) ? "first" : /\b(last|family) name|surname\b/i.test(l) ? "last" : /^(full |legal |your )?name\W*$/i.test(l.trim()) ? "name" : "";
      const k0 = kind(f.label);
      if (k0) {
        const clash = (a, b) => a === b || (a === "name" && (b === "first" || b === "last")) || (b === "name" && (a === "first" || a === "last"));
        // (a "Returning candidate? Log in" block above the form is not the application: its e-mail box does not count)
        if (login(f)) return undefined;
        for (const x of state.fields || []) {
          if (x.key === f.key) break;
          if (login(x)) continue;
          const kx = kind(x.label);
          if (kx && clash(k0, kx) && !(k0 !== kx && k0 !== "name" && kx !== "name")) return undefined;
        }
      }
    }
    // the n-th box with one question text gets the n-th prepared answer (two "If yes, please explain" boxes under
    // different questions both got the first one's text)
    // (the currency and per-year lists beside a pay box carry its words but are no twins of it: Breezy)
    const twins = (state.fields || []).filter((x) => key(x.label) === key(f.label) && !login(x) && (x === f || !unitList(x) || unitList(f)));
    const nth = Math.max(0, twins.findIndex((x) => x.key === f.key));
    // a second box with the same words as her address, phone, dates or pay belongs to something else (a former
    // employer's address, a job's start date and salary in an employment history): never hers
    // (nor an employment or school history's rows: every "Employer" / "Location" box got her current employer and town)
    if (nth > 0 && !besideHerStreet(f) && /name|e-?mail|address|street|city|county|state|province|zip|postal|country|phone|date|salary|pay\b|employer|company|organi[sz]ation|location|title|position|role|school|university|college|degree|major|field of study|supervisor|manager|description|responsibilit/i.test(f.label)) return undefined;
    // a question about automated or AI-written applications is never answered here, whatever was prepared for it
    // (a written box and a second box of one text skipped the rules below)
    if (rules(f) === LEAVE && (f.type === "textarea" || nth > 0)) return undefined;
    let item;
    if (job) {
      const its = job.items.filter((i) => key(i.label) === key(f.label));
      const it = its.length > 1 || nth > 0 ? its[nth] : its[0];
      if (it && it.answer != null && !/^tailored resume|^cover letter written/.test(it.answer)) item = it.answer;
    }
    // A prepared answer is a copy of what the rules said on the day it was prepared; the rules as they are now win
    // for everything but written text (a rule corrected later otherwise never reaches a waiting application)
    if (item != null && f.type !== "textarea" && nth === 0) {
      const now = rules(f);
      if (now === LEAVE) return undefined;
      if (now != null && now !== "") return now;
    }
    if (item != null) return item;
    // Workday's own lists first: the engine's phone rule would put her number into "Phone Device Type"
    const wd = isWorkday() && f.combobox ? WD_LISTS.find(([re]) => re.test(f.label)) : null;
    if (wd) return wd[1];
    const r = rules(f);
    if (r === LEAVE) return undefined;
    if (r != null) return r;
    if (NEVER.test(f.label)) return undefined;
    // a follow-up box means something else under every question: never from saved answers, nor a second twin
    if (nth > 0 || /^(if (yes|so|no|not|applicable)\b|please (explain|specify|describe|elaborate)|other\b|comments?\b|explain\b|details?\b)/i.test(f.label.trim())) return undefined;
    // a question about who or what filled in the application is never answered from what was saved, whatever its
    // wording (the rules know some wordings; this is the wide net behind them)
    if (/\b(ai|a\.i\.|chatgpt|gpt|claude|gemini|copilot|llm|assistant|chatbot|bot|agent|automat\w*|software|tool|tools|script|service|extension|plugin|yourself|by you|on your behalf|anyone help|someone else|third[- ]party|personally|manually|human)\b/i.test(f.label)
      && /\b(appl\w*|answers?|respon\w*|submi\w*|complet\w*|fill\w*|writ\w*|wrote|prepar\w*|generat\w*|this form|questions?)\b/i.test(f.label)) return undefined;
    const bank = state.data.bank || {};
    const k = key(f.label);
    if (bank[k] != null) return bank[k];
    const s = similar(k, Object.keys(bank));
    return s ? bank[s] : undefined;
  }

  // Workday's own lists that every company has, with her plain answers (she lives and works in the US, on her mobile)
  // and where she found the posting: on the company's own careers site (job-radar reads those)
  const WD_LISTS = [[/^phone device type$/i, "Mobile"], [/^country phone code$/i, "United States of America"], [/^country$/i, "United States of America"], [/^how did you hear about us\??$/i, "Company Website"]];

  // the engine's own answer rules (bundled into read.js): sponsorship, age, EEO, start date, salary, learned...
  const LEAVE = {}; // a rule says: leave this box alone
  function rules(f) {
    const ctx = state.data.ctx;
    if (typeof self.__dsAnswer !== "function" || !ctx) return undefined;
    try {
      const q = { key: f.key, label: f.label, type: f.type, required: f.required, options: f.options };
      const a = self.__dsAnswer(q, { profile: ctx.profile, answers: ctx.answers, job: { salary: (state.job && state.job.salary) || "", company: (state.job && state.job.company) || "", title: (state.job && state.job.title) || "" }, now: new Date() });
      if (!a) return undefined;
      if (a.kind === "manual" || (a.kind === "skip" && a.reason !== "optional, not in her answers")) return LEAVE;
      if (a.kind !== "value") return undefined;
      return Array.isArray(a.value) ? a.value.join(", ") : a.value;
    } catch { return undefined; }
  }

  function setNative(e, v) {
    const proto = e.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const d = Object.getOwnPropertyDescriptor(proto, "value");
    if (d && d.set) d.set.call(e, v); else e.value = v;
    e.dispatchEvent(new Event("input", { bubbles: true }));
    e.dispatchEvent(new Event("change", { bubbles: true }));
  }

  const STATES = { al: "alabama", ak: "alaska", az: "arizona", ar: "arkansas", ca: "california", co: "colorado", ct: "connecticut", de: "delaware", fl: "florida", ga: "georgia", hi: "hawaii", id: "idaho", il: "illinois", in: "indiana", ia: "iowa", ks: "kansas", ky: "kentucky", la: "louisiana", me: "maine", md: "maryland", ma: "massachusetts", mi: "michigan", mn: "minnesota", ms: "mississippi", mo: "missouri", mt: "montana", ne: "nebraska", nv: "nevada", nh: "new hampshire", nj: "new jersey", nm: "new mexico", ny: "new york", nc: "north carolina", nd: "north dakota", oh: "ohio", ok: "oklahoma", or: "oregon", pa: "pennsylvania", ri: "rhode island", sc: "south carolina", sd: "south dakota", tn: "tennessee", tx: "texas", ut: "utah", vt: "vermont", va: "virginia", wa: "washington", wv: "west virginia", wi: "wisconsin", wy: "wyoming", dc: "district of columbia" };
  // The option that IS the answer. A looser match counts only when exactly one option fits: the first of several
  // look-alikes was taken before ("United States" -> "United States Minor Outlying Islands", "Yes" -> "Yes, but I
  // will require sponsorship"; audit 2026-12-24). Several fits = nothing chosen, and the box is reported.
  function pick(options, want) {
    const w = norm(want);
    if (!w) return undefined;
    const one = (list) => (list.length === 1 ? list[0] : undefined);
    const exact = options.find((o) => norm(o.t) === w);
    if (exact) return exact;
    // a bare number against ranges ("5" with "3-5 years" and "5-7 years"): the one option that holds it, or none
    if (/^\d+$/.test(w)) {
      const n = Number(w);
      const holds = (t) => {
        const r = /(\d+)\s*(?:-|–|—|to)\s*(\d+)/.exec(t);
        if (r) return n >= Number(r[1]) && n <= Number(r[2]);
        const lo = /(?:less than|under|fewer than|below)\s*(\d+)/.exec(t);
        if (lo) return n < Number(lo[1]);
        const hi = /(?:more than|over|above)\s*(\d+)/.exec(t);
        if (hi) return n > Number(hi[1]);
        const up = /(\d+)\s*\+|(?:at least|minimum(?: of)?)\s*(\d+)|(\d+)\s*(?:or more|and above|and up)/.exec(t);
        if (up) return n >= Number(up[1] || up[2] || up[3]);
        const s = /^\D{0,3}(\d+)\b/.exec(t);
        return !!s && Number(s[1]) === n;
      };
      return one(options.filter((o) => holds(norm(o.t))));
    }
    const yn = /^(yes|no)\b/.exec(w);
    if (yn) return one(options.filter((o) => new RegExp("^" + yn[1] + "\\b").test(norm(o.t))));
    if (/^(united states( of america)?|u\.?s\.?a?\.?)$/.test(w)) {
      const us = options.filter((o) => /^(united states( of america)?|u\.?s\.?a?\.?)(\s*\(?\+?1\)?)?$/.test(norm(o.t)));
      if (us.length) return us[0];
    }
    if (STATES[w]) { const st = options.find((o) => norm(o.t) === STATES[w]); if (st) return st; }
    // only as whole words ("Male" is not in "Female", "US" not in "Australia"), and never behind a word that turns
    // the meaning ("2 weeks" is not "More than 2 weeks")
    const word = new RegExp("(^|[^a-z0-9])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^a-z0-9]|$)");
    const starts = options.filter((o) => norm(o.t).startsWith(w) && word.test(norm(o.t)));
    if (starts.length) return one(starts);
    const TURN = /(^|[^a-z])(more|less|fewer|greater|over|under|than|not|non|no|never|except|without|other|former|un)[^a-z]/;
    return one(options.filter((o) => { const t = norm(o.t); const m = word.exec(t); return !!m && !TURN.test(t.slice(0, m.index + 1)); }));
  }
  // "Raleigh, NC" in a city list that offers "Raleigh, North Carolina, United States": the city, in her state
  function pickPlace(options, want) {
    const [city, rest] = norm(want).split(/\s*,\s*/);
    if (!city || !rest) return undefined;
    const st = STATES[rest] || rest;
    return options.find((o) => { const t = norm(o.t); return t.startsWith(city) && (t.includes(st) || new RegExp("\\b" + rest.replace(/[^a-z0-9 ]/g, "") + "\\b").test(t)); });
  }

  // a list that is not a text box (react-widgets on Paylocity: <div role=combobox> showing "--"): what it shows is
  // its value, and it opens on a click
  const plainList = (e) => !/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName);
  const press = (x) => { for (const t of ["mousedown", "mouseup", "click"]) x.dispatchEvent(new MouseEvent(t, { bubbles: true })); };
  // what a list shows while nothing is chosen ("Select a state", "- Please Select -", "--", "-None-")
  const PLACEHOLDER = /^(not specified|make a selection|click to select|none selected|no selection|nothing selected|unspecified|select one|-- ?select ?--|--+)\s*$|^[\s\-–—(\[]*(select|choose|please|pick|search|start typing|type)\b|^[\W_]*$|^[\s\-–—(\[]+none[\s\-–—)\]]+$|^[\s\-–—(\[]*no answer[\s\-–—)\]]*$|^(nothing|none|not|no)\s+(selected|chosen|selection|option selected)\b|^(month|day|year|mm|dd|yyyy)$/i;
  function plainValue(e) {
    const t = (e.innerText || "").replace(/\s+/g, " ").trim();
    return PLACEHOLDER.test(t) || /^none$/i.test(t) ? "" : t;
  }
  const noChoice = (sel) => { const o = sel.options[sel.selectedIndex]; return !o || !sel.value || o.disabled || PLACEHOLDER.test(o.text.trim()); };

  // a whole click, the way a person's press arrives: pointer and mouse down/up, then click
  const tap = (x) => { for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) x.dispatchEvent(new (t.startsWith("pointer") && typeof PointerEvent === "function" ? PointerEvent : MouseEvent)(t, { bubbles: true, cancelable: true, button: 0, view: window })); };
  // the country code beside a phone box: +1 belongs to the US and to twenty other places ("+1 AG - Antigua" came first
  // on Rippling), and a flag may stand on another country (India on Recruitee). Only the United States is hers.
  const CALL_CODE = /^(phone|mobile)( number)? country( code)?$|^country (calling )?code$|^select country calling code\b/i;
  const usCode = (t) => /(^|[^a-z])united states(?! minor)|^\+?1\s+us\b|^us\s*\(?\+?1\)?$/i.test(norm(t)) || /^\+?1$/.test(norm(t));
  const pickUs = (opts) => opts.find((o) => /united states(?! minor)/i.test(o.t)) || opts.find((o) => usCode(o.t));
  const codeShown = (e) => norm(`${e.getAttribute("aria-label") || ""} ${e.innerText || e.value || ""}`.replace(/^select country calling code:?/i, ""));
  const openOptions = () => [...document.querySelectorAll(OPTION)].filter(visible);

  // SAP SuccessFactors picklists (careers capgemini 2026-12-27): <input class="rcmpaginatedselectinput" role=combobox>
  // with a button beside it and the answer in a hidden input. Typing does not open the list (only the button does),
  // so the search text found no options and was wiped again; and what the box shows ("No Selection", typed text) is
  // not the answer: only the hidden input says a choice was made.
  const sfPick = (e) => !!e && e.tagName === "INPUT" && /\brcmpaginatedselectinput\b/.test(String(e.className));
  // the hidden input stands beside the picklist's own wrapper, in the same table cell
  const sfHidden = (e) => { const box = e.closest("td") || e.closest('[id^="picklist_"]')?.parentElement || e.parentElement; return box ? box.querySelector('input[type="hidden"]') : null; };
  function sfValue(e) {
    const h = sfHidden(e);
    if (h && !(h.value || "").trim()) return "";
    const t = (e.value || "").trim();
    return PLACEHOLDER.test(t) ? "" : t;
  }
  async function sfFill(e, v, again, took, peek) {
    if (sfValue(e)) return true; // never overwrite what is already chosen
    const btn = e.parentElement && e.parentElement.querySelector("button");
    const listOf = () => {
      const ul = document.getElementById(e.getAttribute("aria-controls") || "");
      return (ul ? [...ul.querySelectorAll('[role="option"]')] : []).filter(visible).map((o) => ({ o, t: o.innerText.replace(/\s+/g, " ").trim() })).filter((o) => o.t && !PLACEHOLDER.test(o.t));
    };
    // aria-expanded stays "true" after a choice on this widget: whether options are still shown is what tells
    const shownAll = () => { const ul = document.getElementById(e.getAttribute("aria-controls") || ""); return !!ul && [...ul.querySelectorAll('[role="option"]')].some(visible); };
    const close = () => { if (shownAll()) { if (btn) btn.click(); else e.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); } };
    const choose = async (hit) => {
      hit.o.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      hit.o.click();
      await sleep(300);
      close();
      return sfValue(e) ? took(hit) : false;
    };
    if (btn) btn.click(); else press(e);
    let opts = [];
    for (let i = 0; i < 12 && !opts.length; i++) { await sleep(250); opts = listOf(); }
    let hit = opts.length ? (peek ? again(opts) : pick(opts, v) || again(opts)) : undefined;
    if (hit) return choose(hit);
    // a long list shows one page at a time (countries): her words filter it, the way a person types them
    if (!peek && v && opts.length) {
      const typed = /,/.test(v) ? v.split(",")[0].trim() : v;
      e.focus();
      setNative(e, typed);
      for (const k of ["keydown", "keyup"]) e.dispatchEvent(new KeyboardEvent(k, { key: typed.slice(-1), bubbles: true }));
      for (let i = 0; i < 8 && !hit; i++) { await sleep(250); hit = pick(listOf(), v); }
      if (hit) return choose(hit);
      setNative(e, "");
    }
    close();
    return false;
  }

  // f: the question, so that its rule can be asked again with the options the list really offers ("Company website"
  // is "Fanatics Career Site" there)
  // v null: no answer without seeing the choices ("which office is near your home"): open it once, ask the rule with them
  async function fillCombo(e, v, label = "", f = null) {
    const peek = v == null;
    if (peek) v = "";
    if (e.matches(WD_PROMPT)) return wdPrompt(e, v, label);
    const code = CALL_CODE.test(label.trim());
    const again = (opts) => {
      if (!f || !opts.length || opts.length > 60) return undefined;
      const a = rules({ ...f, options: opts.map((o) => o.t.replace(/\s+/g, " ").trim()) });
      return a == null || a === LEAVE || a === "" ? undefined : opts.find((o) => norm(o.t.replace(/\s+/g, " ")) === norm(a));
    };
    const took = (hit) => { if (f) (state.picked = state.picked || {})[f.key] = { opt: hit.t }; return true; };
    if (sfPick(e)) return sfFill(e, v, again, took, peek);
    if (plainList(e)) {
      if (code ? usCode(codeShown(e)) : plainValue(e)) return true; // never overwrite what is already there
      const before = new Set(openOptions()); // another list's options still on the page are not this list's
      e.focus();
      press(e);
      for (let i = 0; i < 10; i++) {
        await sleep(250);
        const opts = openOptions().filter((o) => !before.has(o)).map((o) => ({ o, t: o.innerText }));
        const hit = code ? pickUs(opts) : pick(opts, v) || again(opts);
        if (hit) { press(hit.o); return took(hit); }
        if (peek && opts.length && i >= 1) break;
        // BambooHR's lists open on the keyboard only
        if (i === 2 && !opts.length && e.getAttribute("aria-expanded") === "false") e.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", keyCode: 40, bubbles: true }));
      }
      press(e); // close it again
      return false;
    }
    const control = e.closest('[class*="control"]') || e.parentElement;
    // never overwrite what is already chosen or typed (this runs again on every refill)
    if (control && control.querySelector('[class*="singleValue"],[class*="single-value"],[class*="multiValue"],[class*="multi-value"]')) return true;
    const ownList = e.getAttribute("role") === "combobox"; // a list of its own; otherwise a text box with suggestions
    if (!ownList && (e.value || "").trim()) return true;
    if (code && usCode(e.value || "")) return true;
    // a street box that suggests addresses (Paylocity): her own line stays when none of the suggestions is hers
    const street = /^(street|home|mailing|residential|current)?\s*address( line)?\s*1?$|\bstreet\b/i.test(label.trim()) && e.getAttribute("aria-autocomplete") === "list" && !/select/i.test(String(e.className));
    if (street && (e.value || "").trim()) return true;
    let offered = false;
    // a list left open by an earlier box (greenhouse 2026-12-24: the country list stayed open and every later list
    // then looked at its 244 countries and found no match): close it, and never count options that were there before
    let stale = openOptions();
    if (stale.length) { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); await sleep(150); stale = openOptions(); }
    const old = new Set(stale);
    // a city list is searched by the city alone ("Raleigh, NC" finds nothing; "Raleigh" offers "Raleigh, North Carolina, United States")
    const typed = code ? "United States" : /,/.test(v) ? v.split(",")[0].trim() : v;
    e.focus();
    if (control) control.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    setNative(e, typed);
    for (let i = 0; i < 12; i++) {
      await sleep(250);
      const opts = openOptions().filter((o) => !old.has(o)).map((o) => ({ o, t: o.innerText }));
      if (opts.length) offered = true;
      const hit = code ? pickUs(opts) : pick(opts, v) || (typed !== v ? pickPlace(opts, v) : undefined) || again(opts);
      if (hit) {
        hit.o.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        hit.o.click();
        return took(hit);
      }
      if (peek && opts.length && i >= 1) break;
      // her words find nothing in this list: show it whole once, and ask the rule with what it offers
      if (i === 7 && f && !code && !street && typed === v) setNative(e, "");
      // job-boards.greenhouse.io (2026-12-24): its lists open only on a whole click that starts outside the box, not
      // on focus + mouse-down. Nothing opened after 0.75 s: leave the box, click it like a person, then type
      if (i === 2 && !opts.length && control) {
        setNative(e, "");
        e.blur();
        await sleep(150);
        tap(control);
        await sleep(300);
        if (!pick(openOptions().filter((o) => !old.has(o)).map((o) => ({ o, t: o.innerText })), v)) setNative(e, typed);
      }
    }
    e.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    // a text box that only suggests, and suggested nothing: her text is the answer
    if ((!ownList && !offered) || street) {
      setNative(e, v); e.blur();
      // a tag box cut her sentence at its commas (Paylocity "Skills"): a leftover piece is not her answer
      await sleep(100);
      if (!street && v && (e.value || "").trim() && norm(e.value) !== norm(v)) { setNative(e, ""); return false; }
      return true;
    }
    setNative(e, ""); // what was typed to search must not stay in the box
    e.blur();
    return false;
  }

  // Workday's "How did you hear about us?": a list of groups (Job Boards, Social Media...) whose entries open on a
  // click; typing does not search. The company's own site first (where job-radar finds postings), then near choices,
  // then the chosen group's first entry.
  const WD_SOURCE_Q = /how did you (hear|find|learn)|where did you (hear|find|learn|see)|^source\b|referral source|how were you referred/i;
  const WD_SOURCE = ["company website", "career site", "careers website", "careers page", "website", "job board", "internet", "online", "linkedin", "other"];
  const wdChosenText = (e) => { const c = e.closest(WD("multiSelectContainer")) || e.closest('[data-automation-id^="formField"]'); return c ? [...c.querySelectorAll(`${WD("selectedItemList")} li, ${WD("selectedItem")}`)].map((x) => x.innerText.replace(/\s+/g, " ").trim()).filter(Boolean).join(", ") : ""; };
  const wdChosen = (e) => { const c = e.closest(WD("multiSelectContainer")) || e.closest('[data-automation-id^="formField"]'); return !!c && c.querySelectorAll(`${WD("selectedItemList")} li, ${WD("selectedItem")}`).length > 0; };
  // Only the source question gets the near choices and a group's first entry; any other prompt ("Field of Study",
  // "School") takes her answer or nothing.
  async function wdPrompt(e, v, label = "") {
    if (wdChosen(e)) return true;
    const source = WD_SOURCE_Q.test(label);
    const opts = () => [...document.querySelectorAll(WD("promptOption"))].filter(visible).map((o) => ({ o, t: o.innerText }));
    const want = [String(v || ""), ...(source ? WD_SOURCE : [])].filter(Boolean);
    const choose = (list) => { for (const w of want) { const h = pick(list, w); if (h) return h; } return null; };
    tap(e);
    for (let level = 0; level < 3 && !wdChosen(e); level++) {
      let list = [];
      for (let i = 0; i < 12 && !list.length; i++) { await sleep(250); list = opts(); }
      if (!list.length) break;
      const h = choose(list) || (source && level > 0 ? list[0] : null);
      if (!h) break;
      tap(h.o.closest('[role="option"]') || h.o);
      await sleep(700);
    }
    e.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return wdChosen(e);
  }

  // ---- forms with several pages (Workday, Oracle and others): once a page is complete, go to the next one ----
  function stepButton() {
    const wd = document.querySelector(`${WD("bottom-navigation-next-button")}, ${WD("pageFooterNextButton")}`);
    if (wd && visible(wd)) return STEP_RE.test(wd.innerText || "") ? wd : null; // on Workday's last page it says Submit
    if (submitButton()) return null;
    const inBanner = (b) => !!b.closest('[id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [id*="onetrust" i], [id*="didomi" i], [class*="didomi" i], [class*="cky-" i], [id*="usercentrics" i], [class*="gdpr" i], [id*="gdpr" i]');
    return [...document.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"], a.btn, a.button')].filter(visible)
      .find((b) => STEP_RE.test(b.innerText || b.value || b.getAttribute("aria-label") || "") && !inBanner(b)) || null;
  }
  // which page of the form is showing: Workday's progress bar, else the address and the first box this code read
  const stepMark = () => (document.querySelector(WD("progressBarActiveStep"))?.innerText || "") + "|" + location.pathname;
  // her name was asked on an earlier page of this application (also before a page load: sign-in, next step)
  // pages that collect a profile but are no application for this posting
  const NOT_APP_RE = /talent (community|network|pool)|join our (talent|network)|job alerts?|newsletter|introduce yourself|general application|future (openings|opportunities|positions)|keep (your resume|you|me) on file|stay in touch|this (job|position|posting) (is|has been) (closed|filled|no longer)|(job|position|posting|role|opening)( you are looking for)? (has been|was|is) (closed|filled|removed)|no longer (accepting|available|open)/i;
  // only what the page says it is (title and headings): footers and side boxes ("Create a Job Alert") do not count
  // (and its notices: "Sorry, the position you are looking for has been filled" in an alert box above a general form)
  const pageSays = () => [document.title, ...[...document.querySelectorAll("h1, h2, [role=heading][aria-level='1'], [role=heading][aria-level='2'], [role=alert], [role=status], [class*='alert' i], [class*='notice' i], [class*='banner' i], [class*='message' i]")].filter((h) => visible(h) && !(state.panel && state.panel.host.contains(h)) && !h.querySelector("input, select, textarea") && (h.innerText || "").length < 300).map((h) => h.innerText)].join(" | ");
  // a posting that closed and now shows a general form at its own address says so in plain text near the form, not
  // always in a heading; and Workday's /introduceYourself is its talent-community form, whatever the page is called
  const CLOSED_RE = /\b(position|job|role|posting|vacancy|opening|requisition)\b[^.!?\n]{0,50}\b(has been filled|is filled|was filled|is no longer (available|open|active|accepting)|no longer accepting applications|has (been )?closed|is closed|has expired|is expired|has been removed)\b|no longer accepting applications|applications? (are|is) (now )?closed/i;
  const pageIs = () => pageSays() + (/\/introduceYourself\b/i.test(location.pathname) ? " | introduce yourself" : "") + (CLOSED_RE.test(String((document.body && document.body.innerText) || "").slice(0, 6000)) ? " | this posting is closed" : "");
  // the last page of a form with several pages: a button that says Submit (not any submit-type button), page settled
  const finalPage = () => { const b = submitButton(); return !!b && SUBMIT_RE.test((b.innerText || b.value || b.getAttribute("aria-label") || "").trim()); };
  // compared with the page this code filled last (stepAt is set after every fill), never with an older one
  function stepMoved() {
    const first = state.fields[0] && el(state.fields[0].key);
    return (state.stepAt != null && stepMark() !== state.stepAt) || (!!state.fields.length && (!first || !first.isConnected));
  }
  // she pressed Back: the page showing is one this code already went past
  const wentBack = () => !!state.passed && state.passed.has(stepMark());
  async function nextStep(btn) {
    state.steps = (state.steps || 0) + 1;
    if (state.steps > 15) return false;
    // Workday reads the resume after the upload: going on before that loses what it fills in on the next pages
    for (let i = 0; i < 40 && isWorkday() && document.querySelector(`${WD("file-upload-input-ref")}`) && !/successfully uploaded|upload successful/i.test(document.body.innerText || "") && document.querySelector('input[type="file"]')?.files?.length; i++) await sleep(500);
    state.stepAt = stepMark();
    state.stepPress = Date.now();
    // the steps passed forward: a page she goes back to is one of these, and is left as she has it
    (state.passed = state.passed || new Set()).add(state.stepAt);
    tap(btn);
    // (a page that asks for an emailed code over the same page is a new page too)
    for (let i = 0; i < 40; i++) { await sleep(500); if (stepMoved() || codeAsk()) break; }
    if (!stepMoved() && !codeAsk()) return false;
    await settle();
    state.settled = false;
    state.tried = {};
    return true;
  }
  const pageErrors = () => [...document.querySelectorAll(`${WD("errorMessage")}, [role="alert"], [class*="error" i]`)].filter(visible).map((x) => x.innerText.trim()).filter((t) => t && t.length < 200).slice(0, 3).join("; ");

  // ---- Workday: the posting page opens the application with Apply, then "Autofill with Resume" (Workday reads her
  // resume into the experience pages), and asks once per company for a sign-in
  // the posting's own Workday site: a tagged link that landed on another company's site opens nothing there
  // (the same company: on myworkdaysite.com every company shares the host, so the company in the path must match too)
  const jobHere = () => {
    try {
      if (!state.job || !onPosting()) return false;
      if (!WD_HOST.test(location.hostname)) return new URL(state.job.url).host === location.host; // a company's own domain
      const k = acctKey(state.job.url);
      return !!k && k === acctKey();
    } catch { return false; }
  };
  async function wdOpen() {
    if (state.wdOpened || window.top !== window || !jobHere()) return false;
    const apply = document.querySelector(WD("adventureButton"));
    if (!apply || !visible(apply)) return false;
    state.wdOpened = true;
    tap(apply);
    for (let i = 0; i < 20; i++) {
      await sleep(400);
      const b = [WD("autofillWithResume"), WD("applyManually")].map((x) => document.querySelector(x)).find((x) => x && visible(x));
      if (b) { tap(b); return true; }
    }
    return true;
  }
  const wdSignIn = () => isWorkday() && [WD("SignInWithEmailButton"), WD("signInContent"), WD("createAccountLink"), WD("signInSubmitButton"), WD("createAccountSubmitButton")].some((x) => { const b = document.querySelector(x); return b && visible(b); });
  // a password box, whatever its label says ("Passwort", "Kennwort"): never filled from answers, learned or recorded
  const isPw = (f) => { const e = f && f.key && el(f.key); return !!e && (e.type === "password" || /password|passwort|kennwort|mot de passe|contrase/i.test(e.getAttribute("autocomplete") + " " + e.name + " " + e.id + " " + (e.getAttribute("data-automation-id") || ""))); };
  // her decision (2026-12-25): the extension opens the account itself, with her application email and the one shared
  // password she typed once in the extension's settings (kept only in her Chrome). Never a Google/LinkedIn sign-in.
  const wdPress = (id) => {
    const b = [...document.querySelectorAll(WD(id))].find(visible);
    if (!b) return false;
    // Workday lays a transparent click catcher over some buttons: the press must land on it
    const r = b.getBoundingClientRect();
    const cover = b.parentElement && [...b.parentElement.children].find((x) => { if (x === b || !x.matches(WD("click_filter"))) return false; const c = x.getBoundingClientRect(); return c.left < r.right && c.right > r.left && c.top < r.bottom && c.bottom > r.top; });
    tap(cover && visible(cover) ? cover : b);
    return true;
  };
  // a password goes only into a real password box (type=password), never into a text box that shows it
  const wdBox = (id) => [...document.querySelectorAll(/password/i.test(id) ? `input[type=password]${WD(id)}` : `input${WD(id)}`)].find(visible);
  async function wdWait(test, ms = 10000) { for (let t = 0; t < ms; t += 400) { if (test()) return true; await sleep(400); } return test(); }
  // the company an account belongs to: on myworkdaysite.com every company shares one host and is named in the path
  // (/recruiting/<company>/...), on myworkdayjobs.com each company has its own host
  const WD_HOST = /(^|\.)(myworkdayjobs\.com|myworkdaysite\.com)$/;
  // (/<language>/recruiting/<company>/...), on myworkdayjobs.com each company has its own host. null: not known
  // On myworkdayjobs.com the company is the first part of the host (acme.wd5. and acme. are one company).
  const acctKey = (href = location.href) => {
    try {
      const u = new URL(href);
      const h = u.hostname.toLowerCase();
      if (/(^|\.)myworkdayjobs\.com$/.test(h)) return `${h.split(".")[0]}.myworkdayjobs.com`;
      if (!/(^|\.)myworkdaysite\.com$/.test(h)) return null;
      const parts = u.pathname.split("/").filter(Boolean);
      const i = parts.slice(0, 2).findIndex((x) => x.toLowerCase() === "recruiting");
      return i >= 0 && parts[i + 1] ? `${h}/${decodeURIComponent(parts[i + 1]).toLowerCase()}` : null;
    } catch { return null; }
  };
  // a mark of this company, or null; a failed read is "unknown" and stops the step (never "never tried")
  const acctMark = async (kind, key) => {
    const r = await send({ type: "store:get", key: `acct-${kind}:${key}` });
    if (!r || !r.ok) throw new Error("store");
    return r.data || null;
  };
  const acctSet = async (kind, key, value) => { const r = await send({ type: "store:set", key: `acct-${kind}:${key}`, value }); if (!r || !r.ok) throw new Error("store"); };
  // a mark written before she saved the password again no longer counts (she may have fixed it)
  const stale = (mark, savedAt) => !mark || (savedAt && Date.parse(mark) < savedAt);
  async function wdAccount() {
    // Workday's own top page over https only (the background checks the same before it gives the password)
    if (state.accountTried || window.top !== window) return { done: false };
    if (location.protocol !== "https:" || !WD_HOST.test(location.hostname)) return { done: false, why: "sign in once on this company's Workday site" };
    // a probe round only reads pages: it opens no account
    if (isProbe()) return { done: false, why: "a check round opens no accounts: sign in once on this company's Workday site" };
    // only on the posting's own company site (a tagged link may land on another company's Workday)
    if (!jobHere()) return { done: false, why: "this Workday page is not the posting's own site: sign in once yourself" };
    const key = acctKey();
    if (!key) return { done: false, why: "I could not tell the company from this Workday address: sign in once yourself" };
    state.accountTried = true;
    const email = state.data && state.data.ctx && state.data.ctx.profile && state.data.ctx.profile.person && state.data.ctx.profile.person.email;
    // when she saved the password (not the password itself): the marks are read before the password is asked for
    const saved = await send({ type: "account:creds", which: "saved" });
    if (!saved || !saved.ok || !saved.data || !email) return { done: false, why: "sign in once on this company's Workday site (or type the shared password in the extension's settings once and I open the accounts)" };
    const savedAt = saved.data.at || 0;
    // one account step per company at a time (automatic sending opens several tabs): the background tests and takes
    // the lock in one step, before any mark is read
    const lock = await send({ type: "account:lock", key });
    if (!lock || !lock.ok || !lock.data || !lock.data.granted) return { done: false, why: "another tab is opening this company's Workday account: try again in a few minutes" };
    try {
      if (!stale(await acctMark("fail", key), savedAt)) return { done: false, why: "the shared password did not work on this company's Workday site before: sign in once yourself (or save a new password in the extension's settings)" };
      // one pressed attempt per company until one succeeds: a press whose answer was never read (page reload, tab
      // closed, no visible answer) counts too, so a wrong password is never pressed again and again (her account could lock)
      if (!stale(await acctMark("try", key), savedAt)) return { done: false, why: "I tried the shared password on this company's Workday site once and saw no sign-in: sign in once yourself" };
      const had = await send({ type: "store:get", key: "acct:" + key });
      if (!had || !had.ok) throw new Error("store");
      const c = await send({ type: "account:creds" });
      const pw = c && c.ok && c.data && c.data.pw;
      if (!pw) return { done: false, why: "sign in once on this company's Workday site (or type the shared password in the extension's settings once and I open the accounts)" };
      return await wdAccountNow(pw, email, key, !!had.data);
    } catch {
      return { done: false, why: "I could not read or write the extension's own notes for this company: sign in once yourself" };
    } finally { await send({ type: "account:lock", key, release: true }); }
  }
  async function wdAccountNow(pw, email, key, had) {
    const fail = async (why) => { await acctSet("fail", key, new Date().toISOString()); return { done: false, why }; };
    const succeeded = async () => {
      await send({ type: "store:set", key: "acct:" + key, value: new Date().toISOString() });
      await send({ type: "store:set", key: "acct-try:" + key, value: "" });
      await send({ type: "store:set", key: "acct-fail:" + key, value: "" });
    };
    // the password never stays typed in a form that was not sent
    const wipe = () => document.querySelectorAll("input[type=password]").forEach((x) => { if (x.value === pw) setNative(x, ""); });
    if (wdPress("SignInWithEmailButton")) await wdWait(() => !!wdBox("password") || !!document.querySelector(WD("createAccountLink")));
    // what Workday answered: its error / alert boxes that are new or changed since the press, not what stood there before
    const ALERTS = `${WD("errorMessage")}, [role=alert], ${WD("errorBanner")}, ${WD("alertMessage")}`;
    let before = new Map();
    const text = () => [...document.querySelectorAll(ALERTS)].filter((x) => visible(x) && before.get(x) !== x.innerText).map((x) => x.innerText).join(" ").toLowerCase();
    const VERIFY_RE = /verify your (email|account)|verification (email|link)|not been verified|check your (email|inbox)/i;
    let verifyBefore = true; // set again right before each press, on the form that is pressed
    // a "check your mail" text that was already on the page before the press (a hint under the form) is no answer
    const verifyPage = () => !verifyBefore && VERIFY_RE.test(document.body.innerText || "");
    const ERR_RE = /already (exists|in use|registered)|invalid|incorrect|wrong|do not match|does not match|password (must|requirement)|must contain|locked|error/;
    // signed in = what a sign-in page never shows (wdProof), and no new error, still so three seconds later
    const inFlow = () => wdProof() && !ERR_RE.test(text());
    const signedIn = async (ms) => { if (!(await wdWait(inFlow, ms))) return false; await sleep(3000); return inFlow(); };
    const press = async (id) => {
      if (!document.querySelector(WD(id))) return false;
      await acctSet("try", key, new Date().toISOString()); // written before the press, or no press
      before = new Map([...document.querySelectorAll(ALERTS)].map((x) => [x, x.innerText]));
      verifyBefore = VERIFY_RE.test(document.body.innerText || "");
      return wdPress(id);
    };
    const toSignIn = async () => {
      // a page that opens on Create Account: go to its sign-in form first
      if (wdBox("verifyPassword")) { wdPress("signInLink"); await wdWait(() => !!wdBox("password") && !wdBox("verifyPassword")); }
      const e = wdBox("email"), p = wdBox("password");
      if (!e || !p || wdBox("verifyPassword")) return false;
      setNative(e, email); setNative(p, pw);
      await sleep(300);
      return press("signInSubmitButton");
    };
    const create = async () => {
      if (!wdBox("verifyPassword") && !wdPress("createAccountLink")) return false;
      await wdWait(() => !!wdBox("verifyPassword"));
      const e = wdBox("email"), p = wdBox("password"), v = wdBox("verifyPassword");
      if (!e || !p || !v) return false;
      setNative(e, email); setNative(p, pw); setNative(v, pw);
      const terms = [...document.querySelectorAll(`input[type=checkbox]${WD("createAccountCheckbox")}`)].find((x) => !x.checked);
      if (terms) tap(terms);
      await sleep(300);
      return press("createAccountSubmitButton");
    };
    let ok = false, created = false;
    try {
      let pressed = false;
      if (!had) { pressed = await create(); created = pressed; }
      if (!pressed) pressed = await toSignIn();
      if (!pressed) return { done: false, why: "this Workday sign-in page looked different: sign in once yourself" };
      await sleep(1500);
      await wdWait(() => inFlow() || verifyPage() || ERR_RE.test(text()), 15000);
      // Workday's own error boxes come first: a verification hint beside an error is no account
      const t = text();
      if (/already (exists|in use|registered)/.test(t)) {
        await send({ type: "store:set", key: "acct:" + key, value: new Date().toISOString() });
        // the one extra press of this attempt: sign in to the account that is there
        if (await toSignIn() && await signedIn(12000)) { ok = true; await succeeded(); return { done: true }; }
        return fail("an account with your email already exists on this company's Workday site with another password: sign in once yourself");
      }
      if (/password (must|requirement)|must contain/.test(t)) return fail("this company's Workday site does not accept the shared password (its password rules): sign in once yourself");
      if (ERR_RE.test(t)) return fail("Workday did not let me in with the shared password: sign in once yourself");
      if (verifyPage()) {
        // an error may come a little later than the text: wait for it before taking the account as open
        await wdWait(() => ERR_RE.test(text()), 5000);
        const late = text();
        if (/password (must|requirement)|must contain/.test(late)) return fail("this company's Workday site does not accept the shared password (its password rules): sign in once yourself");
        if (ERR_RE.test(late)) return fail("Workday did not let me in with the shared password: sign in once yourself");
        await send({ type: "store:set", key: "acct:" + key, value: new Date().toISOString() });
        // after Create Account: one sign-in is allowed on a later load (once she clicked the link). After a sign-in
        // press ("not been verified"), the try mark stays, so Sign In is not pressed again on every load
        if (created) await send({ type: "store:set", key: "acct-try:" + key, value: "" });
        return { done: false, why: created ? "account opened: Workday sent a verification email; click its link, then open this application again"
          : "this company's Workday account is not verified yet: click the link in Workday's email, then sign in once yourself" };
      }
      if (await signedIn(1000)) { ok = true; await succeeded(); return { done: true }; }
      return { done: false, why: "Workday did not answer the sign-in in time: open this application again or sign in once yourself" };
    } finally { if (!ok) wipe(); }
  }
  // what a Workday sign-in page never shows: the resume drop zone, or a step past the first, and no sign-in box
  function wdProof() {
    if (wdSignIn()) return false;
    const drop = document.querySelector(WD("file-upload-drop-zone"));
    if (drop && visible(drop)) return true;
    if ([...document.querySelectorAll("input[type=password]")].some(visible)) return false;
    // Workday's own Next button, by either of its names
    const next = [...document.querySelectorAll(`${WD("bottom-navigation-next-button")}, ${WD("pageFooterNextButton")}`)].find(visible);
    if (next) return true;
    const cur = document.querySelector(WD("progressBarActiveStep"));
    return !!cur && !!cur.previousElementSibling;
  }
  // a page of the application with no sign-in on it: she is signed in, so earlier marks of this company are lifted
  async function wdSignedInSeen() {
    if (state.acctCleared || state.acctChecking || window.top !== window || !WD_HOST.test(location.hostname) || !jobHere() || !wdProof()) return;
    const key = acctKey();
    if (!key) return;
    // still so three seconds later (a loading screen is no sign-in)
    state.acctChecking = true;
    await sleep(3000);
    state.acctChecking = false;
    if (!wdProof()) return;
    state.acctCleared = true;
    // she is in (maybe with her own password): another try may happen; a failed shared password stays failed
    // until she saves a password again or a sign-in with it succeeds
    await send({ type: "store:set", key: "acct-try:" + key, value: "" });
  }
  function waitSignIn() {
    if (state.waitingSignIn) return;
    state.waitingSignIn = true;
    const t = setInterval(() => {
      if (wdSignIn()) return;
      clearInterval(t);
      state.waitingSignIn = false;
      state.settled = false;
      setTimeout(() => fill(), 2000);
    }, 2000);
  }

  // ---- a code the site mails to her ("confirm your identity using the one-time pass code"): read from her own
  // application Gmail, which is signed in in this Chrome, and typed on this page. The background does the reading and
  // gives a code only to this posting's own site and only from a mail of that site or company ("mail:code").
  // Two kinds stay with her: a code sent by text message, and a code that a site mails to check that she is a person
  // (Greenhouse: "enter the 8-character code to confirm you're a human"): that is a robot check, never solved here.
  const CODE_BOX = /one[-_ ]?time|\botp\b|pass[-_ ]?code|(verif\w*|confirm\w*|security|identity|access|auth\w*)[-_ ]*(pin|code|number|input)|\bpin[-_ ]?code|\d[- ]?digit (pin|code)/i;
  const CODE_MAILED = /\b(sent|send|e-?mailed|mailed)\b[^]{0,160}(\be-?mail\b|\binbox\b|\S@\S)|\be-?mail\b[^]{0,120}\b(pass ?)?code\b|\bcode\b[^]{0,120}\be-?mail\b|check your (e-?mail|inbox)/i;
  const CODE_HUMAN = /\b(human|robot|bots?|real person)\b/i;
  const CODE_VERIFY = /^\s*((verify|confirm)( (my )?(code|e-?mail|identity|account|and continue))?|continue|next|submit (the )?code)\s*$/i;
  const describe = (x) => [x.name, x.id, x.placeholder, x.getAttribute("aria-label"), x.getAttribute("autocomplete"), ...[...(x.labels || [])].map((l) => l.innerText)].join(" ");
  // the page's code boxes (one box, or one box per character), or null
  function codeAsk() {
    const free = [...document.querySelectorAll("input")].filter((x) => /^(text|tel|number|password|)$/.test(x.getAttribute("type") || "") && !x.disabled && !x.readOnly && visible(x) && !(state.panel && state.panel.host.contains(x)));
    let boxes = null, scope = null;
    const ones = free.filter((x) => x.maxLength === 1);
    if (ones.length >= 4) {
      scope = ones[0].parentElement;
      while (scope && scope !== document.body && ones.filter((x) => scope.contains(x)).length < 4) scope = scope.parentElement;
      boxes = scope ? ones.filter((x) => scope.contains(x)) : [];
      if (boxes.length < 4 || boxes.length > 8) return null;
    } else {
      const one = free.filter((x) => CODE_BOX.test(describe(x)) && !/picture|image|captcha|postal|\bzip\b|promo|referral|country/i.test(describe(x)));
      if (one.length !== 1) return null;
      boxes = one;
      scope = one[0].parentElement;
    }
    // what the page says about it: the nearest part that holds more than the boxes' own labels
    let text = "";
    for (let p = scope; p; p = p.parentElement) { text = (p.innerText || "").trim(); scope = p; if (text.length > 1500 || p === document.body || CODE_MAILED.test(text)) break; }
    text = text.slice(0, 3000);
    const human = CODE_HUMAN.test(text) || /(^|\.)greenhouse\.io$/i.test(location.hostname) || /^security-input/i.test(boxes[0].id);
    if (!human && !CODE_MAILED.test(text)) return null; // by text message, from an app, or no emailed code at all
    // kept out of what is read, learned and recorded
    for (const x of boxes) x.setAttribute("data-ds-code", "1");
    return { boxes, scope, human };
  }
  const mailLink = (q) => {
    const email = String((((state.data || {}).ctx || {}).profile || {}).person?.email || "");
    return `https://mail.google.com/mail/?authuser=${encodeURIComponent(email)}#search/${encodeURIComponent(q)}`;
  };
  const CODE_LINK = (q) => ` <a href="${esc(mailLink(q))}" target="_blank" rel="noopener">Open the mail</a>`;
  // one at a time; true once the page took the code
  function codeStep() {
    if (!state.codeRun) state.codeRun = codeNow().catch(() => false).finally(() => { state.codeRun = null; });
    return state.codeRun;
  }
  async function codeNow() {
    let ask = codeAsk();
    if (!ask || state.codeLeft) return false;
    const left = (html) => { state.codeLeft = true; panel(html); return false; }; // hers from here on: not tried again on this page
    if (ask.human) return left("This site mailed you a code to check that you are a person. That check is yours: type the code from the mail, then press Submit." + CODE_LINK("security code newer_than:1h"));
    if (ask.boxes.some((x) => x.value)) return left("Type the code from your mail; I go on after that." + CODE_LINK("code newer_than:1h"));
    // not older than the press that asked for it (or a little before this page was first seen)
    const since = state.stepPress && Date.now() - state.stepPress < 120000 ? state.stepPress : Date.now() - 90000;
    panel("The site mailed a code. Waiting for it in your application Gmail...");
    let got = null;
    for (let i = 0; i < 45 && !got; i++) { // about 3 minutes
      const r = await send({ type: "mail:code", length: ask.boxes.length > 1 ? ask.boxes.length : 0, since });
      const d = r.ok && r.data;
      if (!r.ok || !d) return left("I could not read your mail from here: type the code yourself; I go on after that." + CODE_LINK("code newer_than:1h"));
      if (d.why) return left(`${esc(d.why)} Type the code yourself; I go on after that.` + CODE_LINK("code newer_than:1h"));
      if (d.code) { got = d.code; break; }
      await sleep(4000);
      ask = codeAsk();
      if (!ask) return true; // she did it herself meanwhile, or the page went on
      if (ask.boxes.some((x) => x.value)) return left("Go on with the code you are typing; I continue after that.");
    }
    if (!got) return left("The code did not arrive in 3 minutes. Look in your mail (Spam too), or ask the site for a new one." + CODE_LINK("code newer_than:1h in:anywhere"));
    if (!onPosting()) return false;
    ask = codeAsk();
    if (!ask || ask.human || ask.boxes.some((x) => x.value)) return !ask;
    if (ask.boxes.length > 1) for (let i = 0; i < ask.boxes.length; i++) { ask.boxes[i].focus(); setNative(ask.boxes[i], got[i] || ""); await sleep(60); }
    else { ask.boxes[0].focus(); setNative(ask.boxes[0], got); }
    await sleep(1500); // many pages go on by themselves after the last character
    ask = codeAsk();
    if (ask) {
      // the page's own Verify / Next, never its Submit: that one is pressed only where every other check was made
      let b = null;
      for (let p = ask.boxes[0].parentElement; p && !b; p = p.parentElement) b = [...p.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"]')].filter(visible).find((x) => CODE_VERIFY.test(x.innerText || x.value || x.getAttribute("aria-label") || ""));
      if (!b) return left("I typed the code from your mail. Press the page's button to go on.");
      for (let i = 0; i < 10 && (b.disabled || b.getAttribute("aria-disabled") === "true"); i++) await sleep(300);
      tap(b);
      for (let i = 0; i < 40 && codeAsk(); i++) await sleep(500);
    }
    if (codeAsk()) return left("The page did not take the code from your mail. Ask it for a new one and type it yourself; I go on after that." + CODE_LINK("code newer_than:1h"));
    panel("Typed the code from your mail.");
    return true;
  }
  // a code page can come at any moment (after her own Next, a sign-in, or Submit): looked for while the page is open
  function watchCode() {
    if (state.codeWatch) return;
    state.codeWatch = true;
    let was = false;
    setInterval(async () => {
      if (!state.job || !onPosting()) return;
      const ask = codeAsk();
      if (!ask) {
        // the code page is gone: whatever comes after it is filled (not after Submit: that page is the answer to it)
        if (was && !state.codeRun) { was = false; state.codeLeft = false; if (!state.beforeText && !state.confirmed && !state.filling) { state.settled = false; state.tried = {}; setTimeout(() => fill(true), 1000); } }
        return;
      }
      was = true;
      if (!state.codeRun && !state.codeLeft && !state.filling) codeStep();
    }, 2000);
  }

  // Is this file really her resume, with words on its page? (her ask, 2026-12-26: never an empty or broken resume.)
  // Whole PDF, enough text drawn on it, and her name in that text. Returns "" when good, else what is wrong with it.
  async function pdfFault(bytes) {
    const td = new TextDecoder("latin1");
    const raw = td.decode(bytes);
    if (!raw.startsWith("%PDF-")) return "it is not a PDF";
    if (!/%%EOF\s*$/.test(raw)) return "it is cut off";
    let text = "";
    for (let at = 0; (at = raw.indexOf("stream", at)) >= 0;) {
      const from = at + 6 + (raw[at + 6] === "\r" ? 2 : 1);
      const end = raw.indexOf("endstream", from);
      if (end < 0) break;
      let body = raw.slice(from, end);
      if (/FlateDecode/.test(raw.slice(Math.max(0, at - 300), at))) {
        try { body = td.decode(await new Response(new Blob([bytes.slice(from, end)]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer()); } catch { body = ""; }
      }
      for (const m of body.matchAll(/\(((?:\\.|[^\\()])*)\)\s*Tj/g)) text += m[1] + " ";
      at = end + 9;
    }
    if (text.replace(/\s/g, "").length < 800) return "it has no text on its page";
    const names = String((state.data && state.data.resumeStem) || "").split(/[_\s]+/).filter((w) => w.length > 1 && !/^(resume|cv)$/i.test(w));
    if (names.some((w) => !text.toLowerCase().includes(w.toLowerCase()))) return "her name is not in it";
    return "";
  }

  async function attach(input, path, name) {
    const cv = !!state.job && path === state.job.resume;
    let r = await send({ type: "file", path });
    if (!r.ok) { await sleep(1500); r = await send({ type: "file", path }); }
    if (!r.ok) return false;
    if (!input.isConnected) return false; // the page drew itself again meanwhile: its new box is another one
    const bin = atob(r.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (cv) {
      state.resumeBad = await pdfFault(bytes);
      if (state.resumeBad) return false;
      if (!input.isConnected) return false;
    }
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], name, { type: "application/pdf" }));
    input.files = dt.files;
    if (!input.files.length || input.files[0].size !== bytes.length) return false;
    if (cv) { state.resumeGood = `${Math.max(1, Math.round(bytes.length / 1024))} KB`; try { sessionStorage.setItem("ds-cv", state.job.id); } catch { /* private mode */ } }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    // a site that reads the resume writes its own findings into the boxes when it is done (Rippling): wait for that,
    // so that what is filled next stays
    const parsing = () => /\b(parsing|reading|processing|analy[sz]ing) (the |your )?r[eé]sum[eé]/i.test(document.body.innerText || "");
    for (let i = 0; i < 5 && !parsing(); i++) await sleep(200);
    for (let i = 0; i < 40 && parsing(); i++) await sleep(500);
    return true;
  }
  // her resume's name stands on the page: a site that takes the file away from its box (and draws an empty one) has it.
  // Without this the new empty box got the file again and again, and each reading wiped the lists (Rippling 2026-12-26)
  function resumeShown() { return !!state.resumeIn && resumeNamed(); }
  function resumeNamed() {
    const stem = String((state.data && state.data.resumeStem) || "Resume").slice(0, 10).toLowerCase();
    const t = (document.body.innerText || "").toLowerCase();
    return t.includes(stem) && /\.(pdf|docx?)\b/.test(t);
  }

  // a date in any of the ways it is kept or shown, and "Within 2 weeks" in a start-date box: the day two weeks from now;
  // other words are no date
  function dateOf(text, label) {
    const t = String(text).trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
    if (iso) return [iso[1], iso[2], iso[3]];
    const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
    if (us) return [us[3], us[1].padStart(2, "0"), us[2].padStart(2, "0")];
    const wk = /^(?:within |in )?(\d{1,2}) weeks?( notice)?$/i.exec(t);
    if (!wk || !/start|availab/i.test(label)) return null;
    const d = new Date(Date.now() + Number(wk[1]) * 7 * 864e5);
    return [String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")];
  }

  async function fillOne(f) {
    const e = el(f.key);
    // a choice she made herself (a click on an option, a list she changed) is never put back
    // (nor a box she emptied or retyped by hand)
    if (f.type !== "file" && touched(f)) return true;
    if (f.type === "file") {
      if (!e || !state.job || (e.files && e.files.length)) return false;
      if (/cover/i.test(f.label)) return state.job.cover ? attach(e, state.job.cover, state.job.cover.split("/").pop()) : false;
      const files = state.fields.filter((x) => x.type === "file");
      // Ashby's optional "Autofill from resume" box: a file there re-reads the form and the required Resume box stays
      // empty (automatic send 2026-12-13), so only the required box gets it
      if (!f.required && files.some((x) => x !== f && x.required && /resume|cv/i.test(noAcc(x.label)))) return false;
      // "Upload", "Attachment", no words at all: the one file box of a form is the resume's. A box that names another
      // paper ("Unofficial transcript", "Portfolio", "Certification") is not.
      const unlabeled = files.length === 1 && /^[\s*:]*((upload|attach|attachment|choose|select|browse|add|drop|file|files|document|documents|a|your|here|or|to|drag|and)[\s*:.,()/-]*)*$/i.test(f.label);
      if ((/resume|cv/i.test(noAcc(f.label)) || unlabeled) && state.job.resume) {
        // a draft the site kept (ClearCompany) already lists a resume: a second one is not put beside it. One this tab
        // attached and checked counts; an older one may be out of date, so she is told to take it off first
        if (!state.resumeIn && resumeNamed()) {
          let mine = ""; try { mine = sessionStorage.getItem("ds-cv") || ""; } catch { /* private mode */ }
          if (mine === state.job.id) { state.resumeIn = true; state.resumeGood = state.resumeGood || "attached earlier"; state.oldCv = false; } else state.oldCv = true;
          return false;
        }
        state.oldCv = false;
        if (resumeShown() || (state.attached || 0) >= 3) return false; state.attached = (state.attached || 0) + 1; const ok = await attach(e, state.job.resume, `${state.data.resumeStem || "Resume"}_Resume.pdf`); if (ok) state.resumeIn = true; return ok;
      }
      return false;
    }
    if (SECRET.test(f.label) || pwBox(f) || isPw(f)) return false;
    const v = answerFor(f);
    if (v == null || v === "") {
      const lone = (state.fields || []).filter((x) => key(x.label) === key(f.label)).length === 1;
      if (e && f.combobox && f.required && !f.options && lone && !isWorkday() && !lyte(e) && !foreignSection(f) && !inHistory(f) && isEmpty(f) && rules(f) !== LEAVE) return (await fillCombo(e, null, f.label, f)) === true && !isEmpty(f);
      return false;
    }
    if (f.optionKeys) {
      const opts = Object.entries(f.optionKeys).map(([t, k]) => ({ t, k }));
      // the whole answer first: an option text may itself hold commas ("Yes, I am authorized, no sponsorship needed"
      // was cut up and its last piece ticked "No"). Several choices only for a tick list, never for a radio.
      const whole = pick(opts, String(v));
      const want = whole ? [String(v)] : f.type === "radio" ? [] : String(v).split(/,\s*/);
      let any = false;
      for (const w of want) {
        const o = pick(opts, w);
        const x = o && el(o.k);
        if (x && !on(x)) { x.click(); any = true; } else if (x) any = true;
      }
      return any;
    }
    if (!e) return false;
    if (f.combobox) {
      if (!e.matches(WD_PROMPT) && plainList(e) && plainValue(e) && !(state.put && state.put[f.key])) (state.kept = state.kept || {})[f.key] = 1;
      return fillCombo(e, String(v), f.label, f);
    }
    if (e.tagName === "SELECT") {
      const o = pick([...e.options].map((o) => ({ o, t: o.text })), String(v));
      // no option fits her answer: whatever the list shows by itself is not her answer (a list without an empty
      // first line shows its first option)
      if (!o) { (state.unfit = state.unfit || {})[f.key] = e.value; return false; }
      e.value = o.o.value;
      e.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }
    if (f.type === "checkbox") { if (/^(true|yes)$/i.test(String(v)) && !e.checked) e.click(); return true; }
    // what is already there stays, unless it is only a piece the page put in by itself ("+1" in the phone box, the
    // first name in "Full name"): a box she changed or this code filled is never overwritten
    if ((e.value || "").trim()) {
      const flat = (t) => norm(String(t)).replace(/[^a-z0-9]+/g, "");
      const h = flat(e.value), w = flat(v);
      if (foreignPhone(f, e, v) && !touched(f)) { setNative(e, "+1" + String(v).replace(/\D/g, "").slice(-10)); await sleep(150); return !foreignPhone(f, e, v); }
      // a site that read her resume writes the name she goes by into the box for the legal name: that is not her legal name
      if (nickname(f, e, v)) { setNative(e, String(v)); return true; }
      const piece = !!w && h !== w && h.length < w.length && w.includes(h) && !(h.length >= 20 && w.startsWith(h));
      if (!piece || touched(f) || key(f.label) in state.filled) {
        if (h !== w && !(state.put && state.put[f.key])) (state.kept = state.kept || {})[f.key] = 1;
        return true;
      }
    }
    let text = String(v);
    // a box that wants a date ("MM/DD/YYYY") gets a date in that shape or nothing; a number box gets the number
    const ph = (e.getAttribute("placeholder") || "").trim();
    if (/^(mm|dd|yyyy)[\/\-. ]/i.test(ph)) {
      const d = dateOf(text, f.label);
      if (!d) return false;
      text = ph.toLowerCase().replace("yyyy", d[0]).replace("mm", d[1]).replace("dd", d[2]);
    }
    if (e.type === "number") {
      const bare = /phone|mobile|\btel/i.test(f.label) ? text.replace(/\D/g, "") : text.replace(/[$,\s]/g, "");
      if (!/^-?\d+(\.\d+)?$/.test(bare)) return false; // only a plain number, never a piece of a longer answer
      text = bare;
    }
    setNative(e, text);
    // a phone box that reads the first digits as a country ("9195550123" became "+91 95550 123", an Indian number, on
    // Recruitee): written again with the US code in front
    if (foreignPhone(f, e, text)) { await sleep(150); setNative(e, "+1" + text.replace(/\D/g, "").slice(-10)); await sleep(150); if (foreignPhone(f, e, text)) { setNative(e, ""); return false; } }
    return (e.value || "").trim() !== "";
  }
  // a US number that now stands there under another country's code
  function foreignPhone(f, e, want) {
    if (!/phone|mobile|\bcell\b|\btel/i.test(f.label) || !e || e.tagName !== "INPUT") return false;
    const w = String(want).replace(/\D/g, "").slice(-10), h = (e.value || "").trim();
    return w.length === 10 && /^(\+|00)/.test(h) && !(/^\+\s*1/.test(h) && h.replace(/\D/g, "") === "1" + w);
  }

  // a radio/checkbox, or a Yes/No button (Ashby) that is pressed
  function on(x) { return !!x && (x.checked || x.getAttribute("aria-pressed") === "true" || x.getAttribute("aria-checked") === "true"); }

  // Zoho's own dropdown (lyte-dropdown): what it shows on its button is the chosen value, "-None-" means nothing
  function lyte(e) { return e.closest("lyte-dropdown") || (e.querySelector && e.querySelector("lyte-dropdown")); }
  function lyteValue(e) {
    const b = lyte(e).querySelector("lyte-drop-button");
    const t = ((b && b.innerText) || "").trim();
    return /^-?\s*(none|select)?\s*-?$/i.test(t) ? "" : t;
  }

  // the page takes files and her resume is in none of them: never called complete (CareerPlug, Rippling 2026-12-26)
  // SAP SuccessFactors resume box (careers capgemini 2026-12-27): no file input on the page; the "+" beside "Upload a
  // Resume" opens a dialog (Device / Dropbox / Google) and only that dialog holds the file input. The box shows a tick
  // (":_attachSuccess") once the site took the file.
  function sfResumeBox() {
    return [...document.querySelectorAll('[id$=":_attachWrapper"]')].find((w) => {
      const said = (w.querySelector('[id$=":_ariaAttachLabel"]') || w).textContent || "";
      return /r[eé]sum[eé]|\bcv\b/i.test(said) && !/cover/i.test(said);
    }) || null;
  }
  const sfResumeUp = (w) => { const ok = w.querySelector('[id$=":_attachSuccess"]'); return !!ok && visible(ok) && !/displayNone/.test(ok.className); };
  async function sfResume() {
    const w = sfResumeBox();
    if (!w || !state.job || !state.job.resume || state.resumeIn || sfResumeUp(w) || (state.attached || 0) >= 3) return false;
    const plus = w.querySelector('[id$=":_attachIcon"]') || w.querySelector('[role="button"]');
    if (!plus) return false;
    state.attached = (state.attached || 0) + 1;
    const old = new Set(document.querySelectorAll('input[type="file"]'));
    plus.click();
    let input = null;
    for (let i = 0; i < 20 && !input; i++) { await sleep(250); input = [...document.querySelectorAll('[role="dialog"] input[type="file"]')].find((x) => !old.has(x)) || null; }
    if (!input) return false;
    const ok = await attach(input, state.job.resume, `${state.data.resumeStem || "Resume"}_Resume.pdf`);
    if (!ok) { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return false; }
    // the site uploads it and closes its dialog: done only when the box shows its tick
    for (let i = 0; i < 60 && !sfResumeUp(w); i++) await sleep(500);
    if (!sfResumeUp(w)) return false;
    state.resumeIn = true;
    return true;
  }

  function resumeMissing() {
    if (!state.job || !state.job.resume || state.resumeIn) return false;
    { const w = sfResumeBox(); if (w) return !sfResumeUp(w); }
    const boxes = self.__dsRead().filter((f) => f.type === "file" && !/cover|transcript|portfolio|certificat|photo|other|additional|supporting/i.test(f.label));
    return boxes.length > 0 && !boxes.some((f) => { const e = el(f.key); return !!(e && e.files && e.files.length); });
  }

  // the two small lists beside a pay box (currency, per hour / year) carry the pay box's own label
  const CURRENCY = /\b(dollars?|euros?|pounds?|rupees?|pesos?|francs?|usd|eur|gbp|cad|inr)\b/i;
  const PERIOD = /^(per )?(hour(ly)?|da(y|ily)|week(ly)?|bi-?weekly|month(ly)?|year(ly)?|annual(ly)?|annum)$/i;
  const unitList = (f) => f.type === "select" && (f.options || []).length >= 2 && (f.options.filter((o) => CURRENCY.test(o)).length >= 3 || f.options.every((o) => PERIOD.test(o.trim())));
  // a form that asks her address twice (Akoya: once at the top, once among its questions): the town, state and ZIP
  // right after a street box that got her street are hers too
  function besideHerStreet(f) {
    if (!/^(city|town|state|province|zip( ?code)?|postal code|county)$/i.test(f.label.trim())) return false;
    const fs = state.fields || [];
    const i = fs.findIndex((x) => x.key === f.key);
    for (let j = i - 1; j >= 0 && j >= i - 5; j--) {
      if (/\b(street|address)\b/i.test(fs[j].label) && !/\b2\b|line 2/i.test(fs[j].label)) return !!(state.put && state.put[fs[j].key]) && !foreignSection(fs[j]) && !inHistory(fs[j]);
      if (!/^(street address|address)\b.*2|^(apt|apartment|suite|unit)\b|^(city|town|state|province|zip( ?code)?|postal code|county|country)$/i.test(fs[j].label.trim())) return false;
    }
    return false;
  }
  function payUnit(f) {
    if (f.type === "select" && !f.label.trim() && (f.options || []).filter((o) => CURRENCY.test(o)).length >= 3 && (state.fields || []).some((x) => /salary|compensation/i.test(x.label))) return f.options.find((o) => /^(us|u\.s\.|united states|american) dollars?\b|^usd\b|^us\s*\$/i.test(o.trim()));
    if (f.type !== "select" || !f.options || f.options.length < 2 || !/salary|pay\b|compensation|\brate\b|wage/i.test(f.label)) return undefined;
    if (f.options.filter((o) => CURRENCY.test(o)).length >= 3) return f.options.find((o) => /^(us|u\.s\.|united states|american) dollars?\b|^usd\b|^us\s*\$/i.test(o.trim()));
    if (f.options.every((o) => PERIOD.test(o.trim()))) {
      // her figure in the box of the same label says which unit it is in
      const box = (state.fields || []).find((x) => x !== f && x.type !== "select" && key(x.label) === key(f.label));
      const n = Number(String((box && ((el(box.key) || {}).value || answerFor(box))) || "").replace(/[^\d.]/g, ""));
      if (!n) return undefined;
      return f.options.find((o) => (n < 1000 ? /^(per )?hour/i : /^(per )?(year|annu)/i).test(o.trim()));
    }
    return undefined;
  }

  const unfit = (f, e) => !!state.unfit && state.unfit[f.key] === e.value;
  function isEmpty(f) {
    const e = el(f.key);
    if (f.optionKeys) return !Object.values(f.optionKeys).some((k) => on(el(k)));
    if (!e) return false;
    if (f.type === "file") return !(e.files && e.files.length) && !(/resume|cv/i.test(noAcc(f.label)) && resumeShown());
    // a country code the page preset to another country (India on Recruitee) is not an answer: chosen again
    if (CALL_CODE.test(f.label.trim()) && !touched(f)) {
      const shown = plainList(e) ? codeShown(e) : e.tagName === "SELECT" ? ((e.selectedOptions[0] || {}).text || "") : (e.value || "");
      if (/\d|[a-z]{4}/i.test(shown) && !PLACEHOLDER.test(shown.trim()) && !usCode(shown)) return true;
    }
    // Zoho puts a title list (Mr./Ms., "-None-") or a country code beside a box and gives it the box's own label:
    // that list is not a question of its own
    if (f.combobox && (state.fields || []).some((x) => x !== f && !x.combobox && !x.optionKeys && x.type !== "file" && key(x.label) === key(f.label))) return false;
    if (f.combobox && lyte(e)) return !lyteValue(e);
    if (f.combobox && e.matches(WD_PROMPT)) return !wdChosen(e);
    if (f.combobox && plainList(e)) return !plainValue(e);
    if (f.combobox && sfPick(e)) return !sfValue(e);
    if (f.combobox) {
      const box = e.closest('[class*="control"]') || e.parentElement;
      const v = box && box.querySelector('[class*="singleValue"],[class*="single-value"],[class*="multiValue"],[class*="multi-value"]');
      return !v && !(e.value || "").trim();
    }
    if (e.tagName === "SELECT") return noChoice(e) || unfit(f, e);
    if (f.type === "checkbox") return !e.checked;
    return !(e.value || "").trim();
  }

  function valueOf(f) {
    const e = el(f.key);
    if (f.optionKeys) return Object.entries(f.optionKeys).filter(([, k]) => on(el(k))).map(([t]) => t).join(", ");
    if (!e || f.type === "file") return "";
    if (f.combobox && lyte(e)) return lyteValue(e);
    // a Workday search prompt: what stands in its list of chosen items (so the last look before a press checks it)
    if (f.combobox && e.matches(WD_PROMPT)) return wdChosenText(e);
    if (f.combobox && plainList(e)) return plainValue(e);
    if (f.combobox && sfPick(e)) return sfValue(e);
    if (f.combobox) { const box = e.closest('[class*="control"]') || e.parentElement; const v = box && box.querySelector('[class*="singleValue"],[class*="single-value"]'); return v ? v.innerText.trim() : ""; }
    if (e.tagName === "SELECT") return noChoice(e) || unfit(f, e) ? "" : e.options[e.selectedIndex].text.trim();
    if (f.type === "checkbox") return "";
    return (e.value || "").trim();
  }

  // the words of the button that leads to the form's next page ("Continue"), when there is one
  const nextPage = () => { const b = [...document.querySelectorAll("button, input[type=submit], input[type=button], a[role=button]")].filter(visible).find((x) => /^(continue|next( (step|page))?|save (and|&) (continue|next))$/i.test((x.innerText || x.value || "").trim())); return b ? (b.innerText || b.value).trim() : ""; };

  // what is still empty: yellow marks, the note for whoever checks the page, and the panel
  function showLeft(fields, done) {
    const empty = fields.filter((f) => f.required && isEmpty(f));
    document.querySelectorAll("[data-ds-mark]").forEach((x) => { x.style.outline = ""; x.removeAttribute("data-ds-mark"); });
    for (const f of empty) {
      const e = el(f.key) || (f.optionKeys && el(Object.values(f.optionKeys)[0]));
      if (e) { const t = e.closest("fieldset, [class*='field'], [class*='question']") || e; t.style.outline = "3px solid #f5c400"; t.setAttribute("data-ds-mark", "1"); }
    }
    // what is left, for whoever checks the page: the question, its kind, and whether an answer exists but did not go
    // in (never the answer itself)
    try { document.documentElement.setAttribute("data-ds-left", JSON.stringify(empty.map((f) => ({ l: f.label.slice(0, 60), t: kindOf(f), known: known(f) })))); } catch { /* page forbids it */ }
    // and the boxes that hold something else than her answer (the same look that stops an automatic send)
    try { document.documentElement.setAttribute("data-ds-wrong", JSON.stringify(wrongBoxes())); } catch { /* page forbids it */ }
    const short = (l) => esc(l.length > 90 ? l.slice(0, 88) + "…" : l);
    const noResume = resumeMissing() && !empty.some((f) => f.type === "file");
    // a choice the page made by itself ("Barbados dollar", "Hourly") is not an answer: named here too, not only at a send
    const own = presetChoices().filter((f) => f.required && f.label.trim() && !empty.includes(f));
    const self1 = fields.filter((f) => ownWords(f) && isEmpty(f));
    const more = (self1.length ? `<div style="margin-top:6px"><b>Write this yourself</b> (they ask for no AI):<br>${self1.map((f) => "• " + short(f.label)).join("<br>")}</div>` : "") + (state.oldCv ? "<br>• <b>An older resume is on this form.</b> Remove it there, then press <b>Fill</b>: I attach the current one." : noResume || state.resumeBad ? `<br>• <b>Your resume is not attached</b>${state.resumeBad ? ": the file is bad (" + esc(state.resumeBad) + ")" : ""}` : "") + (own.length ? `<div style="margin-top:6px"><b>Set by the page, please check:</b><br>${own.slice(0, 5).map((f) => "• " + short(f.label)).join("<br>")}</div>` : "");
    try { document.documentElement.setAttribute("data-ds-check", JSON.stringify([...(noResume || state.resumeBad ? ["resume not attached" + (state.resumeBad ? ": " + state.resumeBad : "")] : []), ...self1.map((f) => "own words: " + f.label.slice(0, 60)), ...own.map((f) => f.label.slice(0, 60))])); } catch { /* page forbids it */ }
    const left = empty.length || more ? `<div style="margin-top:6px">${empty.length ? `<b>${empty.length} still empty</b> (yellow):<br>${empty.slice(0, 8).map((f) => "• " + short(f.label)).join("<br>")}` : ""}${more}</div>` : `<div style="margin-top:6px">${finalPage() || !nextPage() ? "All required boxes are filled. Check and press Submit." : "This page is filled. Press <b>" + esc(nextPage()) + "</b>: the next page is filled too."}</div>`;
    const cvNote = state.resumeGood && !noResume ? `<div style="margin-top:6px">Resume attached and checked: it has its text (${state.resumeGood}).</div>` : "";
    panel((done == null ? "" : `Filled ${done} of ${fields.length}.`) + cvNote + left);
    return empty;
  }

  // one fill at a time: a new page, a wipe and her Fill press can all ask for one
  // asked: her own press of "Fill" in the panel (a page she went back to is filled only then)
  async function fill(asked = false) {
    state.t0 = state.t0 || Date.now();
    if (state.filling) return;
    if (!asked && state.job && (isWorkday() || state.steps) && wentBack()) { state.noStep = true; return; }
    state.filling = true;
    try { return await fillNow(); } finally { state.filling = false; }
  }
  async function fillNow() {
    let fields = [];
    for (let i = 0; i < 20; i++) {
      fields = self.__dsRead();
      if (fields.length >= 2 || (fields.length && flowPage()) || (state.steps && finalPage())) break;
      // Zoho Recruit shows the posting first and the form only after "I'm interested": press it once, it sends nothing
      if (i === 1 && state.job && isWorkday() && (await wdOpen())) continue;
      if (wdSignIn() || (state.job && codeAsk())) break;
      // (only on an application system's own pages, where this button opens the form: on a job board "Quick Apply"
      // can itself send with a profile the board keeps)
      if (i === 2 && state.job && !state.opened && window.top === window && onPosting() && (ATS_HOST.test(location.hostname) || /^(zoho_recruit|bamboohr|paycom|smartrecruiters|breezy|jazzhr)\b/.test(state.job.id || ""))) {
        const b = [...document.querySelectorAll("button, a, [role=button], input[type=button]")].filter(visible).find((x) => OPEN_RE.test((x.innerText || x.value || "").trim()));
        if (b) {
          state.opened = true;
          // a link that opens a new tab: Chrome blocks that when no hand pressed it, and the new tab would not know the
          // posting. The same address is opened in this tab instead, with the posting's tag on it.
          const to = b.closest("a[href]");
          let u = null; try { u = to && to.target && !/^_(self|top|parent)$/i.test(to.target) ? new URL(to.href) : null; } catch { /* not an address */ }
          if (u && u.protocol === "https:" && (ATS_HOST.test(u.hostname) || reg(u.hostname) === reg(location.hostname))) {
            u.hash = "ds=" + encodeURIComponent(state.job.id) + (state.autoSend ? "&send=1" : "");
            location.assign(u.href);
            await sleep(15000);
          } else b.click();
        }
      }
      await sleep(1000);
    }
    // her ask (2026-12-24): let the whole page load first. Boxes filled while the page is still building itself are
    // emptied again, so wait until nothing on it has changed for a moment (at most 8 s), then read the form afresh.
    // "press Submit" reaches every frame of the page: only the application form itself may act on it, never a
    // newsletter or contact form that happens to sit in another frame
    const hasForm = fields.some((f) => f.type === "file" || /resume|cv\b/i.test(noAcc(f.label)));
    if (window.top === window && state.job && onPosting()) { state.formAt = hasForm ? "t" : "f"; send({ type: "tabjob", id: state.job.id + "\n" + (state.autoSend || (state.sendAsked && !hasForm) ? "1" : "") + "\n" + state.formAt }); }
    // a frame is the application only when it asks for the resume or is an application site's own page: a help
    // widget or a newsletter box of another site gets nothing of hers
    // (a resume box alone is no proof: a "Stay in touch" widget of some other site has one too. The frame must be an
    // application system's page, or a page of the posting's own site that asks for the resume, and must not call
    // itself a talent community or a closed posting.)
    if (window.top !== window && state.job) {
      const reg2 = (h) => String(h || "").toLowerCase().split(".").slice(-2).join(".");
      let home2 = ""; try { home2 = new URL(state.job.url).hostname; } catch { /* no address */ }
      const asksResume = fields.some((f) => /resume|\bcv\b|curriculum/i.test(noAcc(f.label)));
      const own = ATS_HOST.test(location.hostname) || (asksResume && !!home2 && reg2(home2) === reg2(location.hostname));
      if (!own || NOT_APP_RE.test(pageIs())) { state.job = null; state.autoSend = false; return; }
    }
    if (window.top !== window && state.autoSend && !hasForm) state.autoSend = false;
    // the same for a top page that only frames the application (its own search or contact form is not it)
    const framed = window.top === window && !hasForm && [...document.querySelectorAll("iframe")].some((x) => { const r = x.getBoundingClientRect(); return r.width > 300 && r.height > 200 && !/recaptcha|hcaptcha|cloudflare|googletagmanager|doubleclick|youtube|youtu\.be|vimeo|wistia|loom\.com|google\.com\/maps|maps\.google|spotify|twitter|facebook|linkedin/i.test(x.src || ""); });
    if (framed && (state.autoSend || isProbe())) {
      state.framed = true; state.autoSend = false;
      // the frame reports for itself when the application sits in it; if it is something else (a video), this tab
      // would end without a word: say so after a while
      if (isAuto() && !state.framedTimer) state.framedTimer = setTimeout(() => autoDone(false, "this page holds a frame and no resume box: nothing was sent from it (open it yourself)"), 100000);
    }
    if (fields.length >= 2 && !state.settled) { state.settled = true; await settle(); fields = self.__dsRead(); }
    state.fields = fields;
    if (state.job && wdSignIn()) {
      panel("Signing in to this company's Workday site with your application email...");
      const acc = await wdAccount();
      waitSignIn(); // once the sign-in screen is gone, every page is filled
      if (acc.done) return;
      panel(`This company's Workday site needs you once: ${esc(acc.why || "sign in")}. After that I fill every page.`);
      return autoDone(false, why(acc.why || "sign in once on this company's Workday site, then everything else is filled"));
    }
    if (state.job && codeAsk() && onPosting()) {
      if (await codeStep()) { await settle(); state.settled = false; state.tried = {}; return fillNow(); }
      if (codeAsk()) return autoDone(false, why("the site mailed a code that is left to you: type it, then the rest is filled"));
      return fillNow();
    }
    if (state.job && isWorkday()) wdSignedInSeen();
    // a page with a single box is a real step (Workday's "Autofill with Resume", Oracle's email page), and the last page
    // of a form with several pages may have none (Review, with only Submit)
    if (state.job && fields.length < 2 && ((fields.length && flowPage()) || (state.steps && finalPage()))) {
      while (fields.length < 2) fields.push({ key: "", label: "", type: "text", required: false, virtual: true });
    }
    if (fields.length < 2) {
      if (window.top !== window) return;
      // opened by the extension itself: say so now instead of leaving the tab open until it times out (a form inside
      // a frame is filled there and cannot answer for this page, so that case waits)
      if (isAuto() && state.job && !document.querySelector("iframe")) {
        // after a press this is the page that follows it, not a form that failed to open
        const pressed = await send({ type: "store:get", key: "sent:" + state.job.id });
        if (pressed.ok && pressed.data) return;
        if (!pressed.ok) return;
        return autoDone(false, why("the form did not open on this page"));
      }
      if (state.confirmed) return;
      if (window.top === window && state.job && onPosting()) { state.formAt = "f"; send({ type: "tabjob", id: state.job.id + "\n" + (state.autoSend || state.sendAsked ? "1" : "") + "\n" + "f" }); }
      return panel(document.querySelector("iframe") ? "If the form is inside the page frame it is being filled there. Otherwise press Apply on the page, then <b>Fill</b>." : "No form on this page yet. Press Apply on the page, then <b>Fill</b>.");
    }
    fields = fields.filter((f) => !f.virtual);
    state.fields = fields;
    state.stepAt = stepMark();
    // her name was asked on some page of this application (a talent-community or newsletter form never asks it)
    // what this application asked on some page: her name and her resume (a talent-community, newsletter or job-alert
    // page may ask the name too, but never as an application with a resume); kept for later pages of the same job
    const seen = (k) => { try { const v = JSON.parse(sessionStorage.getItem("ds-seen") || "{}"); return v.job === (state.job && state.job.id) && !!v[k]; } catch { return false; } };
    const see = (k) => { try { const v = JSON.parse(sessionStorage.getItem("ds-seen") || "{}"); const n = v.job === (state.job && state.job.id) ? v : { job: state.job && state.job.id }; n[k] = 1; sessionStorage.setItem("ds-seen", JSON.stringify(n)); } catch { /* private mode */ } };
    if (fields.some((f) => /\b(first|full|legal|last|given|family)?\s*name\b/i.test(f.label) && !/company|employer|school|reference|referr/i.test(f.label))) see("name");
    if (fields.some((f) => f.type === "file")) see("resume");
    state.seenApp = () => seen("name") && seen("resume");
    let done = 0;
    const put = new Set();
    for (const f of fields) {
      state.tried[f.key + f.label] = true; // only what this pass really tried: boxes that appear meanwhile are new
      try { if (await fillOne(f)) { done++; put.add(f.label); noteFilled(f); } } catch { /* skip field */ }
    }
    try { if (await sfResume()) done++; } catch { /* left to her */ }
    await sleep(500);
    fields = self.__dsRead();
    state.fields = fields;
    // choosing the country loads the list of states anew and takes her choice with it (ClearCompany): once more for a
    // list this pass had filled and that is empty again
    await refillLists(fields, put);
    const empty = showLeft(fields, done);
    // a complete page of a form with several pages: go on to the next page (this button sends nothing)
    // never by itself after she went back to an earlier step (she goes on herself from there)
    const nb = !empty.length && state.job && window.top === window && !state.noStep && !wentBack() && (isWorkday() || flowPage()) ? stepButton() : null;
    if (nb && state.autoSend) {
      const pre = presetChoices();
      if (pre.length) {
        state.autoSend = false;
        panel(`<b>Not sent yet:</b> the page chose these by itself and I have no answer for them:<br>${pre.slice(0, 8).map((f) => "• " + esc(f.label)).join("<br>")}<br>Check them and go on yourself.`);
        if (isAuto()) return autoDone(false, `${pre.length} required choice(s) the page set by itself, with no answer of hers: ${pre.slice(0, 6).map((f) => f.label.slice(0, 40)).join("; ")}`);
        return;
      }
      // a box on this page that holds something else than her answer is gone from sight on the last page: looked at here
      const bad = wrongBoxes();
      if (bad.length) {
        const text = `${bad.length} box(es) hold something else than her answer: ${bad.slice(0, 5).map((x) => `${x.l} = \u27e6${String(x.has).replace(/[\u27e6\u27e7]/g, "")}\u27e7`).join("; ")}`;
        if (isAuto() && bad.some((x) => x.put)) await stopAll(text);
        state.autoSend = false;
        panel(`<b>Not sent.</b> ${esc(text)}.` + (isAuto() ? " Automatic sending has stopped itself." : " Check these boxes and go on yourself."));
        if (isAuto()) return autoDone(false, "stopped before the next page: " + text);
        return;
      }
    }
    if (nb) {
      panel(`Filled ${done} of ${fields.length}. Going to the next page...`);
      if (await nextStep(nb)) { await sleep(1500); return fillNow(); }
      const err = pageErrors();
      panel(`The next page did not open${err ? ": " + esc(err) : ""}. Check this page and press its button yourself.`);
      if (isAuto()) return autoDone(false, why(`the next page did not open${err ? ": " + err.slice(0, 120) : ""}`));
      return;
    }
    watchSubmit();
    watchNew();
    watchTyping();
    // sent by her Chrome although the cloud never saw the form: only an application that asked who she is
    if (state.autoSend && state.job && state.job.chrome && !state.job.full && !state.job.auto && (!state.seenApp() || NOT_APP_RE.test(pageIs()) || !finalPage())) { state.autoSend = false; if (isAuto()) return autoDone(false, why("this page may not be the application itself (no name and resume asked, no Submit button, or a talent community / job alert page): check it")); }
    if (state.autoSend && state.job) autoSubmit(empty);
    else if (isProbe() && state.job && !state.framed) probeDone(empty);
    else { askDrafts(fields); guard(); }
  }

  async function refillLists(fields, put) {
    for (const f of fields) {
      if (f.type !== "select" || !put.has(f.label) || !isEmpty(f)) continue;
      try { if (await fillOne(f)) noteFilled(f); } catch { /* skip field */ }
    }
  }

  function settle(quiet = 1200, max = 8000) {
    return new Promise((done) => {
      let t = null;
      const end = () => { obs.disconnect(); clearTimeout(t); clearTimeout(cap); done(); };
      const obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(end, quiet); });
      obs.observe(document.documentElement, { childList: true, subtree: true });
      t = setTimeout(end, quiet);
      const cap = setTimeout(end, max);
    });
  }

  const kindOf = (f) => (f.optionKeys ? "options" : f.combobox ? "list" : f.type || "text");
  function known(f) { if (f.type === "file") return false; try { const v = answerFor(f); return v != null && v !== ""; } catch { return false; } }
  // "label [answer known]" marks a box whose answer exists but would not go in: a fault of this code, not a question for her
  const leftList = (empty) => empty.slice(0, 8).map((f) => f.label.slice(0, 40) + (known(f) ? " [answer known]" : "")).join("; ");

  // a box for the legal name that holds the name she goes by, written there by the site and not by her
  function nickname(f, e, v) {
    if (!e || !/\blegal\b/i.test(f.label) || !/\bname\b/i.test(f.label) || touched(f)) return false;
    const flat = (t) => norm(String(t)).replace(/[^a-z0-9]+/g, "");
    const by = flat((((state.data.ctx || {}).profile || {}).person || {}).firstName || "");
    const h = flat(e.value || ""), w = flat(v || "");
    return !!by && !!w && h !== w && h.startsWith(by) && !w.startsWith(by);
  }

  // A page that finishes loading after the fill (React pages: job-boards.greenhouse.io 2026-12-24) puts every box back
  // to empty and removes this panel: she then sees an unfilled page with nothing to press. Look again twice and fill
  // once more when a box that was filled is empty again or the panel is gone.
  // A site that reads the uploaded resume does it later still (Cisco 2026-12-28): it writes the name from the resume
  // into the legal-name box and empties lists. Only those boxes are filled again, without a second upload.
  function guard() {
    if (state.guarding) return;
    state.guarding = true;
    let runs = 0, repairs = 0;
    const look = async (late) => {
      if (state.filling || state.beforeText || !state.data) return;
      const gone = window.top === window && state.panel && !state.panel.host.isConnected;
      if (gone) state.panel = null;
      const fields = self.__dsRead().filter((f) => f.type !== "file" && !touched(f));
      const wiped = fields.filter((f) => state.filled[key(f.label)] && isEmpty(f));
      if (!late && (gone || wiped.length) && runs < 2) { runs++; await fill(); return; }
      const nick = fields.filter((f) => /\blegal\b/i.test(f.label) && nickname(f, el(f.key), answerFor(f)));
      if (!(wiped.length || nick.length) || repairs >= 4 || !state.job || wentBack()) return;
      repairs++;
      const put = new Set();
      for (const f of [...wiped, ...nick]) try { if (await fillOne(f)) { put.add(f.label); noteFilled(f); } } catch { /* skip field */ }
      await sleep(500);
      state.fields = self.__dsRead();
      await refillLists(state.fields, put);
      showLeft(self.__dsRead());
    };
    for (const ms of [3000, 8000, 15000, 25000, 40000, 60000]) setTimeout(() => { look(ms > 15000).catch(() => { /* next look */ }); }, ms);
  }

  // Written questions the system has no answer for (it could not see them in the morning): ask for drafts now.
  // The helper writes them from the posting and her resume in 1-2 minutes, then they are filled here.
  // Which questions get a draft: the engine's own rule (bundled into read.js).
  const draftable = (f) => typeof self.__dsDraftable === "function" && self.__dsDraftable({ label: f.label, type: f.type });

  async function askDrafts(fields) {
    if (!state.job) return;
    const want = fields.filter((f) => draftable(f) && !ownWords(f) && isEmpty(f) && answerFor(f) == null).map((f) => f.label);
    if (!want.length) return;
    const flag = "ds-drafts-" + state.job.id;
    let asked = null;
    try { asked = sessionStorage.getItem(flag); } catch { /* private mode */ }
    if (!asked) {
      const body = { job: state.job.id, labels: want, at: new Date().toISOString() };
      const name = `${body.at.replace(/[:.]/g, "-")}-${state.job.id.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 60)}.json`;
      const content = btoa(unescape(encodeURIComponent(JSON.stringify(body, null, 1))));
      const r = await send({ type: "gh", path: `contents/profile/state/inbox/drafts/${name}`, opts: { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: `extension: drafts ${state.job.id}`, content, branch: "main" }) } });
      if (!r.ok) { note(r.error === "unknown" ? "Restart Chrome once to turn on automatic drafts for written questions." : `Could not ask for drafts: ${r.error}`); return; }
      try { sessionStorage.setItem(flag, "1"); } catch { /* private mode */ }
    }
    note(`Writing drafts for ${want.length} written question(s) from the posting and your resume (1-2 minutes)...`);
    for (let i = 0; i < 24; i++) {
      await sleep(15000);
      const q = await send({ type: "queue", force: true });
      if (!q.ok) continue;
      const job = q.data.jobs.find((j) => j.id === state.job.id);
      if (!job) return;
      const got = want.filter((l) => job.items.some((it) => key(it.label) === key(l) && it.answer != null));
      if (!got.length) continue;
      state.job = job;
      let n = 0;
      for (const f of self.__dsRead()) {
        if (!got.includes(f.label) || !isEmpty(f)) continue;
        try { if (await fillOne(f)) { n++; noteFilled(f); } } catch { /* skip */ }
      }
      note(`Filled ${n} drafted answer(s). Read them and change anything you like; your version is saved and used as an example next time.`);
      return;
    }
    note("The drafts are taking longer than usual. Press Fill in a few minutes.");
  }

  // opened by the extension itself (automatic sending): tell it how this tab ended, it closes the tab
  function isAuto() { try { return sessionStorage.getItem("ds-auto") === "1"; } catch { return false; } }
  function isProbe() { try { return sessionStorage.getItem("ds-probe") === "1"; } catch { return false; } }
  // what is left for her, after the helper's own reason for leaving this posting to her (account, picture code...)
  function why(t) { return (state.job && state.job.manual ? String(state.job.manual).slice(0, 80) + " | " : "") + t; }
  // what stands in a box stays in this Chrome: the note that goes to the helper's files names the boxes only
  const noValues = (t) => String(t || "").replace(/ = \u27e6[^\u27e7]*\u27e7/g, "");
  function autoDone(sent, why) { if (isAuto()) send({ type: "auto:done", sent, why: noValues(why) }); }

  // "try every waiting one" on a page that is left to her: say what is still empty, never press Submit. A page that
  // finishes loading late wipes what was filled (careers-page.com), so the empty boxes are filled again, twice at most,
  // before the list is made
  async function probeDone(empty) {
    for (let i = 0; i < 2 && empty.length; i++) {
      await sleep(3000);
      state.fields = self.__dsRead();
      for (const f of state.fields) { try { if (await fillOne(f)) noteFilled(f); } catch { /* skip field */ } }
      await sleep(500);
      empty = self.__dsRead().filter((f) => f.required && isEmpty(f));
    }
    autoDone(false, why(empty.length ? `${empty.length} required box(es) empty: ${leftList(empty)}` : robotCheck() ? "everything is filled; the site shows a robot check, then press Submit" : "everything required is filled: check it and press Submit"));
  }

  // Gönder: everything required is filled -> press the page's Submit (only once per job and tab)
  // The last look before an automatic press: a box for which an answer exists must hold that answer. One that holds
  // something else is a fault of this code or of the page; then nothing is sent, and automatic sending stops itself
  // everywhere until the fault is looked at (her worry, 2026-12-25: a round must not send dozens of wrong answers).
  function wrongBoxes() {
    const flat = (t) => norm(String(t)).replace(/[^a-z0-9]+/g, "");
    const bad = [];
    const fields = self.__dsRead();
    state.fields = fields;
    for (const f of fields) {
      if (f.type === "file" || SECRET.test(f.label) || pwBox(f) || (f.type === "checkbox" && !f.optionKeys)) continue;
      let want;
      try { want = answerFor(f); } catch { continue; }
      if (want == null || want === "") continue;
      // Workday's "How did you hear": a near choice (Job Boards > Indeed) is chosen on purpose when hers is not offered
      if (f.combobox && WD_SOURCE_Q.test(f.label) && el(f.key) && el(f.key).matches(WD_PROMPT)) continue;
      want = String(want);
      const has = valueOf(f);
      if (CALL_CODE.test(f.label.trim())) { const e = el(f.key); const h = f.combobox && plainList(e) ? codeShown(e) : has; if (h && !usCode(h)) bad.push({ l: f.label.slice(0, 60), has: String(h).slice(0, 40), put: false }); continue; }
      if (!has) continue; // an empty box is the other check's business
      if (!f.options && !f.optionKeys && !f.combobox) {
        const a = dateOf(has, f.label), b = dateOf(want, f.label);
        if (a && b && a.join() === b.join()) continue;
        // the site's own reading of her resume shortens the employer's name ("Teladoc" for "Teladoc Health")
        if (/^(current |most recent )?(company|employer)/i.test(f.label) && flat(has).length >= 5 && flat(want).startsWith(flat(has))) continue;
      }
      if (foreignPhone(f, el(f.key), want)) { bad.push({ l: f.label.slice(0, 60), has: has.slice(0, 40), put: true }); continue; }
      // a list that shows its chosen option in short ("United States +1" as "+1"), or the site's own name for her answer
      if (f.combobox) {
        const p = state.picked && state.picked[f.key];
        if (p && (norm(p.opt) === norm(has) || (/^\+\d+$/.test(has.trim()) && norm(p.opt).includes(norm(has))))) continue;
      }
      let ok;
      if (f.optionKeys || f.options || f.combobox || f.type === "select" || f.type === "radio") {
        const all = (f.options || (f.optionKeys ? Object.keys(f.optionKeys) : [])).map((t) => ({ t }));
        const wants = f.optionKeys && f.type !== "radio" ? [want, ...want.split(/\s*,\s*/)] : [want];
        const fits = (h) => wants.some((w) => { const p = all.length ? pick(all, w) : pick([{ t: h }], w) || pickPlace([{ t: h }], w); return !!p && norm(p.t) === norm(h); }) || wants.some((w) => flat(w) === flat(h));
        ok = (f.optionKeys && f.type !== "radio" ? has.split(/\s*,\s+(?=\S)/) : [has]).every((h) => fits(h) || (f.optionKeys && Object.keys(f.optionKeys).some((k) => norm(k) === norm(has)) && fits(has)));
        if (!ok && f.combobox && !all.length) ok = !!pickPlace([{ t: has }], want) || flat(has).startsWith(flat(want.split(",")[0]));
      } else {
        const w = flat(want), h = flat(has);
        const digits = (t) => String(t).replace(/\D/g, "");
        ok = (!!h && (w === h || h.includes(w) || (h.length >= 20 && w.startsWith(h)))) || (digits(want).length >= 7 && digits(has).endsWith(digits(want).slice(-10))) || h.startsWith(flat(want.split(",")[0]));
      }
      if (!ok) bad.push({ l: f.label.slice(0, 60), has: has.slice(0, 40), put: !!(state.put && (state.put[f.key] || (f.optionKeys && Object.values(f.optionKeys).some((k) => state.put[k])))) });
    }
    return bad;
  }
  // a choice the page set by itself (a list without an empty line, a ticked radio) with no answer of hers
  // ... and a list, required or not, where no option fits her known answer and the page's own first option stands
  function presetChoices() {
    const fs = self.__dsRead();
    const unfit = fs.filter((f) => { const e = el(f.key); return !!e && e.tagName === "SELECT" && !!state.unfit && f.key in state.unfit && e.value === state.unfit[f.key] && !noChoice(e) && !touched(f); });
    // (by the box, not by its words: a second "Country" list in an employer row is not the one that was filled)
    const put = state.put || {};
    const mine = (f) => !!put[f.key] || (!!f.optionKeys && Object.values(f.optionKeys).some((k) => put[k]));
    const choice = (f) => f.optionKeys || f.type === "select" || f.type === "radio" || f.combobox;
    // Positive only: whatever stands in a box at Submit was put there by this code or by her. A value of the page's
    // own (a remembered phone, a row filled from the resume, a default) in a box with no answer of hers is not sent.
    const chrome0 = (f) => { const e = el(f.key) || (f.optionKeys && el(Object.values(f.optionKeys)[0])); return !!e && !!e.closest("header, footer, nav, [role=banner], [role=navigation], [role=contentinfo]"); }; // a language picker is not a question
    const alien = fs.filter((f) => !isEmpty(f) && !chrome0(f) && !mine(f) && !touched(f) && !SECRET.test(f.label) && f.type !== "file" && !((el(f.key) || {}).readOnly || (el(f.key) || {}).disabled) && (choice(f) || f.type === "checkbox" ? !inHistory(f) : !foreignSection(f) && !inHistory(f)) && !known(f));
    // (a history row the site filled from her resume is her own data and is left as it is)
    return [...new Set([...alien, ...unfit.filter((f) => !f.required || known(f))])];
  }
  async function stopAll(why) {
    await send({ type: "store:set", key: "halt", value: { id: state.job && state.job.id, why, at: new Date().toISOString() } });
  }

  async function autoSubmit(empty) {
    state.autoSend = false;
    // once per job in this Chrome (every Slack click opens a new tab, so a tab-only flag is not enough)
    const flag = "sent:" + state.job.id;
    const before = await send({ type: "store:get", key: flag });
    // no answer from the extension's own store: nothing is pressed (a failed read is not "never pressed")
    if (!before.ok) { panel("The extension could not check whether this was sent before. I did not press Submit."); autoDone(false, "could not read the sent mark"); return; }
    if (state.job.pressed) { panel("Submit was already pressed for this job (seen in the records). I did not press it again: check your email."); autoDone(false, "Submit was already pressed once for this job"); return; }
    if (before.ok && before.data) { panel(`Gönder was already used for this job (${esc(String(before.data).slice(0, 16).replace("T", " "))}). I did not press Submit again: check your email for a confirmation.`); autoDone(false, "Submit was already pressed once for this job"); return; }
    if (robotCheck()) { panel("The site shows a robot check. I did not press Submit."); autoDone(false, "robot check on the page"); return; }
    // a box this code cannot read (inside a component of its own, or a rich-text editor) may be a required question
    {
      const sb0 = submitButton();
      const home0 = (sb0 && sb0.closest("form")) || document.body;
      const editorFrame = (x) => { if (x.tagName !== "IFRAME") return false; try { const d = x.contentDocument; return !!d && !!d.body && (d.designMode === "on" || d.body.isContentEditable); } catch { return false; } };
      // a required control the reader did not list (hidden behind a widget of its own) that is still empty
      // (not the inner typing box of a list the reader did list: that one is judged as the list itself)
      const nearKeyed = (x, depth = 3) => {
        if (x.closest("[data-aa-key]")) return true;
        let p = x.parentElement;
        for (let i = 0; p && i < depth; i++, p = p.parentElement) {
          if (p.querySelectorAll("input:not([type=hidden]), select, textarea").length > 2) return false; // more than one question in here
          if (p.querySelector("[data-aa-key]")) return true;
        }
        return false;
      };
      const native = (x) => /^(INPUT|SELECT|TEXTAREA)$/.test(x.tagName) && !/^(hidden|submit|button|reset|image|file|search)$/.test(x.type || "") && !x.getAttribute("data-aa-key") && !x.disabled && !nearKeyed(x)
        && !/captcha|turnstile|honeypot|csrf|token/i.test(`${x.name || ""} ${x.id || ""} ${typeof x.className === "string" ? x.className : ""}`); // a robot check's own answer field is judged by robotCheck()
      const holds = (x) => x.tagName === "SELECT" ? x.selectedIndex > 0 || (x.options.length > 0 && !PLACEHOLDER.test((x.options[0].text || "").trim()) && !!x.value) : (x.type === "radio" || x.type === "checkbox") ? x.checked : !!String(x.value || "").trim();
      const unread = (x) => native(x) && (holds(x) ? !(x.type === "radio" || x.type === "checkbox") || !visible(x) : (x.required || x.getAttribute("aria-required") === "true") && !(x.type === "radio" || x.type === "checkbox"))
        // a switch or drawn tick the reader does not know, standing "on"
        || (x.matches && x.matches('[role="switch"], [role="checkbox"], [role="slider"], [role="spinbutton"]') && !x.getAttribute("data-aa-key") && !nearKeyed(x, 1) && (x.getAttribute("aria-checked") === "true" || !!x.getAttribute("aria-valuenow")) && visible(x));
      // a question drawn without any form control: a made-up dropdown that keeps its value in a hidden box, a row of
      // plain buttons, a component with a closed inside
      const inside = (x) => { try { return (chrome.dom && chrome.dom.openOrClosedShadowRoot) ? chrome.dom.openOrClosedShadowRoot(x) : x.shadowRoot; } catch { return x.shadowRoot; } };
      const drawn = (x) => {
        if (state.panel && (x === state.panel.host || state.panel.host.contains(x))) return false;
        if (x.tagName === "INPUT" && x.type === "hidden" && !x.value && !/csrf|token|captcha|utm|source|referr|honeypot|^_/i.test(x.name || x.id || "")) {
          const w = x.parentElement;
          return !!w && !w.querySelector("[data-aa-key]") && /dropdown|select|listbox|menu|picker/i.test(typeof w.className === "string" ? w.className : "") && visible(w);
        }
        // a drawn toggle that keeps a default in a hidden box ("needs_sponsorship" = "Yes" under a pill switch), or a
        // pair of pressed-state buttons with one pressed: an answer the page chose, in a question the reader never saw
        if (x.tagName === "INPUT" && x.type === "hidden" && /^(yes|no|true|false|on|off|y|n)$/i.test((x.value || "").trim()) && !/csrf|token|captcha|utm|source|referr|honeypot|^_|consent|js|enabled|mobile|iframe|embed/i.test(x.name || x.id || "")) {
          const w = x.parentElement;
          return !!w && w.tagName !== "FORM" && w !== document.body && !w.querySelector("[data-aa-key]") && visible(w)
            && (/toggle|switch|pill|segment|choice|yes-?no|btn-group|button-group/i.test(typeof w.className === "string" ? w.className : "") || !!w.querySelector('button, [role="button"], [role="switch"], [role="radio"]'));
        }
        if (x.getAttribute("aria-pressed") === "true" && visible(x) && !x.closest("[data-aa-key]") && (x.innerText || "").trim().length < 30) {
          const g = x.parentElement;
          return !!g && !g.querySelector("[data-aa-key]") && g.querySelectorAll("[aria-pressed]").length >= 2 && !x.closest("header, footer, nav, [role=toolbar], [role=banner]");
        }
        if (/btn-group|button-group|toggle-group|segmented|choice-group/i.test(typeof x.className === "string" ? x.className : "") || x.getAttribute("role") === "group") {
          const bs = [...x.querySelectorAll('button[type="button"], button:not([type]), [role="button"]')].filter(visible);
          return bs.length >= 2 && bs.length <= 6 && !x.querySelector("[data-aa-key], input, select, textarea") && bs.every((b) => (b.innerText || "").trim().length < 30) && bs.some((b) => /^(yes|no|true|false)$/i.test((b.innerText || "").trim()));
        }
        if (x.tagName.includes("-") && !x.shadowRoot) { const r = inside(x); return !!r && !!r.querySelector("input:not([type=hidden]),select,textarea,[role=combobox],[role=listbox]") && visible(x); }
        return false;
      };
      const blind = [...home0.querySelectorAll("*")].some((x) => drawn(x) || (x.shadowRoot && !(state.panel && x === state.panel.host) && x.shadowRoot.querySelector("input:not([type=hidden]),select,textarea,[role=combobox]")) || (x.getAttribute("contenteditable") != null && x.getAttribute("contenteditable") !== "false" && visible(x)) || editorFrame(x) || unread(x));
      if (blind) { panel("This form has a box I cannot read (a built-in editor or component). I did not press Submit: check it and send it yourself."); autoDone(false, "a box on this form cannot be read (editor or component): left to her"); return; }
    }
    // a page that finishes loading late can wipe what was just filled (seen in background tabs 2026-12-14: name and
    // email came back empty): fill the empty boxes again, twice at most, before giving up
    if (empty.length && (state.refills = (state.refills || 0) + 1) <= 2) {
      await sleep(3000);
      state.fields = self.__dsRead();
      for (const f of state.fields) { try { if (await fillOne(f)) noteFilled(f); } catch { /* skip field */ } }
      await sleep(500);
      state.autoSend = true;
      return autoSubmit(self.__dsRead().filter((f) => f.required && isEmpty(f)));
    }
    if (empty.length) {
      autoDone(false, `${empty.length} required box(es) empty: ${leftList(empty)}`);
      panel(`<b>Not sent yet:</b> ${empty.length} required box(es) are empty (yellow):<br>${empty.slice(0, 8).map((f) => "• " + esc(f.label)).join("<br>")}<br>Fill them and press Submit; I will save the answers.`);
      return;
    }
    await sleep(2500); // let uploads and the site's own autofill settle
    const again = self.__dsRead().filter((f) => f.required && isEmpty(f));
    if (again.length) return autoSubmit(again);
    const btn = submitButton();
    if (!btn) { panel("Everything is filled, but I could not find the Submit button. Press it yourself."); autoDone(false, "Submit button not found"); return; }
    {
      const stop = await send({ type: "store:get", key: "halt" });
      if (!stop.ok || stop.data) { panel("Automatic sending is stopped until a fault is looked at. I did not press Submit."); autoDone(false, "automatic sending is stopped: " + String((stop.data && stop.data.why) || "the stop mark could not be read").slice(0, 120)); return; }
      // a choice the page set by itself (a list without an empty line, a ticked radio) with no answer of hers is not
      // an answer: such a required question is left to her
      const preset = presetChoices();
      if (preset.length) {
        autoDone(false, `${preset.length} required choice(s) the page set by itself, with no answer of hers: ${preset.slice(0, 6).map((f) => f.label.slice(0, 40)).join("; ")}`);
        panel(`<b>Not sent yet:</b> the page chose these by itself and I have no answer for them:<br>${preset.slice(0, 8).map((f) => "• " + esc(f.label)).join("<br>")}<br>Check them and press Submit.`);
        return;
      }
      const bad = wrongBoxes();
      if (bad.length) {
        const text = `${bad.length} box(es) hold something else than her answer: ${bad.slice(0, 5).map((x) => `${x.l} = \u27e6${String(x.has).replace(/[\u27e6\u27e7]/g, "")}\u27e7`).join("; ")}`;
        if (isAuto() && bad.some((x) => x.put)) await stopAll(text);
        panel(`<b>Not sent.</b> ${esc(text)}.` + (isAuto() ? " Automatic sending has stopped itself." : " Check these boxes and press Submit yourself."));
        autoDone(false, "stopped before Submit: " + text);
        return;
      }
      // a question the page adds late must be there before the press: not sooner than 12 s after the first fill
      const waited = Date.now() - (state.t0 || Date.now());
      if (isAuto() && waited < 12000) { await sleep(12000 - waited); const late = self.__dsRead().filter((f) => f.required && isEmpty(f)); if (late.length) return autoSubmit(late); }
    }
    // only one page of a posting may press: the background checks and sets the flag in one step (two pages that both
    // read "not pressed yet" a moment apart pressed twice). An older background without it: read again, then set.
    if (!onPosting()) { panel("This page is not this posting any more (the link led somewhere else). I did not press Submit."); autoDone(false, "the link led to another page: not this posting's address"); return; }
    if (NOT_APP_RE.test(pageIs())) { panel("This page is not an application for this posting (closed, or a talent community form). I did not press Submit."); autoDone(false, "not an application page: " + pageIs().slice(0, 80)); return; }
    {
      const stop2 = await send({ type: "store:get", key: "halt" });
      if (!stop2.ok || stop2.data) { autoDone(false, "automatic sending is stopped"); return; }
      // a question the page added during the wait, with a choice of its own
      const pre2 = presetChoices();
      if (pre2.length) { panel(`<b>Not sent yet:</b> the page chose these by itself and I have no answer for them:<br>${pre2.slice(0, 8).map((f) => "• " + esc(f.label)).join("<br>")}`); autoDone(false, `${pre2.length} required choice(s) the page set by itself, with no answer of hers: ${pre2.slice(0, 6).map((f) => f.label.slice(0, 40)).join("; ")}`); return; }
      // S4: the page must be the application itself (her name or email asked), not a posting with a search box and "Apply Now"
      if (!state.steps) {
        const fs = self.__dsRead();
        if (!fs.some((f) => /\b(name|e-?mail)\b/i.test(f.label))) { panel("This page does not look like the application form (no name or email box). I did not press Submit."); autoDone(false, "not the application form: no name or email box on the page"); return; }
      }
      const bad2 = wrongBoxes();
      if (bad2.length) { const text = `${bad2.length} box(es) hold something else than her answer: ${bad2.slice(0, 5).map((x) => `${x.l} = \u27e6${String(x.has).replace(/[\u27e6\u27e7]/g, "")}\u27e7`).join("; ")}`; if (isAuto() && bad2.some((x) => x.put)) await stopAll(text); autoDone(false, "stopped before Submit: " + text); return; }
    }
    // a written question that asks for her own words and stands empty: she writes it, or presses Submit without it
    if (isAuto() && self.__dsRead().some((f) => ownWords(f) && isEmpty(f))) { autoDone(false, "a written question asks for her own words, without AI"); return; }
    if (resumeMissing()) {
      for (const f of self.__dsRead().filter((x) => x.type === "file")) { try { if (await fillOne(f)) break; } catch { /* next */ } }
      if (resumeMissing()) { panel("Your resume is not attached. I did not press Submit."); autoDone(false, "the resume could not be attached"); return; }
    }
    // the resume must really be in its box (a failed download left it empty where the page did not call it required)
    if (state.job.resume) {
      const rb = self.__dsRead().filter((f) => f.type === "file" && /resume|cv/i.test(noAcc(f.label)));
      const holds = (f) => { const e = el(f.key); return !!(e && e.files && e.files.length) || resumeShown(); };
      if (rb.length && !rb.some(holds)) {
        for (const f of rb) { try { if (await fillOne(f)) break; } catch { /* next */ } }
        if (!rb.some(holds)) { panel("The resume could not be attached. I did not press Submit."); autoDone(false, "the resume could not be attached"); return; }
      }
    }
    // and it must be one this code read and found whole, on this page or an earlier page of the same application: with no
    // such file nothing is sent, also where the form never asked for one
    {
      let earlier = ""; try { earlier = sessionStorage.getItem("ds-cv") || ""; } catch { /* private mode */ }
      if (state.resumeBad || (!state.resumeGood && earlier !== state.job.id)) {
        const text = state.resumeBad ? "the resume file is bad: " + state.resumeBad : "no checked resume is attached to this application";
        panel(`${esc(text[0].toUpperCase() + text.slice(1))}. I did not press Submit.`);
        autoDone(false, text);
        return;
      }
    }
    // a Submit that cannot be pressed yet (the site is still checking a box or an upload): wait, never spend the one press on it
    const off = (b) => b.disabled || b.getAttribute("aria-disabled") === "true";
    for (let i = 0; i < 10 && off(btn); i++) await sleep(1000);
    if (off(btn)) { panel("The Submit button is switched off by the site. I did not press it: check the form."); autoDone(false, "Submit is disabled on the page"); return; }
    // the look of twelve seconds ago is not enough: a check that appeared since stops the press
    if (robotCheck()) { panel("The site shows a robot check. I did not press Submit."); autoDone(false, "robot check on the page"); return; }
    const c = await send({ type: "claim", id: state.job.id, auto: isAuto(), pk: postingKey(state.job) });
    let granted = c.ok && c.data ? !!c.data.granted : false;
    if (!c.ok && c.error === "unknown") {
      const now = await send({ type: "store:get", key: flag });
      const set = now.ok && !now.data ? await send({ type: "store:set", key: flag, value: new Date().toISOString() }) : { ok: false };
      granted = !!set.ok;
    } else if (!c.ok) { panel("The extension could not note the press. I did not press Submit."); autoDone(false, "could not write the sent mark"); return; }
    if (!granted) {
      // two pages of one posting both got as far as the press: the second one is refused here, and that it happened
      // at all is a fault to look at before anything else is sent
      // (not a fault of that kind: a tab the clean-up had already given up, or the same posting stored under a second id)
      if (isAuto() && !(c.ok && c.data && (c.data.gone || c.data.twin))) await stopAll("a second page tried to press Submit for " + state.job.id);
      panel("Submit was already pressed for this job in another page. I did not press it again."); autoDone(false, "Submit was already pressed once for this job"); return;
    }
    panel("Everything is filled. <b>Sending...</b>");
    state.beforeText = document.body.innerText || "";
    if (isAuto()) await send({ type: "auto:clicked" }); // before the click: a page that leaves at once would drop it
    state.ownPress = true;
    // the site may have drawn the button anew while the checks ran: press the one that is on the page now
    const live = btn.isConnected ? btn : submitButton();
    if (!live) { autoDone(false, "the Submit button went away before the press"); return; }
    live.click();
  }

  // the page's Submit: a button (or a link styled as one, JazzHR's "SUBMIT APPLICATION") that says so first; a plain
  // submit-type button only as a fallback, never one of a cookie / consent banner ("Dismiss", "Allow", "Reject all")
  function submitButton() {
    const CONSENT = /\b(cookie|cookies|consent|privacy|dismiss|allow|accept|reject|decline|agree|close|got it|ok|okay)\b/i;
    const inBanner = (b) => !!b.closest('[id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [id*="onetrust" i], [aria-label*="cookie" i]');
    const all = [...document.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"], a[id*="submit" i], a.btn, a.button, a[class*="submit" i]')].filter(visible)
      .map((b) => ({ b, t: (b.innerText || b.value || b.getAttribute("aria-label") || "").trim() }));
    // the form's own button, the last one in it; a button in the page header says "Apply" too and only scrolls
    // the application's own form: the one with the resume box, else the one with the most boxes. A contact form in the
    // page footer has boxes and a "Send" too, and "Other open roles ... Apply" stands below many forms.
    const forms = [...document.querySelectorAll("form")].map((f) => ({ f, n: f.querySelectorAll("[data-aa-key]").length, file: !!f.querySelector('input[type="file"]') })).filter((x) => x.n >= 2);
    forms.sort((a, b) => Number(b.file) - Number(a.file) || b.n - a.n);
    // boxes outside every form (an application drawn by script) are the application when there are more of them than in
    // any form, or the resume box is among them: a newsletter form in the footer is then not "the form"
    const loose = [...document.querySelectorAll("[data-aa-key]")].filter((k) => !k.closest("form"));
    const looseApp = loose.length >= 2 && (loose.some((k) => k.type === "file") && !(forms[0] && forms[0].file) || loose.length > (forms[0] ? forms[0].n : 0));
    const home = looseApp ? null : forms[0] ? forms[0].f : null;
    const words = all.filter(({ b, t }) => SUBMIT_RE.test(t) && !inBanner(b));
    const own = home ? words.filter(({ b }) => b.closest("form") === home) : [];
    // no form around the boxes (or its button stands outside it): the first such button after the last box
    const keyed = looseApp ? loose : [...document.querySelectorAll("[data-aa-key]")].filter((k) => !home || home.contains(k));
    const lastBox = keyed[keyed.length - 1];
    const below = lastBox ? words.filter(({ b }) => !!(lastBox.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) && (!b.closest("form") || (!looseApp && b.closest("form") === home))) : [];
    // the form's own single submit button comes before any worded button outside it ("Submit now" in the form, another
    // posting's "Apply" below it); a link to another page is never the application's button
    const subs = home ? all.filter(({ b, t }) => b.matches('button[type="submit"], input[type="submit"], button:not([type])') && b.closest("form") === home && !NEXT_RE.test(t) && !CONSENT.test(t) && !/verif|sign.?in|log.?in|search|subscribe|register|create|sign.?up|code|upload|attach|filter|find/i.test(t) && !inBanner(b)) : [];
    const elsewhere = ({ b }) => { const a = b.closest("a[href]"); if (!a) return false; try { const u = new URL(a.href, location.href); return u.origin + u.pathname !== location.origin + location.pathname; } catch { return false; } };
    const said = own[own.length - 1] || (subs.length === 1 ? subs[0] : null) || below.filter((x) => !elsewhere(x))[0] || (!lastBox && words.length === 1 && !elsewhere(words[0]) ? words[0] : null);
    if (said) return said.b;
    // without the words: only the submit button of the form that holds the boxes, and never one that verifies, signs
    // in or searches (a search form's icon button in the page header was pressed; "Verify email" too)
    const OTHER = /verif|sign.?in|log.?in|search|subscribe|register|create|sign.?up|code|upload|attach|filter|find/i;
    return all.find(({ b, t }) => b.matches('button[type="submit"], input[type="submit"]') && !NEXT_RE.test(t) && !CONSENT.test(t) && !OTHER.test(t) && !inBanner(b) && !!home && b.closest("form") === home)?.b;
  }

  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

  function panel(html) {
    if (window.top !== window) return; // one panel, in the top page
    if (!state.panel) {
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;top:12px;right:12px;z-index:2147483647";
      const root = host.attachShadow({ mode: "open" });
      root.innerHTML = `<style>.b{font:13px system-ui;background:#fff;color:#111;border:2px solid #1f3a6b;border-radius:10px;padding:10px 12px;width:290px;max-height:70vh;overflow:auto;box-shadow:0 4px 16px #0003}.h{font-weight:600;color:#1f3a6b;margin-bottom:4px}button,a{font:12px system-ui;margin:6px 4px 0 0;padding:4px 8px;border:1px solid #1f3a6b;border-radius:6px;background:#eef2fa;color:#1f3a6b;cursor:pointer;text-decoration:none;display:inline-block}</style><div class="b"><div class="h"></div><div class="m"></div><div class="a"></div></div>`;
      document.documentElement.appendChild(host);
      state.panel = root;
      const a = root.querySelector(".a");
      const mk = (label, fn) => { const b = document.createElement("button"); b.textContent = label; b.onclick = fn; a.appendChild(b); };
      mk("Fill", () => fill(true));
      if (state.job && state.job.resume) mk("View resume", () => view(state.job.resume));
      if (state.job && state.job.cover) mk("View cover letter", () => view(state.job.cover));
      mk("Close", () => host.remove());
    }
    state.panel.querySelector(".h").textContent = state.job ? `Daily Sync · ${state.job.company}` : "Daily Sync";
    state.panel.querySelector(".m").innerHTML = html;
  }

  // opens the PDF in a new tab (Chrome's viewer), nothing is downloaded
  // in a page of the extension's own: a tab opened from here stayed blank (Oracle, BambooHR 2026-12-26: Chrome does not
  // let this code's file address open in another tab), which looked like an empty resume
  async function view(path) {
    const v = await send({ type: "view", path });
    if (v.ok) return;
    const r = await send({ type: "file", path }); // an older background: saved as a file instead
    if (!r.ok) { panel(`The file could not be read: ${esc(r.error)}`); return; }
    const a = document.createElement("a");
    a.href = "data:application/pdf;base64," + r.data;
    a.download = path.split("/").pop();
    a.click();
  }

  // New boxes appear later on many sites (after Apply, on the next step, when an upload box opens): fill those too
  function watchNew() {
    if (state.observing || !state.job) return;
    state.observing = true;
    let t = null;
    const later = () => {
      if (t) return;
      t = setTimeout(async () => {
        t = null;
        if (!state.job) return;          // judged "another posting now": nothing more is filled on this page
        // a page she went back to (Back on Workday): left alone, no refill, no box filled, no step pressed by itself
        if (state.job && (isWorkday() || state.steps) && wentBack()) { state.noStep = true; state.stepAt = stepMark(); state.fields = []; return; }
        // a new page of a form with several pages (she pressed Next herself): fill it whole; never after Submit
        if (state.job && (isWorkday() || state.steps) && state.fields.length && stepMoved() && !state.filling && !state.beforeText && (state.refillPages = (state.refillPages || 0) + 1) <= 20) { state.settled = false; state.tried = {}; fill(); return; }
        // every box not tried yet, whoever read (and numbered) it first: another reader of the page may have got
        // there before this one, and "has no number yet" then missed the new boxes
        const fields = self.__dsRead();
        state.fields = fields;
        let any = false;
        const put = new Set();
        for (const f of fields) {
          if (state.tried[f.key + f.label]) continue;
          state.tried[f.key + f.label] = true;
          try { if (await fillOne(f)) { any = true; put.add(f.label); noteFilled(f); } } catch { /* skip field */ }
        }
        if (any) { await sleep(500); state.fields = self.__dsRead(); await refillLists(state.fields, put); showLeft(self.__dsRead()); }
      }, 1500);
    };
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
    later(); // boxes that appeared while the first fill was still running
  }

  // What she types is saved a few seconds later (not only on Submit), so it is never lost and is reused next time
  // which boxes she herself touched (real key presses and clicks only)
  const touchedKeys = new Set();
  // and by element: a page drawn again has no numbers yet when she clicks it (the reader numbers it a little later)
  const touchedEls = new WeakSet();
  const CONTROL = 'input, select, textarea, [role="radio"], [role="checkbox"], [role="switch"], [role="combobox"], button[aria-pressed], button[aria-checked], button[aria-haspopup]';
  let lastKey = "";
  const keyOf = (t) => { const k = t && t.closest && t.closest("[data-aa-key]"); return k ? k.getAttribute("data-aa-key") : ""; };
  let lastEl = null;
  document.addEventListener("focusin", (ev) => { const k = keyOf(ev.target); if (k) lastKey = k; const c = ev.target && ev.target.closest && ev.target.closest(CONTROL); if (c) lastEl = c; }, true);
  // only a real change counts: Tab passing through a box, or a click into it, leaves the page's own value there
  // a page's own script click on a tick or radio is followed by trusted "input" and "change" events: those count
  // only right after a real press of hers (mouse, finger or key)
  let lastHand = 0;
  const handEls = new WeakSet(); // a list she opened herself may be changed many seconds later
  for (const type of ["pointerdown", "mousedown", "touchstart", "keydown"]) document.addEventListener(type, (ev) => { if (ev.isTrusted) { lastHand = Date.now(); if (ev.target && ev.target.tagName === "SELECT") handEls.add(ev.target); } }, true);
  const touchedLabels = new Set();
  for (const type of ["input", "change", "click"]) {
    document.addEventListener(type, (ev) => {
      if (!ev.isTrusted) return;
      if (Date.now() - lastHand > 3000 && !(ev.target && handEls.has(ev.target))) return;
      const opt = type === "click" && ev.target && ev.target.closest && !!ev.target.closest(OPTION);
      const tick = type === "click" && ev.target && ev.target.closest && !!ev.target.closest('input[type="radio"], input[type="checkbox"], [role="radio"], [role="checkbox"], [role="switch"], button[aria-pressed], button[aria-checked]');
      const lab0 = type === "click" && ev.target && ev.target.closest && ev.target.closest("label");
      if (type === "click" && !opt && !tick && !lab0) return;
      const k = keyOf(ev.target) || (opt ? lastKey : "");
      if (k) touchedKeys.add(k);
      const c = ev.target && ev.target.closest && ev.target.closest(CONTROL);
      if (c) touchedEls.add(c);
      if (opt && lastEl) touchedEls.add(lastEl);
      // a label or a styled box around a hidden radio / tick box
      const lab = ev.target && ev.target.closest && ev.target.closest("label");
      const inner = lab && (lab.control || lab.querySelector("input"));
      if (inner && inner.getAttribute && inner.getAttribute("data-aa-key")) touchedKeys.add(inner.getAttribute("data-aa-key"));
      if (inner) touchedEls.add(inner);
      // and by the question's words: a page that draws the question again gives it new boxes and new numbers
      let ks = [k, inner && inner.getAttribute ? inner.getAttribute("data-aa-key") : ""].filter(Boolean);
      let known = state.fields || [];
      // (boxes drawn a moment ago have no number yet: read the page now, so this touch has its question's words)
      if (!ks.length && (c || inner) && self.__dsRead) { try { known = self.__dsRead(); ks = [keyOf(ev.target), inner && inner.getAttribute ? inner.getAttribute("data-aa-key") : "", c && c.getAttribute ? c.getAttribute("data-aa-key") : ""].filter(Boolean); } catch { /* the reader is not ready */ } }
      for (const f of known) if (ks.includes(f.key) || (f.optionKeys && Object.values(f.optionKeys).some((x) => ks.includes(x)))) touchedLabels.add(key(f.label));
    }, true);
  }
  const byEl = (k) => { const e = k && el(k); return !!e && (touchedEls.has(e) || (!!e.closest && !!e.closest(CONTROL) && touchedEls.has(e.closest(CONTROL)))); };
  const touched = (f) => touchedKeys.has(f.key) || byEl(f.key) || (!!f.label && touchedLabels.has(key(f.label))) || (!!f.optionKeys && Object.values(f.optionKeys).some((k) => touchedKeys.has(k) || byEl(k)));

  function watchTyping() {
    if (state.typing) return;
    state.typing = true;
    let t = null;
    const later = () => { clearTimeout(t); t = setTimeout(saveTyped, 6000); };
    document.addEventListener("change", later, true);
    document.addEventListener("focusout", later, true);
  }

  // job-specific values are never learned (a link to this posting, the page's own address)
  const JOBLINK = /link to (this )?(job|posting|position)|job (link|url)|posting (link|url)|requisition/i;
  function learnable(f, v) {
    if (JOBLINK.test(f.label)) return false;
    try { if (/^https?:/.test(v) && new URL(v).host === location.host) return false; } catch { /* not a url */ }
    return true;
  }
  // her rewrite of a drafted written answer: kept as a voice example for future drafts, not as a fixed answer
  function markDrafted(list) {
    for (const a of list) {
      const it = state.job && state.job.items.find((i) => key(i.label) === a.key);
      if (it && it.drafted) a.drafted = true;
    }
    return list;
  }
  function dedupe(list) {
    const n = {};
    for (const a of list) n[a.key] = (n[a.key] || 0) + 1;
    return list.filter((a) => n[a.key] === 1); // same question text with different boxes: ambiguous, not learned
  }
  async function remember(answers) {
    const r = await send({ type: "store:get", key: "bank" });
    if (!r.ok) return;
    const bank = r.data || {};
    const facts = answers.filter((a) => !a.drafted && a.value.length <= 150 && !NEVER.test(a.label));
    if (!facts.length) return;
    for (const a of facts) bank[a.key] = a.value;
    await send({ type: "store:set", key: "bank", value: bank });
    for (const a of facts) state.data.bank[a.key] = a.value;
  }

  function typedAnswers() {
    const out = [];
    for (const f of self.__dsRead()) {
      if (f.type === "file" || SECRET.test(f.label) || pwBox(f)) continue; // the engine decides what is learned
      // only what she herself typed or chose: a value the page put there (a list without an empty line) is not hers
      if (!touched(f)) continue;
      const v = valueOf(f);
      if (!v || v.length > 1500) continue;
      const k = key(f.label);
      if (state.filled[k] === v || state.saved[k] === v) continue; // ours unchanged, or already saved
      if (!learnable(f, v)) continue;
      out.push({ label: f.label, key: k, value: v });
    }
    // what the helper would throw away on arrival never leaves her browser: a private topic (health, record, pay,
    // age, origin ...) in any form, and a short answer of a kind that is never kept for later forms
    const unsafe = (l) => { try { return !!self.__dsPrivate && self.__dsPrivate(l); } catch { return true; } };
    const never = (l) => { try { return !!self.__dsNeverLearn && self.__dsNeverLearn(l); } catch { return true; } };
    return markDrafted(dedupe(out)).filter((a) => !unsafe(a.label) && (a.drafted || a.value.trim().length > 150 || !never(a.label)));
  }

  async function saveTyped() {
    if (state.learnSent) return;
    const answers = typedAnswers();
    if (!answers.length) return;
    for (const a of answers) state.saved[a.key] = a.value;
    const r = await send({ type: "inbox", body: { job: state.job ? state.job.id : "", url: location.href, submittedAt: new Date().toISOString(), sent: false, answers } });
    if (r.ok) { remember(answers); note(`Saved ${answers.length} new answer(s): next time similar questions are filled for you.`); }
    else for (const a of answers) delete state.saved[a.key];
  }

  function note(text) {
    if (!state.panel) return;
    let n = state.panel.querySelector(".n");
    if (!n) { n = document.createElement("div"); n.className = "n"; n.style.cssText = "margin-top:6px;color:#1b6b2f"; state.panel.querySelector(".b").insertBefore(n, state.panel.querySelector(".a")); }
    n.textContent = text;
  }

  // a sign-in or account form: a password box she can see in the same form (a hidden sign-in dialog elsewhere in
  // the page is not one, and must not make a real Submit go unseen)
  const pwNear = (b) => { const f = (b && b.closest && b.closest("form")) || null; return !!f && [...f.querySelectorAll('input[type="password"]')].some(visible); };
  // Submit pressed: remember what she typed (and, once the page confirms, that it was sent)
  function watchSubmit() {
    if (state.watching) return;
    state.watching = true;
    document.addEventListener("click", (ev) => {
      const b = ev.target && ev.target.closest && ev.target.closest('button, input[type="submit"], [role="button"], a');
      if (!b) return;
      const t = (b.innerText || b.value || b.getAttribute("aria-label") || "").trim();
      if (CODE_VERIFY.test(t) && codeAsk()) return; // takes an emailed code: a step, not the application's Submit
      // the form's own send button: its words say so, or a real submit button that is not "Next" / "Save"
      if (SUBMIT_RE.test(t) || (b.matches('button[type="submit"], input[type="submit"]') && !NEXT_RE.test(t))) {
        state.beforeText = document.body.innerText || "";
        // her own press on a complete form counts as the one press of this posting, confirmed or not: the automatic
        // sender must not press again where the page never said "thank you" (CareerPlug, Workable 2026-12-24)
        // only the application's own Submit counts ("Log in", "Verify", "Search" are submit buttons too)
        // the form's own Submit only: an "Apply" button in the page header that scrolls to the form is not a send
        const real = state.ownPress || (b === submitButton() && !(b.disabled || b.getAttribute("aria-disabled") === "true") && !pwNear(b) && onPosting());
        if (!real) return;
        try { if (ev.isTrusted && state.job && state.fields.length >= 2 && !self.__dsRead().some((f) => f.required && isEmpty(f))) send({ type: "claim", id: state.job.id, own: true, pk: postingKey(state.job) }); } catch { /* never in the way */ }
        markPending();
        onSubmit();
      }
    }, true);
    // Enter in a box sends the form without a click
    document.addEventListener("submit", (ev) => {
      const t = ((ev.submitter && (ev.submitter.innerText || ev.submitter.value)) || "").trim();
      if (ev.submitter && NEXT_RE.test(t) && !SUBMIT_RE.test(t)) return;
      if (state.ownPress) { markPending(); onSubmit(); return; }
      if (pwNear(ev.target) || !onPosting() || (ev.submitter && !SUBMIT_RE.test(t) && ev.submitter !== submitButton())) return;
      state.beforeText = state.beforeText || document.body.innerText || "";
      markPending();
      onSubmit();
    }, true);
  }

  function robotCheck() {
    const shown = (f) => { const r = f.getBoundingClientRect(); return getComputedStyle(f).visibility !== "hidden" && r.width > 100 && r.height > 40; };
    // a box she ticks counts only while it is not passed yet: its own hidden answer field (in the same widget) is
    // filled once it is; no answer field found = not passed
    const passed = (f, sel) => { let b = f.parentElement; for (let i = 0; b && i < 4; i++, b = b.parentElement) { const x = b.querySelector(sel); if (x) return !!(x.value || "").trim(); } return false; };
    // a picture code, or another maker's check: any shown box or frame that says so
    const KNOWN = /recaptcha|hcaptcha\.com|challenges\.cloudflare\.com/;
    const typed = [...document.querySelectorAll("input:not([type=hidden]), textarea")].some((x) => visible(x) && !(state.panel && state.panel.host.contains(x))
      && /captcha|security code|characters? (you see|shown|displayed|in the (picture|image|box))|text (in|from) the (picture|image)|code (shown|displayed|in the (picture|image))|not a robot/i.test(`${x.name || ""} ${x.id || ""} ${x.placeholder || ""} ${x.getAttribute("aria-label") || ""} ${(x.labels && x.labels[0] && x.labels[0].innerText) || ""}`));
    const pic = [...document.querySelectorAll("img, canvas")].some((x) => visible(x) && /captcha/i.test(`${x.id || ""} ${typeof x.className === "string" ? x.className : ""} ${x.getAttribute("alt") || ""} ${x.getAttribute("src") || ""}`));
    const other = [...document.querySelectorAll("iframe")].some((f) => shown(f) && !KNOWN.test(f.src || "") && /captcha|arkoselabs|funcaptcha|geetest|datadome|perimeterx|px-captcha|challenge|human/i.test(`${f.src || ""} ${f.title || ""} ${f.id || ""} ${typeof f.className === "string" ? f.className : ""}`));
    const words = [...document.querySelectorAll("[class*='captcha' i], [id*='captcha' i], [class*='challenge' i]")].some((x) => visible(x) && !x.querySelector("iframe") && x.getBoundingClientRect().height > 30 && /verify (that )?you are (a )?human|not a robot|press and hold|slide to|select all (images|squares)/i.test(x.innerText || ""));
    if (typed || pic || other || words) return true;
    // a widget whose own answer field is still empty, wherever its frame is drawn (Turnstile keeps it in a closed
    // shadow root; Friendly Captcha has no frame at all and says ".UNSTARTED" until it was run)
    const big = (x) => { const r = x.getBoundingClientRect(); return r.width > 60 && r.height > 30 && getComputedStyle(x).visibility !== "hidden"; };
    const unsolved = (box, field, open) => [...document.querySelectorAll(box)].some((w) => big(w) && (() => { const a = (w.closest("form") || document).querySelector(field); const v = a ? (a.value || "").trim() : ""; return !v || open.test(v); })());
    if (unsolved(".cf-turnstile, [data-sitekey][class*='turnstile' i]", 'input[name="cf-turnstile-response"]', /^$/)
      || unsolved(".frc-captcha", 'input[name="frc-captcha-solution"], input[name="frc-captcha-response"]', /^\./)
      || unsolved(".g-recaptcha:not([data-size='invisible'])", 'textarea[name="g-recaptcha-response"]', /^$/)
      || unsolved(".h-captcha:not([data-size='invisible'])", 'textarea[name="h-captcha-response"]', /^$/)) return true;
    return [...document.querySelectorAll("iframe")].some((f) => {
      const src = f.src || "";
      if (!shown(f) || /invisible/.test(src)) return false;
      // the picture challenge
      if (/recaptcha\/(api2|enterprise)\/bframe|hcaptcha\.com.*challenge/.test(src) && f.getBoundingClientRect().height > 100) return true;
      // "I'm not a robot", Cloudflare (Turnstile or its full-page check), hCaptcha boxes
      if (/recaptcha\/(api2|enterprise)\/anchor/.test(src)) return !passed(f, 'textarea[name="g-recaptcha-response"]');
      if (/challenges\.cloudflare\.com/.test(src)) return !passed(f, 'input[name="cf-turnstile-response"]');
      if (/hcaptcha\.com\/.*frame=checkbox/.test(src)) return !passed(f, 'textarea[name="h-captcha-response"]');
      return false;
    });
  }



  // many sites load a new "thank you" page after Submit, which stops this script before it can report:
  // the next page (same site, same tab) finishes the report
  // Submit was pressed in this tab: kept by the background per tab, never in the page's own storage (a page shares
  // that storage and could write "a send is pending" itself)
  function markPending() {
    if (!state.job) return;
    send({ type: "pending:set", body: { job: state.job.id, at: Date.now(), url: location.href, framed: window.top !== window, origin: location.hostname, said: phrases(state.beforeText || document.body.innerText || "") } });
  }
  function clearPending() { send({ type: "pending:clear" }); }
  // Only the first two pages after the press, within 5 minutes, can confirm it: a later page of the site that lists
  // old applications ("Application received") is not a confirmation of this one.
  async function pendingHere() {
    const r = await send({ type: "pending?" });
    return (r.ok && r.data) || null;
  }
  async function checkPending() {
    const p = await pendingHere();
    if (!p) return;
    // only a page of the site the press was made on can confirm it: a mailbox or another company's page opened in the
    // same tab ("Thank you for applying to ...") is not this application's answer
    if (window.top === window && !p.framed) {
      const site = (h) => String(h || "").toLowerCase().split(".").slice(-2).join(".");
      let from = "";
      try { from = new URL(p.url).hostname; } catch { /* no address kept */ }
      if (from && site(from) !== site(location.hostname)) { clearPending(); return; }
      // ... and only that posting's own page, or the page that the press itself led to: the thank-you page of
      // another posting she applied to in the same tab is not this one's
      const at = (u) => { try { const x = new URL(u); return x.origin + x.pathname.replace(/\/+$/, ""); } catch { return ""; } };
      const led = !!document.referrer && at(document.referrer) === at(p.url);
      if (!(samePosting(p.url) || at(location.href) === at(p.url) || led)) return;
    }
    // a frame may confirm only when the press was made in a frame of this tab (the form sat in it); the page that
    // holds the application's boxes and a Submit button is still the form, whatever its text says
    // ... and only the frame that pressed, or its own site (an advert frame saying "thank you for applying" is not it)
    if (window.top !== window && (!p.framed || (p.origin && String(p.origin).toLowerCase().split(".").slice(-2).join(".") !== location.hostname.toLowerCase().split(".").slice(-2).join(".")))) return;
    const au = await send({ type: "auto?" });
    const auto = isAuto() || !!(au.ok && au.data);
    for (let i = 0; i < 10; i++) {
      const text = document.body.innerText || "";
      let form = false;
      try { form = typeof self.__dsRead === "function" && self.__dsRead().length >= 2 && !!submitButton(); } catch { /* not readable */ }
      if (!form && confirms(text, p.said)) {
        const r = await send({ type: "inbox", body: { job: p.job, url: p.url, submittedAt: new Date().toISOString(), sent: true, auto, answers: [] } });
        clearPending();
        if (r.ok && auto) send({ type: "auto:done", sent: true, why: "" });
        state.confirmed = true;
        if (window.top === window) { state.job = state.job || { id: p.job, company: "" }; panel(r.ok ? "Sent. Saved as applied." : `Could not save: ${esc(r.error)}`); }
        return;
      }
      await sleep(1000);
    }
  }

  async function onSubmit() {
    if (state.learnSent) return;
    // the click and the form's submit event both land here (a moment apart); a later press (she fixed an error and
    // pressed again) starts the watch afresh instead of being dropped
    if (state.submitting) { if (Date.now() - (state.pressAt || 0) > 3000) { state.pressAt = Date.now(); state.again = (state.again || 0) + 1; } return; }
    state.submitting = true;
    state.pressAt = Date.now();
    try { await submitted(); } finally { state.submitting = false; }
  }

  // What stands in every box at the moment Submit is pressed, kept in this Chrome only (never sent to GitHub): a
  // wrong answer can then be found afterwards. No passwords or the like, no file contents.
  function record() {
    if (!state.job) return;
    try {
      const boxes = [];
      for (const f of self.__dsRead()) {
        if (SECRET.test(f.label) || pwBox(f)) continue;
        const e = el(f.key);
        const v = f.type === "file" ? [...((e && e.files) || [])].map((x) => x.name).join(", ") : f.type === "checkbox" && !f.optionKeys ? (on(e) ? "ticked" : "") : valueOf(f);
        boxes.push({ l: f.label.slice(0, 160), t: f.type, v: String(v || "").slice(0, 400) });
      }
      if (boxes.length) send({ type: "store:set", key: "fill:" + state.job.id, value: { at: new Date().toISOString(), url: location.href.split("#")[0].slice(0, 300), auto: isAuto(), boxes } });
    } catch { /* never in the way of the send */ }
  }

  async function submitted() {
    record();
    const answers = typedAnswers(); // what she typed or changed and was not saved while typing yet
    if (answers.length) remember(answers);
    for (const a of answers) state.saved[a.key] = a.value;
    const startUrl = location.href;
    // sent only when the page now says so and did not say it before the click (a posting can contain such words)
    let said = phrases(state.beforeText || "");
    let sent = false;
    let told = false;
    let extra = 0;
    let saved = false;
    // some sites take long to answer (CareerPlug 2026-12-24: the company's mail came, the page was never seen to
    // confirm in 15 s): an automatic window waits its whole time, her own press one minute
    const limit = isAuto() ? 270 : 60;
    let presses = state.again || 0;
    for (let i = 0; i < limit && !sent; i++) {
      await sleep(1000);
      if ((state.again || 0) !== presses) { presses = state.again; i = 0; said = phrases(state.beforeText || ""); markPending(); } // she pressed again: a fresh minute
      const text = document.body.innerText || "";
      sent = confirms(text, said);
      if (sent) {
        // "enter the code below to make sure your application is received", with the form still asking: not sent yet
        let asking = false;
        try { asking = !!submitButton() && self.__dsRead().some((f) => f.required && isEmpty(f)); } catch { /* not readable */ }
        if (asking) sent = false;
      }
      // what she typed is saved after 15 s whatever the page does later
      if (!sent && i === 14 && answers.length && !saved) { saved = true; const w = await send({ type: "inbox", body: { job: state.job ? state.job.id : "", url: startUrl, submittedAt: new Date().toISOString(), sent: false, auto: false, answers } }); panel(w.ok ? `Learned ${answers.length} answer(s). Not sent yet (no confirmation seen).` : `Could not save: ${esc(w.error)}`); }
      // the site wants a code from her mail before it takes the application: time for that, not a missing answer
      if (!sent && codeAsk() && extra++ < 240) i = Math.min(i, 10);
      else if (!sent && robotCheck()) {
        if (!told) { panel("The site wants a robot check: pick the pictures and press Verify. I will finish after that."); told = true; }
        if (extra++ < 180) i = Math.min(i, 10); // keep waiting (up to ~3 min) while she solves it
      }
    }
    // the page stayed and never confirmed: a later page of this site must not be taken for the confirmation
    if (!sent && location.href === startUrl) clearPending();
    if (!sent && saved) return;
    if (!sent && !answers.length) {
      // a new page may still confirm it (ds-pending); Gönder will not press Submit again for this job
      panel("I did not see a confirmation yet. If the page shows an error, fix it and press Submit yourself; otherwise check your email.");
      return;
    }
    state.learnSent = sent;
    const r = await send({ type: "inbox", body: { job: state.job ? state.job.id : "", url: startUrl, submittedAt: new Date().toISOString(), sent, auto: sent && isAuto(), answers: saved ? [] : answers } });
    if (sent) clearPending();
    if (sent && r.ok) autoDone(true);
    panel(r.ok ? (sent ? "Sent. Saved as applied" + (answers.length ? ` and learned ${answers.length} new answer(s).` : ".") : `Learned ${answers.length} answer(s). Not sent yet (no confirmation seen).`) : `Could not save: ${esc(r.error)}`);
  }

  async function start(force) {
    const r = await send({ type: "queue", force: !!force });
    if (!r.ok) { if (force) panel(`Not connected: ${esc(r.error)}. Open the extension options.`); return; }
    state.data = r.data;
    const local = await send({ type: "store:get", key: "bank" });
    if (local.ok && local.data) state.data.bank = { ...(state.data.bank || {}), ...local.data };
    state.job = findJob(r.data);
    // a page this tab reached, or that a tab of the extension opened, from a posting: if its address does not name the
    // posting, nothing is filled by itself, but the panel says which resume is ready (it used to say nothing at all)
    let from = "";
    if (window.top === window && !state.job) {
      const o = await send({ type: "from?" });
      const j = o.ok && o.data ? r.data.jobs.find((x) => x.id === o.data) : null;
      if (j && (sameSite(j.url) || ATS_HOST.test(location.hostname))) { state.job = j; if (!onPosting()) from = j.id; }
    }
    // a frame never names its own posting (any site could frame a page tagged #ds=...): it takes the tab's posting
    // from the page around it, below
    if (window.top !== window) { state.job = null; state.autoSend = false; }
    // a tab the automatic sender opened stays one on every site and frame it shows (this page's own note is per site)
    const au = await send({ type: "auto?" });
    const vo = await send({ type: "vouch?" });
    state.vouched = vo.ok && vo.data ? vo.data : "";
    if (au.ok && au.data) { try { sessionStorage.setItem("ds-auto", "1"); if (au.data.probe && !au.data.clicked) sessionStorage.setItem("ds-probe", "1"); } catch { /* private mode */ } }
    // embedded forms (iframes) belong to the job the top page found; "" clears what an earlier page in this tab set
    // third part: where the form is. "?" not known yet, "t" in this page itself (no frame may take the job),
    // "f" not in this page (the application's own frame may take it)
    if (state.autoSend) state.sendAsked = true;
    if (window.top === window) send({ type: "tabjob", id: state.job && onPosting() ? state.job.id + "\n" + (state.autoSend ? "1" : "") + "\n" + (state.formAt || "?") : "" });
    // a site that swaps postings without loading a new page (and frames its form): the tab's note must follow the
    // address, or the next posting's form is filled and sent as this one
    if (window.top === window && !state.urlWatch) {
      state.urlWatch = true;
      let last = safeHref();
      setInterval(() => {
        const now = safeHref();
        if (now === last) return;
        last = now;
        if (state.job && !onPosting()) {
          state.autoSend = false;
          try { sessionStorage.removeItem("ds-send"); sessionStorage.removeItem("ds-job"); } catch { /* private mode */ }
          send({ type: "tabjob", id: "" });
          state.job = null;
          panel("This page is another posting now. I stopped filling.");
        }
      }, 1000);
    }
    if (window.top !== window && !state.frameWatch) {
      state.frameWatch = true;
      setInterval(async () => {
        if (!state.job) return;
        const t = await send({ type: "tabjob?" });
        if (!t.ok) return;
        state.frameOk = !!t.data && String(t.data).split("\n")[0] === state.job.id && String(t.data).split("\n")[2] !== "t";
        if (!state.frameOk && String(t.data || "").split("\n")[2] === "t") state.job = null;
        if (!state.frameOk) state.autoSend = false;
      }, 2000);
    }
    if (window.top !== window && !state.job) {
      await sleep(1500); // let the top page write this page's job first (never trust what an earlier page left)
      // a frame takes the tab's posting only once the page around it has said that the form is not its own
      for (let i = 0; i < 30 && !state.job; i++) {
        const t = await send({ type: "tabjob?" });
        if (t.ok && t.data) {
          const [id, go, where] = String(t.data).split("\n");
          if (where === "t") break;
          if (where === "f") {
            state.job = r.data.jobs.find((j) => j.id === id) || null;
            if (go === "1" && state.job) state.autoSend = true;
            if (!state.job) break;
          }
        }
        if (!state.job) await sleep(1000);
      }
    }
    if (state.confirmed && !force) return; // this page is the thank-you page of a send: nothing to fill, the panel says "Sent"
    if (from && !force) {
      const n = self.__dsRead();
      if (n.length < 2 && !n.some((f) => f.type === "file")) { state.job = null; return; }
      panel(`You came here from <b>${esc(state.job.title || "")}</b> at ${esc(state.job.company || "")}. If this is its form, press <b>Fill</b>: its resume is ready.`);
      return;
    }
    // a tagged link that the site led to another posting: that posting does not get this one's answers and resume
    if (state.job && window.top === window && !force && /[#&]ds=/.test(location.hash) && !onPosting()) {
      panel("This link led to a different page than the posting it was made for. I did not fill it. If it is the right form, press <b>Fill</b>.");
      autoDone(false, "the link led to another page than this posting");
      return;
    }
    if (state.job) watchCode();
    if (state.job || force) {
      if (window.top === window && !state.confirmed) panel(state.job ? "Filling..." : "Filling from your saved answers...");
      fill(!!force);
    }
  }

  window.__dsFillNow = () => start(true); // toolbar button (the page code may run as a user script: no onMessage there)
  if (chrome.runtime.onMessage) chrome.runtime.onMessage.addListener((m) => { if (m.type === "fill-now") start(true); });
  // the thank-you page of a send is looked at first: it must not be filled or have its "Sent" note overwritten
  checkPending().catch(() => { /* no pending press */ }).then(() => start(false));
})();
