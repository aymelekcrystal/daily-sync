// Generated from engine/forms/dom.ts and engine/forms/answers.ts by scripts/build-extension.ts. Do not edit.
self.__dsRead = function () { var __name = function (f) { return f; }; return (function readInPage(){const out=[];let n=0;const clean=__name(t=>(t??"").replace(/\s+/g," ").trim(),"clean");const HIDDEN_TEXT="svg,style,script,noscript,template";const txt=__name(n2=>{if(!n2)return"";if(!n2.querySelector(HIDDEN_TEXT))return clean(n2.textContent);const c=n2.cloneNode(true);c.querySelectorAll(HIDDEN_TEXT).forEach(x=>x.remove());return clean(c.textContent)},"txt");const visible=__name(el=>{const s=getComputedStyle(el);const r=el.getBoundingClientRect();return s.display!=="none"&&s.visibility!=="hidden"&&(r.width>0||r.height>0)},"visible");const byIds=__name(ids=>clean((ids??"").split(/\s+/).map(id=>txt(document.getElementById(id))).join(" ")),"byIds");const without=__name((label,el)=>{el.setAttribute("data-aa-self","");const c=label.cloneNode(true);el.removeAttribute("data-aa-self");let top=c.querySelector("[data-aa-self]");while(top&&top.parentElement!==c)top=top.parentElement;top?.remove();if(txt(c))return txt(c);const d=label.cloneNode(true);d.querySelectorAll("input,select,textarea,option,ul,[role=listbox],.application-field,[class*=dropdown],[class*=single-value],[class*=placeholder]").forEach(x=>x.remove());return txt(d)},"without");const labelOf=__name(el=>{const id=el.id;if(id){const l=document.querySelector(`label[for="${CSS.escape(id)}"]`);if(l&&l.contains(el)&&without(l,el))return without(l,el);if(l&&!l.contains(el)&&txt(l))return txt(l)}const lb=byIds(el.getAttribute("aria-labelledby"));if(lb)return lb;const al=clean(el.getAttribute("aria-label"));if(al&&/^(month|day|year|mm|dd|yyyy)$/i.test(al)){const q=precedingText(el);return q?`${q} - ${al.toLowerCase()}`:al}if(al&&!/^(select|search|choose|please select|select an option|select one)\W*$/i.test(al))return al;const wrap=el.closest("label");if(wrap){const t=without(wrap,el);if(t)return t}if(el.type==="checkbox"&&el.parentElement&&el.parentElement.querySelectorAll("input,select,textarea").length===1){const own=txt(el.parentElement);if(own&&own.length<300)return own}const ph=clean(el.getAttribute("placeholder"));const genericPh=!ph||/^(type|enter|select|search|start typing|your (answer|response)|choose|\.\.\.)/i.test(ph);if(!genericPh&&el.closest("fieldset, [class*=address], [class*=Address]"))return ph;const near=nearbyLabel(el)||(genericPh?precedingText(el):"");if(near)return near;return ph||clean(el.getAttribute("name"))},"labelOf");const nearbyLabel=__name(el=>{let p=el.parentElement;for(let i=0;p&&i<5;i++,p=p.parentElement){const cands=Array.from(p.querySelectorAll('label, legend, [class*="label"], [class*="question-title"], [class*="Label"], h3, h4')).reverse();for(const cand of cands){if(cand.contains(el)||cand.querySelector("input,select,textarea"))continue;if(cand.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_PRECEDING)continue;const t=txt(cand);if(t&&t.length<400)return t}if(p.querySelectorAll("input:not([type=hidden]),select,textarea").length>6)break}return""},"nearbyLabel");const precedingText=__name(el=>{let q=el;for(let i=0;q&&i<7;i++,q=q.parentElement){const prev=q.previousElementSibling;if(prev&&!prev.querySelector("input,select,textarea,[role=combobox],button")){const t=txt(prev);if(t&&t.length>2&&t.length<400)return t}if(q.parentElement&&q.parentElement.querySelectorAll("input:not([type=hidden]),select,textarea,[role=combobox]").length>3)break}return""},"precedingText");const groupLabel=__name(el=>{const fs=el.closest("fieldset");const lg=fs?.querySelector("legend");if(lg&&txt(lg))return txt(lg);const g=el.closest('[role="radiogroup"],[role="group"]');if(g){const t=byIds(g.getAttribute("aria-labelledby"))||clean(g.getAttribute("aria-label"));if(t)return t}const near=nearbyLabel(el);if(near)return near;let p=el.parentElement;for(let i=0;p&&i<5;i++,p=p.parentElement){const cand=p.querySelector(":scope > label, :scope > legend, :scope > p, :scope > span, :scope > div > label");if(cand&&!cand.contains(el)&&!cand.querySelector("input")&&txt(cand))return txt(cand)}return clean(el.getAttribute("name"))},"groupLabel");const reqClass=__name(el=>{const l=el.id&&document.querySelector(`label[for="${CSS.escape(el.id)}"]`)||el.closest('[class*="fieldEntry"],[class*="field-entry"]')?.querySelector("label");return!!l&&/(^|[\s_-])required/i.test(l.className||"")},"reqClass");const isReq=__name((el,label)=>el.required||el.getAttribute("aria-required")==="true"||/[*✱]|\(required\)/i.test(label)||/[a-z)]\s+Required$/.test(label)||reqClass(el),"isReq");const tag=__name(el=>{const k=`f${n++}`;el.setAttribute("data-aa-key",k);return k},"tag");const strip=__name(l=>l.split(" | ")[0].replace(/\s+(choose|select|upload|attach) (a )?file\b/i,"").replace(/[*✱]/g," ").replace(/\(required\)/gi," ").replace(/\s+/g," ").trim().replace(/([a-z)])\s+Required$/,"$1").replace(/\s*:$/,""),"strip");const sharedQuestion=__name(el=>{if(el.type!=="checkbox")return void 0;const holder=el.closest("[aria-labelledby]");const ids=(holder?.getAttribute("aria-labelledby")??"").split(/\s+/).filter(Boolean);return ids.length>=2&&document.getElementById(ids[0])&&!holder.contains(document.getElementById(ids[0]))?`lb:${ids[0]}`:void 0},"sharedQuestion");const yesNo=Array.from(document.querySelectorAll('[class*="yesno"], [class*="yes-no"], [class*="YesNo"]')).filter(c=>c.querySelectorAll("button[aria-pressed]").length>=2&&visible(c)&&!c.parentElement?.closest('[class*="yesno"], [class*="yes-no"], [class*="YesNo"]'));for(const c of yesNo){c.setAttribute("data-aa-skip","");const entry=c.closest('[class*="fieldEntry"],[class*="field-entry"]')??c.parentElement;const lab=entry.querySelector("label");const label=txt(lab)||nearbyLabel(c);const optionKeys={};for(const b of Array.from(c.querySelectorAll("button[aria-pressed]")))optionKeys[txt(b)]=tag(b);const req=/[*✱]/.test(label)||!!lab&&/(^|[\s_-])required/i.test(lab.className||"");out.push({key:optionKeys[Object.keys(optionKeys)[0]],label:strip(label),type:"radio",required:req,options:Object.keys(optionKeys),optionKeys})}const groups=new Map;const els=Array.from(document.querySelectorAll("input, textarea, select, [role=combobox]"));for(const el of els){if(el.closest("[data-aa-skip]"))continue;const ident=[el.getAttribute("name"),el.id,el.getAttribute("data-automation-id")].join(" ").toLowerCase();if(/honey|beecatcher|bot.?trap|hp_|_hp\b/.test(ident))continue;const t=(el.getAttribute("type")??"").toLowerCase();if(el.tagName==="INPUT"&&["hidden","submit","button","image","reset","search"].includes(t))continue;if(el.tagName==="INPUT"&&(t==="radio"||t==="checkbox")){const name=sharedQuestion(el)??(el.name||el.id);const g=groups.get(name)??[];g.push(el);groups.set(name,g);continue}if(t!=="file"&&!visible(el))continue;if(el.getAttribute("aria-hidden")==="true"||el.tabIndex===-1&&el.tagName==="INPUT"&&t!=="file"&&!el.getAttribute("role"))continue;if(el.getAttribute("role")==="combobox"&&el.tagName==="INPUT"&&el.closest("[role=combobox]")!==el)continue;let label=labelOf(el);if(t==="file"&&!/r[eé]sum[eé]|cv|cover/i.test(label)){let p=el.parentElement;for(let i=0;p&&i<5;i++,p=p.parentElement){const m=/(r[eé]sum[eé]\s*\/\s*cv|r[eé]sum[eé]|curriculum vitae|\bcv\b|cover letter)/i.exec(p.textContent??"");if(m){label=m[1].normalize("NFD").replace(/[\u0300-\u036f]/g,"")+(/[*✱]/.test(p.textContent??"")&&/\b(required)\b|[*✱]/.test(label+(p.querySelector("label")?.textContent??""))?" *":"");break}}}const type=el.tagName==="TEXTAREA"?"textarea":el.tagName==="SELECT"?el.multiple?"multiselect":"select":el.getAttribute("role")==="combobox"?"select":t==="file"?"file":t==="email"?"email":t==="tel"?"phone":t==="url"?"url":t==="number"?"number":t==="date"?"date":"text";const f={key:tag(el),label:strip(label),type,required:isReq(el,label)};if(el.tagName==="SELECT")f.options=Array.from(el.options).map(o=>clean(o.textContent)).filter(o=>o&&!/^(select|choose|please select|--)/i.test(o));if(el.getAttribute("role")==="combobox")f.combobox=true;out.push(f)}for(const g of groups.values()){const first=g[0];if(!g.some(visible)&&!g.some(x=>x.closest("label")&&visible(x.closest("label"))))continue;const isRadio=first.type==="radio";if(!isRadio&&g.length===1){const label2=labelOf(first);out.push({key:tag(first),label:strip(label2),type:"checkbox",required:isReq(first,label2)});continue}const shared=sharedQuestion(first);const label=shared&&txt(document.getElementById(shared.slice(3)))||groupLabel(first);const optionKeys={};for(const x of g)optionKeys[labelOf(x)||x.value]=tag(x);out.push({key:optionKeys[Object.keys(optionKeys)[0]],label:strip(label),type:isRadio?"radio":"multiselect",required:g.some(x=>x.required)||isReq(first,label),options:Object.keys(optionKeys),optionKeys})}out.forEach((f,i)=>{const next=out[i+1];if(f.type==="select"&&/^(search|select\W*|)$/i.test(f.label)&&next&&(next.type==="phone"||/phone/i.test(next.label)))f.label="Phone country code"});const seen={};for(const f of out)seen[f.label]=(seen[f.label]??0)+1;const PARTS=[[/street|address.?(1|line.?1)?$|addr1|line1/i,"Street"],[/address.?2|line.?2|addr2|apt|suite|unit/i,"Address line 2"],[/city|town|locality/i,"City"],[/state|province|region/i,"State"],[/zip|postal|post.?code/i,"ZIP"],[/country/i,"Country"]];for(const f of out){if((seen[f.label]??0)<2||f.optionKeys)continue;const e=document.querySelector(`[data-aa-key="${f.key}"]`);if(!e)continue;const ph=clean(e.getAttribute("placeholder"));const ident=[e.getAttribute("name"),e.id,e.getAttribute("autocomplete"),ph].join(" ");const part=PARTS.find(([re])=>re.test(ident))?.[1]??(ph&&!/^(type|enter|select|search|start typing|your|choose)/i.test(ph)?ph:"");if(part&&part.toLowerCase()!==f.label.toLowerCase())f.label=`${f.label} - ${part}`}return out})(); };
(() => {
  // engine/core/time.ts
  function addDays(d, n2) {
    return new Date(d.getTime() + n2 * 864e5);
  }

  // engine/forms/salary.ts
  var NUM = String.raw`\$\s?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*([kK])?`;
  var RANGE = new RegExp(`${NUM}\\s*(?:-|\u2013|\u2014|to)\\s*${NUM}(?:\\s*(?:/|per)\\s*(hour|hr|year|yr|annum))?`, "i");
  function toNum(n2, k) {
    const v = parseFloat(n2.replace(/,/g, ""));
    return k ? v * 1e3 : v;
  }
  function parsePay(text) {
    if (!text) return null;
    const m = RANGE.exec(text);
    if (!m) return null;
    const min = toNum(m[1], m[2]), max = toNum(m[3], m[4] ?? m[2]);
    if (!(min > 0) || max < min) return null;
    const unitWord = (m[5] ?? "").toLowerCase();
    const unit = /hour|hr/.test(unitWord) || max < 1e3 ? "hour" : "year";
    return { min, max, unit };
  }
  function midpoint(p) {
    const mid = (p.min + p.max) / 2;
    return p.unit === "hour" ? Math.round(mid) : Math.round(mid / 1e3) * 1e3;
  }
  var fmtMoney = (n2) => "$" + n2.toLocaleString("en-US");

  // engine/forms/guards.ts
  var norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  var AI = String.raw`(ai|a i|artificial intelligence|chat ?gpt|gpt|llms?|large language models?|generative ai|gen ai|genai)`;
  var APP = String.raw`(applications?|resumes?|cvs?|cover letters?|this form|submissions?|(your|these|the|my) (answers|responses))`;
  var AUTOMATION = [
    /\b(automated applicant|ai agent|bot|automated (tool|tools|system|software|service)|auto ?apply|autofill(ed)? (tool|service)|robot)\b/,
    new RegExp(String.raw`\b${AI}\b.*\b${APP}\b`),
    new RegExp(String.raw`\b${APP}\b.*\b${AI}\b`),
    /\b(written|completed|filled( out)?|generated|prepared|submitted|assisted) (by|with|using) (an? )?(ai|human|person|tool|bot|chat ?gpt|software)\b/,
    /\bare you (a )?(real )?(human|person)\b/
  ];
  function asksAboutAutomation(label) {
    const k = norm(label);
    return AUTOMATION.some((re) => re.test(k));
  }
  var NEVER = /password|social security|\bssn\b|date of birth|\bdob\b|driver'?s? licen[cs]e|licen[cs]e number|passport|\bdate\b|salary|compensation|\bpay\b|hourly rate|\brate\b|website|portfolio|github|linkedin|\burl\b|why (do you|are you|us|this|join)|cover letter|tell us about|link to (this )?(job|posting|position)|(job|posting) (link|url)|requisition/i;
  function neverLearn(label) {
    return NEVER.test(label) || asksAboutAutomation(label);
  }

  // engine/forms/answers.ts
  function questionKey(label) {
    return label.toLowerCase().replace(/\*|\(required\)|\(optional\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
  }
  var n = (s) => questionKey(s);
  var STOP = /* @__PURE__ */ new Set(["a", "an", "the", "you", "your", "do", "are", "is", "of", "to", "in", "for", "with", "and", "or", "if", "please", "what", "this", "have", "we", "us", "our", "on", "at", "be"]);
  var words = (k) => new Set(k.split(" ").filter((w) => w && !STOP.has(w)));
  function similarKey(key, keys) {
    const a = words(key);
    if (a.size < 2) return void 0;
    return keys.find((k) => {
      const b = words(k);
      return b.size === a.size && [...a].every((w) => b.has(w));
    });
  }
  function chooseOption(options, want) {
    if (!options?.length) return null;
    for (const re of want) {
      const hits = [...new Set(options.filter((o) => re.test(n(o))))];
      if (hits.length === 1) return hits[0];
    }
    return null;
  }
  function matchOption(options, text) {
    const norm2 = (x) => n(x).replace(/\bunited states?( of america)?\b|\bu s a?\b|\busa\b/g, "us");
    const t = norm2(text);
    const exact = options.find((o) => norm2(o) === t);
    if (exact) return exact;
    const words2 = (x) => norm2(x).split(" ").filter((w) => w.length > 1 || w === "a");
    const tw = new Set(words2(text));
    const hits = options.filter((o) => words2(o).length && words2(o).every((w) => tw.has(w) || tw.has(w.replace(/s$/, ""))));
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) {
      const best = hits.sort((a, b) => words2(b).length - words2(a).length);
      if (words2(best[0]).length > words2(best[1]).length) return best[0];
    }
    return null;
  }
  var STATE_NAMES = { NC: "north carolina" };
  var STATE_WANT = (c) => {
    const st = c.profile.person.state.toLowerCase();
    const name = STATE_NAMES[c.profile.person.state.toUpperCase()];
    return [new RegExp(`^${st}$`), ...name ? [new RegExp(`^${name}$`), new RegExp(`^${name}\\b`)] : []];
  };
  var YES = [/^yes\b/, /^y$/, /^true$/];
  var NO = [/^no\b/, /^n$/, /^false$/];
  function yesNo(q, yes, source, text) {
    if (q.options?.length) {
      const o = chooseOption(q.options, yes ? YES : NO);
      return o ? { kind: "value", value: o, source } : { kind: "ask", reason: "options do not match yes/no" };
    }
    if (q.type === "checkbox") return yes ? { kind: "value", value: "true", source } : { kind: "skip", reason: "unchecked" };
    return { kind: "value", value: text ?? (yes ? "Yes" : "No"), source };
  }
  function choice(q, value, want, source) {
    if (!q.options?.length) return { kind: "value", value, source };
    const o = chooseOption(q.options, want);
    return o ? { kind: "value", value: o, source } : { kind: "ask", reason: `no option matches "${value}"` };
  }
  var NEXT = { kind: "skip", reason: "next rule" };
  var RULES = [
    // honesty: questions about automated / AI applicants are never answered by the system
    [/^/, (q) => asksAboutAutomation(q.label) ? { kind: "manual", reason: "form asks if the application is automated or AI-written: she applies herself (her choice, 2026-12-08)" } : NEXT],
    // files
    [/(resume|curriculum vitae)|\bcv\b/, (q) => q.type === "file" || /attach|upload/.test(n(q.label)) ? { kind: "file", file: "resume" } : { kind: "ask", reason: "resume as text" }],
    [/\bcover letter\b/, (q) => q.required ? { kind: "file", file: "cover" } : { kind: "skip", reason: "optional cover letter" }],
    // identity
    [/^(legal )?first name$|^given name$|^preferred (first )?name$/, (_q, c) => ({ kind: "value", value: c.profile.person.firstName, source: "profile" })],
    [/^(legal )?last name$|^family name$|^surname$/, (_q, c) => ({ kind: "value", value: c.profile.person.lastName, source: "profile" })],
    [/^(what is your )?preferred (first )?name$/, (_q, c) => ({ kind: "value", value: c.profile.person.firstName, source: "profile" })],
    [/^(full |legal )?name( first and last| first last| first middle last)?$|^(what is your )?full legal name( as it appears on (a|your) government (issued )?id)?$|^your name$|^name and surname$/, (_q, c) => ({ kind: "value", value: `${c.profile.person.firstName} ${c.profile.person.lastName}`, source: "profile" })],
    [/^(your )?(e ?mail|email address)$/, (_q, c) => ({ kind: "value", value: c.profile.person.email, source: "profile" })],
    [/\b(phone|mobile|cell)\b/, (q, c) => ({ kind: "value", value: q.type === "phone" ? c.profile.person.phone.digits : c.profile.person.phone.display, source: "profile" })],
    // she is a US citizen (profile): status pickers get "US Citizen"
    [/^(what is your )?(current )?(work authori[sz]ation|citizenship|visa|immigration|work permit)( status)?( in the (united states|us|u s))?$/, (q) => q.options?.length ? choice(q, "US Citizen", [/^(us|u s|united states) citizen$/, /\b(us|u s|united states) citizen\b/], "profile") : { kind: "value", value: "US Citizen", source: "profile" }],
    // legal questions about her current employment terms: only she knows (asked once, then learned)
    [/non-?compete|restrictive covenant|garden leave|non-?solicit/, () => ({ kind: "ask", reason: "your non-compete / covenant situation" })],
    [/\b(country|city|location)\b.*\b(time ?zone)\b|\btime ?zone\b.*\b(country|city|location)\b/, (_q, c) => ({ kind: "value", value: `United States, ${c.profile.person.city}, ${c.profile.person.state}, Eastern Time (ET)`, source: "profile" })],
    [/^(current )?(location|city)( city)?$|where (are you|you are) (currently )?(located|based)|where do you (currently )?reside( city state)?$/, (_q, c) => ({ kind: "value", value: `${c.profile.person.city}, ${c.profile.person.state}`, source: "profile" })],
    // where she lives, asked as a sentence (2026-12-23: these waited for her although the profile has the answer)
    [
      /^(what |which |in what |in which |please select (your )?)?(current |us |u s )?state (of (permanent |current |primary )?residence|(do |are )?you (currently |permanently |primarily )?(reside|live|living|located|based)( in)?)$|^state of residence$/,
      (q, c) => choice(q, c.profile.person.state, STATE_WANT(c), "profile")
    ],
    [/^(what |which |in what |in which )?city (do |are )?you (currently )?(reside|live|living|located|based)( in)?$/, (q, c) => q.options?.length ? NEXT : { kind: "value", value: c.profile.person.city, source: "profile" }],
    [/^town$|^(which|what) (town or city|city or town) are you (currently )?(based|located|living)( in)?$/, (q, c) => q.options?.length ? NEXT : { kind: "value", value: c.profile.person.city, source: "profile" }],
    [/^(which|what) (us |u s )?state are you (currently )?(located|based|living)( in)?$/, (q, c) => choice(q, c.profile.person.state, STATE_WANT(c), "profile")],
    [/^(what is your )?current (location|city (and )?state)$/, (q, c) => q.options?.length ? NEXT : { kind: "value", value: `${c.profile.person.city}, ${c.profile.person.state}`, source: "profile" }],
    [/^are you (currently )?(located|based) in the (us|u s|usa|united states)$/, (q) => yesNo(q, true, "profile")],
    // the employer she named herself once (saved answer "current or most recent employer")
    [/^current (company|employer)$/, (_q, c) => {
      const v = c.answers.learned["current or most recent employer"];
      return v ? { kind: "value", value: v, source: "learned" } : NEXT;
    }],
    [/^(in )?(what|which) city (and |or )?state (do |are )?you (currently )?(reside|live|living|located|based)( in)?$/, (q, c) => q.options?.length ? NEXT : { kind: "value", value: `${c.profile.person.city}, ${c.profile.person.state}`, source: "profile" }],
    [/^state( province)?$|^province$|^(from )?which state will you be working( from)?$/, (q, c) => choice(q, c.profile.person.state, [new RegExp(`^${c.profile.person.state.toLowerCase()}$`), /^north carolina$/], "profile")],
    [/^phone country( code)?$|^country code$/, (q) => choice(q, "United States (+1)", [/^united states\b.*\+?1\b|^\+1\b.*united states/, /^(us|usa)\b.*\+1|^\+1$/, /^united states( of america)?$/], "profile")],
    [/^country$/, (q, c) => choice(q, c.profile.person.country, [/^united states( of america)?$/, /^us(a)?$/, /^united states\b(?! minor)/], "profile")],
    [/\b(zip|postal|zipcode|postcode)\b/, (q, c) => c.profile.person.zip ? { kind: "value", value: c.profile.person.zip, source: "profile" } : q.required ? { kind: "ask", reason: "zip code" } : { kind: "skip", reason: "optional" }],
    [/\b(address (line )?2|apartment|apt|suite|unit)\b/, () => ({ kind: "skip", reason: "no second address line" })],
    [/\b(street|address line|mailing address)\b/, (q, c) => c.profile.person.street ? { kind: "value", value: c.profile.person.street, source: "profile" } : q.required ? { kind: "ask", reason: "street address" } : { kind: "skip", reason: "optional" }],
    // links (her rule: LinkedIn only when required; no GitHub/portfolio)
    [/\blinkedin\b/, (q, c) => q.required && c.profile.person.linkedin ? { kind: "value", value: c.profile.person.linkedin, source: "profile" } : { kind: "skip", reason: "LinkedIn only when required" }],
    [/\b(github|portfolio|personal (website|site)|website|blog)\b/, (q) => q.required ? { kind: "manual", reason: "required GitHub/portfolio link" } : { kind: "skip", reason: "optional link" }],
    // fixed answers
    [/\b(current|previous|last) (salary|compensation|pay)\b/, () => ({ kind: "ask", reason: "current salary" })],
    [/\b(salary|compensation)\b|\b(pay|rate)\b.*\b(expect|requirement|desired|range|target)/, (q, c) => salary(q, c)],
    [/\b(start date|earliest (start|date)|when can you start|availability to start|notice period|available to start)\b/, (q, c) => q.type === "date" ? { kind: "value", value: addDays(c.now, c.answers.startDate.daysFromToday).toISOString().slice(0, 10), source: "fixed" } : { kind: "value", value: c.answers.startDate.text, source: "fixed" }],
    // work permission for another country only (her authorization is the US one): "authorized to work in Canada?" is No
    // and she would need sponsorship there (a "Yes" here would be untrue; found on an automatic send 2026-12-13)
    [
      /^(?!.*\b(united states|u s a?|usa|us|america|american)\b).*\b(canada|canadian|united kingdom|uk|britain|european union|eu|europe|australia|new zealand|ireland|india|germany|mexico|brazil|philippines|singapore|israel)\b/,
      (q) => /\b(require|need)\b.*\b(sponsor|visa)|\bsponsorship\b/.test(n(q.label)) ? yesNo(q, true, "fixed") : /\b(legally )?(authorized|eligible|authorised)\b.*\bwork\b|\bright to work\b|\bwork authori[sz]ation\b|\bwork permit\b/.test(n(q.label)) ? yesNo(q, false, "fixed") : NEXT
    ],
    [/\b(require|need)\b.*\b(sponsor|visa|immigration (support|assistance|help))|\bsponsorship\b/, (q, c) => yesNo(q, c.answers.workAuthorization.needsSponsorship, "fixed")],
    [/\b(legally )?(authorized|eligible|authorised)\b.*\bwork\b|\bright to work\b|\bwork authori[sz]ation\b/, (q, c) => yesNo(q, c.answers.workAuthorization.authorized, "fixed")],
    [/\b(us |u s )?citizen(ship)?\b/, (q) => yesNo(q, true, "fixed")],
    [/^do you (currently )?reside (full time )?in the (united states|us|u s)$|^can you work (in this role )?from (within )?the (united states|us|u s)$/, (q) => yesNo(q, true, "profile")],
    [/^(are you|do you) (currently )?(located|based|living|reside) in\b(?!.*\b(only|outside)\b).*\b(united states|u s|usa)\b/, (q) => yesNo(q, true, "profile")],
    [/^(?!.*\b(time|when|how long|estimated|assistance|package|where|which)\b).*\brelocat/, (q, c) => yesNo(q, true, "fixed", c.answers.relocation)],
    [/\b(18|eighteen) (years|yrs)\b.*\b(age|old|older)\b|\bat least 18\b|\bover 18\b|\b(over|above) the age of (18|eighteen)\b|\bage of (18|eighteen) or (older|over)\b/, (q) => yesNo(q, true, "fixed")],
    // EEO (her own answers)
    [/\bgender\b|\bsex\b/, (q, c) => choice(q, c.answers.eeo.gender, [/^female$/, /^woman$/, /\bfemale\b/], "eeo")],
    [/\bhispanic\b|\blatino\b/, (q, c) => c.answers.eeo.hispanicOrLatino ? yesNo(q, true, "eeo") : choice(q, "No", [/^no\b/, /not hispanic/], "eeo")],
    [/\brace\b|\bethnicity\b/, (q, c) => choice(q, c.answers.eeo.race, [/^white$/, /^white\b/], "eeo")],
    [/\bveteran\b/, (q, c) => choice(q, c.answers.eeo.veteran, [/not a protected veteran/, /\bnot a veteran\b/, /^no\b/, /^i am not\b/], "eeo")],
    [/\bdisabilit/, (q, c) => choice(q, c.answers.eeo.disability, [/^no i do not have a disability/, /\bdo not have a disability\b/, /^no\b/], "eeo")]
  ];
  function salary(q, c) {
    const s = c.answers.salary;
    const pay = s.usePostingMidpoint ? parsePay(c.job.salary) : null;
    if (pay) {
      const mid = midpoint(pay);
      if (q.options?.length) return band(q, mid) ?? { kind: "ask", reason: "no salary band fits the posting midpoint" };
      if (q.type === "number") return pay.unit === "year" ? { kind: "value", value: String(mid), source: "posting midpoint" } : { kind: "ask", reason: "hourly posting, number field" };
      return { kind: "value", value: pay.unit === "hour" ? `${fmtMoney(mid)} per hour` : fmtMoney(mid), source: "posting midpoint" };
    }
    if (q.type === "number") return { kind: "value", value: String(s.single), source: "fixed" };
    if (q.options?.length) return band(q, s.single) ?? { kind: "ask", reason: "no salary band fits" };
    return { kind: "value", value: `${fmtMoney(s.rangeMin)} - ${fmtMoney(s.rangeMax)}`, source: "fixed" };
  }
  function band(q, amount) {
    for (const o of q.options ?? []) {
      const p = parsePay(o);
      if (p && p.unit === "year" && amount >= p.min && amount <= p.max) return { kind: "value", value: o, source: "salary band" };
    }
    return null;
  }
  function answerFor(q, c) {
    const part = / - (month|day|year|mm|dd|yyyy)$/i.exec(q.label);
    if (part) {
      const whole = answerFor({ ...q, label: q.label.slice(0, part.index), type: "date" }, c);
      const m = whole.kind === "value" && typeof whole.value === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(whole.value) : null;
      if (!m) return whole.kind === "value" ? { kind: "ask", reason: "a date" } : whole;
      const p = part[1].toLowerCase();
      return { kind: "value", value: p.startsWith("y") ? m[1] : p.startsWith("m") ? m[2] : m[3], source: whole.source };
    }
    const grouped = /^(city|state|province|country|county|zip( code)?|postal code) - address( line)?( \d)?$/i.exec(q.label.trim());
    if (grouped) return answerFor({ ...q, label: grouped[1] }, c);
    const key = questionKey(q.label);
    let ruled;
    for (const [re, f] of RULES) {
      if (!re.test(key)) continue;
      const a = f(q, c);
      if (a === NEXT) continue;
      ruled = a;
      break;
    }
    if (ruled && ruled.kind !== "ask") return ruled;
    const learned = c.answers.learned[key] ?? c.answers.learned[similarKey(key, Object.keys(c.answers.learned)) ?? ""];
    if (learned !== void 0 && !neverLearn(q.label)) {
      if (!q.options?.length) return { kind: "value", value: learned, source: "learned" };
      const o = matchOption(q.options, learned);
      if (o) return { kind: "value", value: o, source: "learned" };
    }
    if (ruled) return ruled;
    if (!q.required) return { kind: "skip", reason: "optional, not in her answers" };
    return { kind: "ask", reason: "new question" };
  }

  // engine/forms/draftable.ts
  var OPEN_RE = /\b(why (do you want|are you interested|would you like|this (company|role|position|job))|why (us|join)|what (interests|excites|attracts|draws|motivates) you|interest(ed)? in (this|the|our|joining)|tell us (about yourself|a bit about|why)|about yourself|what makes you (a good|the right|excited)|motivat)/i;
  var ESSAY_RE = /\b(describe|explain|tell us|share|walk us through|give (us )?an example|how (have|do|did|would) you|what (experience|is your experience|has been|would you)|summar(y|ize)|elaborate|in your own words)\b/i;
  var FACT_RE = /salary|compensation|pay\b|address|street|city|zip|postal|reference|phone|e-?mail|\bname\b|date|url|link|website|portfolio|github|linkedin|criminal|convict|disab|veteran|gender|race|ethnic|pronoun|visa|sponsor|authori[sz]|notice period|start date|available|how did you hear|referr|password|ssn|social security|birth/i;
  var STORY_RE = /^\s*(what (was|were) the (problem|challenge|situation|result|outcome|impact)|what did you (specifically )?(do|learn|build|change)|what (measurable )?(outcome|result|impact)|how did you|provide (any )?(evidence|examples?)|why\b)/i;
  function isDraftable(q) {
    if (q.type !== "textarea" && q.type !== "text") return false;
    if (FACT_RE.test(q.label) || asksAboutAutomation(q.label)) return false;
    if (OPEN_RE.test(q.label)) return true;
    return q.type === "textarea" && (ESSAY_RE.test(q.label) || q.label.length > 60 || STORY_RE.test(q.label));
  }

  // <stdin>
  self.__dsAnswer = answerFor;
  self.__dsDraftable = isDraftable;
  self.__dsNeverLearn = neverLearn;
})();
