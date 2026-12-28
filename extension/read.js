// Generated from engine/forms/dom.ts and engine/forms/answers.ts by scripts/build-extension.ts. Do not edit.
self.__dsRead = function () { var __name = function (f) { return f; }; return (function readInPage(){const out=[];const n=0;const clean=__name(t=>(t??"").replace(/\s+/g," ").trim(),"clean");const HIDDEN_TEXT="svg,style,script,noscript,template";const txt=__name(n2=>{if(!n2)return"";if(!n2.querySelector(HIDDEN_TEXT))return clean(n2.textContent);const c=n2.cloneNode(true);c.querySelectorAll(HIDDEN_TEXT).forEach(x=>x.remove());return clean(c.textContent)},"txt");const visible=__name(el=>{const s=getComputedStyle(el);const r=el.getBoundingClientRect();const off=el.getAttribute("role")!=="combobox"&&(r.right+window.scrollX<-50||r.bottom+window.scrollY<-50);if(!(s.display!=="none"&&s.visibility!=="hidden"&&(r.width>0||r.height>0)&&!off))return false;let a=el.parentElement;for(let i=0;a&&a!==document.body&&i<6;i++,a=a.parentElement){const as=getComputedStyle(a);if(parseFloat(as.opacity)===0)return false;if(as.overflow!=="visible"||as.clipPath!=="none"||as.clip&&as.clip!=="auto"){const ar=a.getBoundingClientRect();if(ar.width<=1||ar.height<=1)return false}if((as.position==="absolute"||as.position==="fixed")&&as.overflow!=="visible"){const ar=a.getBoundingClientRect();if(ar.width===0&&ar.height===0)return false}if((as.position==="absolute"||as.position==="fixed")&&parseFloat(as.width)===0&&parseFloat(as.height)===0)return false}return true},"visible");const byIds=__name(ids=>clean((ids??"").split(/\s+/).map(id=>txt(document.getElementById(id))).join(" ")),"byIds");const without=__name((label,el)=>{el.setAttribute("data-aa-self","");const c=label.cloneNode(true);el.removeAttribute("data-aa-self");let top=c.querySelector("[data-aa-self]");while(top&&top.parentElement!==c)top=top.parentElement;top?.remove();if(txt(c))return txt(c);const d=label.cloneNode(true);d.querySelectorAll("input,select,textarea,option,ul,[role=listbox],.application-field,[class*=dropdown],[class*=single-value],[class*=placeholder]").forEach(x=>x.remove());return txt(d)},"without");const labelOf=__name(el=>{const id=el.id;if(id){const l=document.querySelector(`label[for="${CSS.escape(id)}"]`);if(l&&l.contains(el)&&without(l,el))return without(l,el);if(l&&!l.contains(el)&&txt(l))return txt(l)}const GENERIC=/^(select|search|choose|please select|select an option|select one)\W*( required)?$/i;const lb=byIds((el.getAttribute("aria-labelledby")??"").split(/\s+/).filter(x=>{const t=x&&document.getElementById(x);return!!t&&!el.contains(t)}).join(" "));if(lb&&!GENERIC.test(lb))return lb;let al=clean(el.getAttribute("aria-label"));if(al&&el.matches('button[aria-haspopup="listbox"]')){const shown=txt(el);if(shown&&al.length>shown.length&&al.endsWith(shown))al=clean(al.slice(0,-shown.length))}if(al&&/^(month|day|year|mm|dd|yyyy)$/i.test(al)){const q=precedingText(el);return q?`${q} - ${al.toLowerCase()}`:al}if(el.matches('button[aria-haspopup="listbox"]')){const lg=el.closest("fieldset")?.querySelector("legend");if(lg&&txt(lg))return txt(lg)}if(al&&!GENERIC.test(al))return al;const wrap=el.closest("label");if(wrap){const t=without(wrap,el);if(t)return t}if(el.type==="checkbox"&&el.parentElement&&el.parentElement.querySelectorAll("input,select,textarea").length===1){const own=txt(el.parentElement);if(own&&own.length<300)return own}const ph=clean(el.getAttribute("placeholder"));const genericPh=!ph||/^(type|enter|select|search|start typing|your (answer|response)|choose|\.\.\.)/i.test(ph);if(!genericPh&&el.closest("fieldset, [class*=address], [class*=Address]"))return ph;const near=nearbyLabel(el)||(genericPh?precedingText(el):"");if(near)return near;return ph||clean(el.getAttribute("name"))},"labelOf");const nearbyLabel=__name(el=>{const LAB='label, legend, [class*="label"], [class*="question-title"], [class*="Label"], h3, h4';const BOX="input:not([type=hidden]),select,textarea,[role=combobox]";const boxy=__name(c=>!!(c.offsetParent||c.getClientRects().length),"boxy");const plain=!/^(radio|checkbox)$/.test(el.type||"");const par=el.parentElement;if(plain&&par&&par.querySelectorAll(BOX).length===1){const ls=Array.from(par.querySelectorAll(LAB)).filter(c=>!c.contains(el)&&!c.querySelector(BOX)&&txt(c));if(ls.length===1&&!!(el.compareDocumentPosition(ls[0])&Node.DOCUMENT_POSITION_FOLLOWING)&&!(ls[0].htmlFor&&ls[0].htmlFor!==el.id)&&txt(ls[0]).length<200)return txt(ls[0])}if(plain){let q=el.parentElement;for(let i=0;q&&i<4;i++,q=q.parentElement){const labs=Array.from(q.querySelectorAll(LAB)).filter(c=>!c.querySelector(BOX)&&!c.htmlFor&&!c.closest("label")?.querySelector(BOX)&&txt(c)&&boxy(c));if(!labs.length)continue;const boxes=Array.from(q.querySelectorAll(BOX)).filter(boxy);if(boxes.length>8)break;const ownLab=__name(c=>!!(c.id&&document.querySelector(`label[for="${CSS.escape(c.id)}"]`))||!!c.closest("label")||!!c.getAttribute("aria-label")||!!c.getAttribute("aria-labelledby")||c.type==="file","ownLab");const items=[...labs.map(n2=>({n:n2,l:true})),...boxes.map(n2=>({n:n2,l:n2!==el&&ownLab(n2)}))].sort((x,y)=>x.n.compareDocumentPosition(y.n)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1);const at=items.findIndex(x=>x.n===el);if(at<0)break;let b0=at;while(b0>0&&!items[b0-1].l)b0--;let b1=at;while(b1<items.length-1&&!items[b1+1].l)b1++;let l0=b0;while(l0>0&&items[l0-1].l)l0--;const nb=b1-b0+1,nl=b0-l0;const row=items.slice(l0,b0).every(x=>x.n.tagName===items[l0].n.tagName);if(nb>=2&&nl>=2&&row)return nb===nl?txt(items[l0+(at-b0)].n):"";break}}let p=el.parentElement;for(let i=0;p&&i<5;i++,p=p.parentElement){const cands=Array.from(p.querySelectorAll('label, legend, [class*="label"], [class*="question-title"], [class*="Label"], h3, h4')).reverse();for(const cand of cands){if(cand.contains(el)||cand.querySelector("input,select,textarea"))continue;if(cand.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_PRECEDING)continue;const t=txt(cand);if(t&&t.length<400){const mine=__name(c=>c===el||(c.type==="radio"||c.type==="checkbox")&&!!c.name&&c.name===el.name,"mine");const shown=__name(c=>!!(c.offsetParent||c.getClientRects().length),"shown");const between=Array.from(p.querySelectorAll("input:not([type=hidden]),select,textarea,[role=combobox]")).some(c=>!mine(c)&&!el.contains(c)&&!c.contains(el)&&shown(c)&&!!(cand.compareDocumentPosition(c)&Node.DOCUMENT_POSITION_FOLLOWING)&&!!(c.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING));const forId=cand.tagName==="LABEL"?cand.htmlFor:"";const others=!!forId&&forId!==el.id&&!!document.getElementById(forId);const i2=el;const first=!((i2.type==="radio"||i2.type==="checkbox")&&i2.name)||document.querySelector(`input[name="${CSS.escape(i2.name)}"]`)===el;if((between||others)&&first){const own=precedingText(el);if(own&&own!==t)return own;return""}return t}}if(p.querySelectorAll("input:not([type=hidden]),select,textarea").length>6)break}return""},"nearbyLabel");const precedingText=__name(el=>{let q=el;for(let i=0;q&&i<7;i++,q=q.parentElement){const prev=q.previousElementSibling;if(prev&&!prev.querySelector("input,select,textarea,[role=combobox],button")){const t=txt(prev);if(t&&t.length>2&&t.length<400)return t}if(q.parentElement&&q.parentElement.querySelectorAll("input:not([type=hidden]),select,textarea,[role=combobox]").length>3)break}return""},"precedingText");const groupLabel=__name(el=>{const fs=el.closest("fieldset");const lg=fs?.querySelector("legend");const i=el;const others=fs?Array.from(fs.querySelectorAll("input:not([type=hidden]),select,textarea")).filter(x=>x.type!==i.type||i.type==="radio"&&x.name!==i.name):[];if(lg&&txt(lg)&&others.length>1){const gr=el.closest('[role="radiogroup"],[role="group"]');if(gr&&fs.contains(gr)&&gr!==fs&&!others.some(x=>gr.contains(x))){const t=byIds(gr.getAttribute("aria-labelledby"))||clean(gr.getAttribute("aria-label"));if(t)return t}const own=nearbyLabel(el);if(own)return own}if(lg&&txt(lg))return txt(lg);const g=el.closest('[role="radiogroup"],[role="group"]');if(g){const t=byIds(g.getAttribute("aria-labelledby"))||clean(g.getAttribute("aria-label"));if(t)return t}const near=nearbyLabel(el);if(near)return near;let p=el.parentElement;for(let i2=0;p&&i2<5;i2++,p=p.parentElement){const option=__name(c=>c.tagName==="LABEL"&&!!c.htmlFor&&!!document.getElementById(c.htmlFor)?.matches("input,select,textarea"),"option");const cand=Array.from(p.querySelectorAll(":scope > label, :scope > legend, :scope > p, :scope > span, :scope > div > label")).find(c=>!c.contains(el)&&!c.querySelector("input")&&!option(c)&&txt(c));if(cand)return txt(cand)}return clean(el.getAttribute("name"))},"groupLabel");const reqClass=__name(el=>{const l=el.id&&document.querySelector(`label[for="${CSS.escape(el.id)}"]`)||el.closest('[class*="fieldEntry"],[class*="field-entry"]')?.querySelector("label");return!!l&&/(^|[\s_-])required/i.test(l.className||"")},"reqClass");const reqNear=__name(el=>{const star=__name(n2=>/^\s*[*✱]\s*$/.test(n2?.textContent??""),"star");let l=el.id?document.querySelector(`label[for="${CSS.escape(el.id)}"]`):null;const one=el;const choice=one.type==="radio"||one.type==="checkbox";if(!l||choice){l=null;for(let a=el.parentElement,i=0;a&&i<6&&a.tagName!=="FORM"&&a!==document.body;i++,a=a.parentElement){const qs=new Set(Array.from(a.querySelectorAll("input:not([type=hidden]):not([aria-hidden=true]),select,textarea")).map(x=>choice&&x.name&&x.name===one.name?el:x));if(qs.size>1)break;const prev=a.previousElementSibling;if(prev&&prev.tagName==="LABEL"&&!prev.querySelector("input,select,textarea")){l=prev;break}}}if(l&&(star(l.nextElementSibling)||star(l.previousElementSibling)))return true;const GROUP='[role="radiogroup"],[role="group"]';const near=el.closest(GROUP);for(let gr=near;gr;gr=gr.parentElement?.closest(GROUP)??null){if(gr.getAttribute("aria-required")!=="true")continue;if(gr===near||new Set(Array.from(gr.querySelectorAll("input:not([type=hidden]),select,textarea")).map(x=>(x.type==="radio"||x.type==="checkbox")&&x.name?"g:"+x.name:x)).size===1)return true}if(l)for(const n2 of[l,...Array.from(l.children)])for(const ps of["::after","::before"]){try{if(/[*✱]/.test(getComputedStyle(n2,ps).content||""))return true}catch{}}let w=null;let up=el.parentElement;for(let i=0;up&&up!==document.body&&up.tagName!=="FORM"&&i<4;i++,up=up.parentElement){if(/(^|[\s_-])(is-)?required($|[\s_-])/i.test(typeof up.className==="string"?up.className:"")||up.hasAttribute("data-required")&&up.getAttribute("data-required")!=="false"){w=up;break}}if(!w)return false;const names=new Set(Array.from(w.querySelectorAll("input:not([type=hidden]),select,textarea")).map(x=>(x.type==="radio"||x.type==="checkbox")&&x.name?"g:"+x.name:x));return names.size<=1},"reqNear");const isReq=__name((el,label)=>reqNear(el)||el.required||el.getAttribute("aria-required")==="true"||/\brequired$/i.test(el.getAttribute("aria-label")??"")||/[*✱]|\(required\)/i.test(label)||/[a-z)]\s+Required$/.test(label)||reqClass(el),"isReq");const tag=__name(el=>{const had=el.getAttribute("data-aa-key");if(had&&document.querySelector(`[data-aa-key="${had}"]`)===el)return had;const root=document.documentElement;const next=Number(root.getAttribute("data-aa-n")??n)||0;root.setAttribute("data-aa-n",String(next+1));const k=`f${next}`;el.setAttribute("data-aa-key",k);return k},"tag");const strip=__name(l=>l.split(" | ")[0].replace(/\s+(choose|select|upload|attach) (a )?file\b/i,"").replace(/[*✱]/g," ").replace(/\(required\)/gi," ").replace(/\s+/g," ").trim().replace(/([a-z)])\s+Required$/,"$1").replace(/\s*:$/,""),"strip");const sharedQuestion=__name(el=>{if(el.type!=="checkbox")return void 0;const holder=el.closest("[aria-labelledby]");const ids=(holder?.getAttribute("aria-labelledby")??"").split(/\s+/).filter(Boolean);return ids.length>=2&&document.getElementById(ids[0])&&!holder.contains(document.getElementById(ids[0]))?`lb:${ids[0]}`:void 0},"sharedQuestion");const yesNo=Array.from(document.querySelectorAll('[class*="yesno"], [class*="yes-no"], [class*="YesNo"]')).filter(c=>c.querySelectorAll("button[aria-pressed]").length>=2&&visible(c)&&!c.parentElement?.closest('[class*="yesno"], [class*="yes-no"], [class*="YesNo"]'));for(const c of yesNo){c.setAttribute("data-aa-skip","");const entry=c.closest('[class*="fieldEntry"],[class*="field-entry"]')??c.parentElement;const lab=entry.querySelector("label");const label=txt(lab)||nearbyLabel(c);const optionKeys={};for(const b of Array.from(c.querySelectorAll("button[aria-pressed]")))optionKeys[txt(b)]=tag(b);const req=/[*✱]/.test(label)||!!lab&&/(^|[\s_-])required/i.test(lab.className||"");out.push({key:optionKeys[Object.keys(optionKeys)[0]],label:strip(label),type:"radio",required:req,options:Object.keys(optionKeys),optionKeys})}for(const c of Array.from(document.querySelectorAll('[role="radiogroup"], [role="group"]'))){if(c.parentElement?.closest("[data-aa-skip]")||c.querySelector('select, textarea, [role="radiogroup"], [role="group"], [role="combobox"], [contenteditable]')||!visible(c))continue;if(Array.from(c.querySelectorAll("input")).some(x=>!(x.getAttribute("aria-hidden")==="true"&&x.closest('[role="radio"], [role="checkbox"]'))))continue;const opts=Array.from(c.querySelectorAll('[role="radio"], [role="checkbox"]')).filter(o=>txt(o));if(opts.length<2)continue;c.setAttribute("data-aa-skip","");const label=byIds(c.getAttribute("aria-labelledby"))||clean(c.getAttribute("aria-label"))||nearbyLabel(c)||precedingText(c);const optionKeys={};for(const o of opts)optionKeys[txt(o)]=tag(o);const radio=opts[0].getAttribute("role")==="radio";out.push({key:optionKeys[Object.keys(optionKeys)[0]],label:strip(label),type:radio?"radio":"multiselect",required:c.getAttribute("aria-required")==="true"||/[*✱]|\(required\)/i.test(label),options:Object.keys(optionKeys),optionKeys})}let solo=0;const holders=new Map;const unnamed=__name((el,t)=>{let p=el.parentElement;for(let i=0;p&&i<5&&p.tagName!=="FORM"&&p!==document.body;i++,p=p.parentElement){const same=Array.from(p.querySelectorAll(`input[type="${t}"]`)).filter(x=>!x.name&&!x.id);if(same.length<2)continue;if(p.querySelector(`input:not([type="${t}"]):not([type=hidden]), select, textarea`))break;if(!holders.has(p))holders.set(p,`__grp${holders.size}`);return holders.get(p)}return`__solo${solo++}`},"unnamed");const groups=new Map;const WD_LIST='button[aria-haspopup="listbox"]';const WD_PROMPT='[data-uxi-widget-type="selectinput"]';const els=Array.from(document.querySelectorAll(`input, textarea, select, [role=combobox], ${WD_LIST}`));for(const el of els){if(el.closest("[data-aa-skip]"))continue;const ident=[el.getAttribute("name"),el.id,el.getAttribute("data-automation-id")].join(" ").toLowerCase();if(/honey|beecatcher|bot.?trap|hp_|_hp\b/.test(ident))continue;const t=(el.getAttribute("type")??"").toLowerCase();if(el.tagName==="INPUT"&&["hidden","submit","button","image","reset","search"].includes(t))continue;if(el.tagName==="INPUT"&&(t==="radio"||t==="checkbox")){const name=sharedQuestion(el)??(el.name||el.id||unnamed(el,t));const g=groups.get(name)??[];g.push(el);groups.set(name,g);continue}if(t!=="file"&&!visible(el))continue;if(el.getAttribute("aria-hidden")==="true"||el.tabIndex===-1&&el.tagName==="INPUT"&&t!=="file"&&!el.getAttribute("role"))continue;if(el.tagName==="INPUT"&&el.type==="text"&&!el.id&&!el.getAttribute("name")&&el.previousElementSibling?.matches(WD_LIST))continue;const inner=el.tagName!=="INPUT"&&el.getAttribute("role")==="combobox"?Array.from(el.querySelectorAll("input")).find(x=>visible(x)&&["","text","search"].includes((x.getAttribute("type")??"").toLowerCase())&&x.getAttribute("aria-hidden")!=="true"&&!(x.tabIndex===-1&&!x.getAttribute("role"))&&!x.readOnly):void 0;if(inner&&!el.closest("lyte-dropdown")&&!el.querySelector("lyte-dropdown"))continue;const wrapped=el.tagName==="INPUT"&&!!el.parentElement?.closest("[role=combobox]")&&!el.closest("lyte-dropdown");let label=labelOf(el);const bare=/^[\s*:]*((upload|attach|attachment|choose|select|browse|add|drop|file|files|document|documents|input|doc|docx|pdf|rtf|txt|a|your|here|or|to|drag|and|no|chosen)[\s*:.,()/-]*)*$/i.test(label);if(t==="file"&&!/r[eé]sum[eé]|cv|cover/i.test(label)&&bare){let a=el.parentElement;for(let i=0;a&&a!==document.body&&i<10;i++,a=a.parentElement){const r=document.createRange();const prev=Array.from(a.querySelectorAll('input[type="file"]')).filter(x=>x!==el&&!!(x.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)).pop();if(prev)r.setStartAfter(prev);else r.setStart(a,0);r.setEndBefore(el);const holder=document.createElement("div");holder.appendChild(r.cloneContents());const said=txt(holder).slice(-400);const hits=Array.from(said.matchAll(/(r[eé]sum[eé]\s*\/\s*cv|r[eé]sum[eé]|curriculum vitae|\bcv\b|cover letter|transcript|portfolio|certificat\w*|photo|other (document|file|attachment)s?)(\s*[*✱])?/gi));const h=hits[hits.length-1];if(h){if(/^(r|cv|curr|cover)/i.test(h[1]))label=h[1].normalize("NFD").replace(/[\u0300-\u036f]/g,"")+(h[3]?" *":"");else label=h[1];break}if(prev||a.tagName==="FORM")break}}if(t==="file"&&!/r[eé]sum[eé]|cv|cover|transcript|portfolio|certificat|photo|other/i.test(label)&&bare){let p=el.parentElement;for(let i=0;p&&i<5;i++,p=p.parentElement){if(Array.from(p.querySelectorAll('input[type="file"]')).some(x=>x!==el))break;const m=/(r[eé]sum[eé]\s*\/\s*cv|r[eé]sum[eé]|curriculum vitae|\bcv\b|cover letter)/i.exec(p.textContent??"");if(m){label=m[1].normalize("NFD").replace(/[\u0300-\u036f]/g,"")+(/[*✱]/.test(p.textContent??"")&&/\b(required)\b|[*✱]/.test(label+(p.querySelector("label")?.textContent??""))?" *":"");break}}}const type=el.tagName==="TEXTAREA"?"textarea":el.tagName==="SELECT"?el.multiple?"multiselect":"select":el.getAttribute("role")==="combobox"||wrapped||el.matches(WD_LIST)||el.matches(WD_PROMPT)?"select":t==="file"?"file":t==="email"?"email":t==="tel"?"phone":t==="url"?"url":t==="number"?"number":t==="date"?"date":"text";const f={key:tag(el),label:strip(label),type,required:isReq(el,label)};if(el.tagName==="SELECT")f.options=Array.from(el.options).map(o=>clean(o.textContent)).filter(o=>o&&!/^(select|choose|please select|--)/i.test(o));if(el.getAttribute("role")==="combobox"||wrapped||el.matches(WD_LIST)||el.matches(WD_PROMPT))f.combobox=true;out.push(f)}for(const g of groups.values()){const first=g[0];const shownLabel=__name(x=>{const l=x.closest("label")??(x.id?document.querySelector(`label[for="${CSS.escape(x.id)}"]`):null);return!!l&&visible(l)},"shownLabel");if(!g.some(visible)&&!g.some(shownLabel))continue;const isRadio=first.type==="radio";if(!isRadio&&g.length===1){const label2=labelOf(first);out.push({key:tag(first),label:strip(label2),type:"checkbox",required:isReq(first,label2)});continue}const shared=sharedQuestion(first);const label=shared&&txt(document.getElementById(shared.slice(3)))||groupLabel(first);const optionKeys={};const after=__name(x=>{for(let n2=x.nextSibling;n2;n2=n2.nextSibling){if(n2.nodeType===3){const v=clean(n2.textContent);if(v)return v;continue}if(n2.nodeType!==1)continue;const e=n2;if(e.tagName==="BR")continue;if(e.matches("input,select,textarea")||e.querySelector("input,select,textarea"))return"";return clean(e.textContent)}return""},"after");const before=__name(x=>{for(let n2=x.previousSibling;n2;n2=n2.previousSibling){if(n2.nodeType===3){const v=clean(n2.textContent);if(v)return v;continue}if(n2.nodeType!==1)continue;const e=n2;if(e.tagName==="BR")continue;if(e.matches("input,select,textarea")||e.querySelector("input,select,textarea"))return"";return clean(e.textContent)}return""},"before");const names=g.map(x=>strip(labelOf(x)));const same=new Set(names).size<g.length||names.some(n2=>!!n2&&n2===strip(label));const lead=same&&g.length>1&&!after(g[g.length-1])&&!!before(g[0]);g.forEach((x,i)=>{optionKeys[(same?(lead?before(x):after(x))||x.value:names[i]||x.value)||`option ${i+1}`]=tag(x)});out.push({key:optionKeys[Object.keys(optionKeys)[0]],label:strip(label),type:isRadio?"radio":"multiselect",required:g.some(x=>x.required)||isReq(first,label),options:Object.keys(optionKeys),optionKeys})}out.forEach((f,i)=>{const next=out[i+1];if(/^select country calling code\s*:/i.test(f.label))f.label="Phone country code";else if(f.type==="select"&&/^(search|select\W*|)$/i.test(f.label)&&next&&(next.type==="phone"||/phone/i.test(next.label)))f.label="Phone country code";else if(f.combobox&&next&&!next.combobox&&f.label===next.label&&(next.type==="phone"||/phone|mobile/i.test(next.label)))f.label="Phone country code"});out.forEach((f,i)=>{const next=out[i+1];if(next&&!f.optionKeys&&!next.optionKeys&&f.type!=="file"&&/^(full |your |legal )?name\W*$/i.test(f.label.trim())&&/^(last|family)( name)?\W*$|^surname\W*$/i.test(next.label.trim())){f.label="First name";next.label="Last name"}});const seen={};for(const f of out)seen[f.label]=(seen[f.label]??0)+1;const PARTS=[[/street|address.?(1|line.?1)?$|addr1|line1/i,"Street"],[/address.?2|line.?2|addr2|apt|suite|unit/i,"Address line 2"],[/city|town|locality/i,"City"],[/state|province|region/i,"State"],[/zip|postal|post.?code/i,"ZIP"],[/country/i,"Country"]];for(const f of out){if((seen[f.label]??0)<2||f.optionKeys)continue;if(/^(state|city|town|country|county|province)$/i.test(f.label.trim()))continue;const e=document.querySelector(`[data-aa-key="${f.key}"]`);if(!e)continue;const ph=clean(e.getAttribute("placeholder"));const ident=[e.getAttribute("name"),e.id,e.getAttribute("autocomplete"),ph].join(" ");const part=PARTS.find(([re])=>re.test(ident))?.[1]??(ph&&!/^(type|enter|select|search|start typing|your|choose)/i.test(ph)?ph:"");if(part&&part.toLowerCase()!==f.label.toLowerCase())f.label=`${f.label} - ${part}`}return out})(); };
(() => {
  // engine/core/time.ts
  function addDays(d, n3) {
    return new Date(d.getTime() + n3 * 864e5);
  }

  // engine/forms/salary.ts
  var NUM = String.raw`\$\s?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*([kK])?`;
  var RANGE = new RegExp(`${NUM}\\s*(?:-|\u2013|\u2014|to)\\s*${NUM}(?:\\s*(?:/|per|a)\\s*(hour|hr|year|yr|annum|month|mo|day|week|wk|daily|weekly))?`, "i");
  function toNum(n3, k) {
    const v = parseFloat(n3.replace(/,/g, ""));
    return k ? v * 1e3 : v;
  }
  function parsePay(text) {
    if (!text) return null;
    const m = RANGE.exec(text);
    if (!m) return null;
    let min = toNum(m[1], m[2] ?? (m[4] && parseFloat(m[1].replace(/,/g, "")) < 1e3 ? m[4] : void 0)), max = toNum(m[3], m[4] ?? m[2]);
    if (!(min > 0) || max < min) return null;
    const unitWord = (m[5] ?? "").toLowerCase();
    if (/^(day|week|wk|daily|weekly)/.test(unitWord) || /\b(per|a|\/) ?(day|week)\b|\b(daily|weekly)\b/i.test(text.slice(m.index, m.index + m[0].length + 12))) return null;
    if (/\b(bonus|sign[- ]?on|signing|stipend|relocation)\b/i.test(text.slice(m.index + m[0].length, m.index + m[0].length + 25))) return null;
    if (/^mo/.test(unitWord)) [min, max] = [min * 12, max * 12];
    const unit = /hour|hr/.test(unitWord) || max < 1e3 ? "hour" : "year";
    if (unit === "year" && max < 2e4) return null;
    return { min, max, unit };
  }
  function midpoint(p) {
    const mid = (p.min + p.max) / 2;
    return p.unit === "hour" ? Math.round(mid) : Math.round(mid / 1e3) * 1e3;
  }
  var fmtMoney = (n3) => "$" + n3.toLocaleString("en-US");

  // engine/forms/guards.ts
  var norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  var AI = String.raw`(ai|a i|artificial intelligence|chat ?gpt|gpt|llms?|large language models?|generative ai|gen ai|genai)`;
  var APP = String.raw`(applications?|resumes?|cvs?|cover letters?|this form|submissions?|(your|these|the|my) (answers|responses))`;
  var AUTOMATION = [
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
    /\b(written|prepared|completed|filled( out)?|answered|submitted|typed) by (you|yourself)\b|\bby yourself\b|\b(did|has|have) (anyone|someone|somebody) (else )?help\w*\b|\bmass apply\w*\b|\bapplication services?\b|\b(this application|(your|this|my) (application|submission)|this form)\b.*\b(on (your|my) behalf|agents?|assistants?|claude|gemini|copilot|chat ?bots?|someone|anyone|somebody)\b/
  ];
  var AGENT = /\b(ai agent|bot|robot)\b/;
  var WORK_WITH = /\b(worked|work|built|build|develop\w*|test\w*|platforms?|frameworks?|experience|responsibilit\w*|projects?|products?|automation|evaluat\w*)\b/;
  function asksAboutAutomation(label) {
    const k = norm(label).replace(/\b(ai|a i|llm|gen ai|genai|generative ai) (powered|based|driven|enabled|native|backed|first) (applications?|apps?|products?|systems?|features?)\b/g, "ai products");
    if (AGENT.test(k) && !WORK_WITH.test(k)) return true;
    return AUTOMATION.some((re) => re.test(k));
  }
  var NEVER = /password|captcha|(verification|security|confirmation) code|characters (shown|you see|in the (image|picture))|social security|\bssn\b|date of birth|\bdob\b|driver'?s? licen[cs]e|licen[cs]e number|passport|\bdate\b|salary|compensation|\bpay\b|hourly rate|\b(desired|expected|target|bill|billing|pay|day|daily|contract) rate\b|\brate (expectation|requirement)s?\b|website|portfolio|github|linkedin|\burl\b|why (do you|are you|us|this|join)|cover letter|tell us about|how did you (hear|find|learn)|where did you (hear|find|see)|referr|link to (this )?(job|posting|position)|(job|posting) (link|url)|requisition|https?|\blinks?\b|\bstart\b|\bavailab\w*|notice period|\b(with|for|at|by|join) us\b|\bour (company|team|organization)\b|\b(applied|worked|been employed|interviewed) (for|at|with|by|here)\b|\bbefore\b|\bwhich (location|position|role|office|team|job)\b|\b(location|position|role|office) (are you|you are) applying\b|\boffice (do you )?prefer|\bprefer\w* (office|location)\b|\brecruiter\b/i;
  var PRIVATE = /\b(born|earn\w*|making|paid|salary|tobacco|nicotine|drugs?|marijuana|cannabis|alcohol|medication\w*|physical (exam\w*|limitation\w*)|native (language|tongue)|first language|mother tongue|lift\w*|wages?|ctc|ote|income|bonus\w*|guilty|no contest|probation|parole|dui|dwi|disciplin\w*|drug tests?|code sent|security questions?|maiden name|gender|sex|race|ethnic\w*|hispanic|latin[oax]|veteran|origin|nationality|citizen\w*|immigration|visa|birth\w*|over \d+|dependents?|allerg\w*|vaccin\w*|accommodat\w*|height|weight|affiliation|union|credit|address|emergency|references?|smok\w*|person of colou?r|identify as|alien|registration|sexual|orientation|pronouns?|religio\w*|disabilit\w*|medical|health|criminal|convict\w*|felony|arrest\w*|marital|pregnan\w*|age)\b/i;
  var LEARN_OK = /\b(how many years|years of|years experience|rate your|rating of|proficiency level|skill level|(testing|test|qa|automation) tools?|tools (do you|have you)|programming languages?|operating systems?|experience\w*|knowledge|understanding|familiar\w*|proficien\w*|skills?|expertise|frameworks?|technolog\w*|platforms?|configuration|setup|tools?|languages?|environments?|servers?|devices?|laptop|computer|operating systems?|comfortable|willing|worked with|tested|testing|automation|qa|certifications?|fundamentals|git|aws|api|degree|major|field of study|school|university|college|job title|title|city|state|shifts?|schedule|hours|prefer\w*|(first|last|middle|given|family|preferred|full|legal) name|surname|e ?mail)\b/i;
  var privateTopic = (label) => PRIVATE.test(norm(label));
  function unsafeToKeep(label) {
    return PRIVATE.test(norm(label)) || NEVER.test(label) || asksAboutAutomation(label);
  }
  function neverLearn(label) {
    return !LEARN_OK.test(norm(label)) || unsafeToKeep(label);
  }

  // engine/forms/yesno.ts
  var QUALIFIER = String.raw`\b(but|with|if|only|except|unless|sponsor\w*|visa|expense|cost|own|not|require\w*|need\w*|pending|later|soon|after|once|willing|interested|open to|relocat\w*|however|depend\w*|partial\w*|some|limited|future)\b`;
  var YES_OPTS = [/^(yes|y|true)$/, new RegExp(String.raw`^yes\b(?!.*${QUALIFIER})`)];
  var NO_OPTS = [/^(no|n|false)$/, new RegExp(String.raw`^no\b(?!.*${QUALIFIER.replace("|not|", "|")})`)];

  // engine/forms/vocab.ts
  var VOCAB = {
    "26445440": "basis begin canada employer employers employment full future hold if immediately legal live offered permanent proof submit time unrestricted upon verification within",
    "61189511": "drawn",
    "07d75463": "five government last local served within years",
    "0b78fc28": "ability admitted alien applicable asylee background card clearance contract demonstrate dod eligibility employment federal government granted green holder including individual lawful maintain meet national obtain pass permanent position purposes pursuant refugee requirement requirements requires resident respond role security states status united",
    "0f5ab0d5": "ability activities affiliates agreement agreements applying availability before bound but clauses close company compete competition confidentiality contractual corp disclosure duties employer employment ever familial full inc includes limit non obligations other part past perform personal policy position relationships restrict restriction restrictions solicitation subsidiaries time vmd zignaai",
    "109efb97": "consists interview interviews like person phone process time typically zoom",
    "1d27fd3e": "province state",
    "1f03ec3e": "2x able alabama angeles annum applying approved arizona arrangement attendance aurora available bay boston boulder california carmel carolina charlotte chicago colorado comfortable comply confirmed connecticut ct days dc delaware designated different distance downtown dss fill five fl florida following francisco ga georgia harrisburg hq hyattsville ia if il illinois includes including indianapolis indicated island jersey job lawrenceville least location los louisiana ma maine maryland massachusetts md meet mi michigan middletown minnesota missouri mn mountain nc nevada new nh north number ny nyc occastional oh ohio ok okay oklahoma once one open oregon pa part pennsylvania playa policy position posting primarily raleigh relocate remote report require requirement requires rhode ri role san sc schedule south specific state states tennessee texas three thursday time times tn travel tri tuesday twice two tx utah va view virginia vista washington wednesday week willing wisconsin within work working york",
    "232d3845": "regard",
    "23f53215": "able boston business ma meet meetings needs occasional onboarding onsite open other person quarterly require requirement role team throughout willing year",
    "264384f8": "acknowledge applied area bay city co colorado francisco if local located louisiana near necessary needed open pineville position ready requires role same san springs willing",
    "2977525d": "countries country following most one permanent recent",
    "29de230e": "across actions add ai api apis automated automation aws azure bug building built business case cd characterization ci circleci cloud codebases communicating comparable cover coverage creation cypress data defect designing developing devops docker entire environments example executing fhir frameworks functional gcp github gitlab hl7 identify implementing improvements including initiatives integrated integration issues jenkins jira kubernetes leading legacy lifecycle maintained maintaining management metrics mocking operated performance pipeline pipelines planning platforms playwright prioritize project quality recurring refactoring regression release restful results risks run scripts security selenium similar software stakeholders standards strategies suites teams technical test testing tests tools tracking triaging troubleshooting ui use using well within worked working",
    "3644f669": "work",
    "38db1457": "name relationship",
    "3a714e87": "1b admitted alien based clarify continue date employer f1 future help later need needed nonimmigrant require situations sponsor sponsorship states student time tn training under united within",
    "41abacaa": "extent law states united work",
    "44a88de5": "automation similar tools",
    "46b41045": "ability accept active agreed agreement another applying aware between carry circumstances company containing contractual employer entity former hinder hiring impact job join offer other out person prior regarding relationships signed subject under work",
    "4a461353": "permanent residence",
    "4f3bec4a": "apartment if unit",
    "536c09e1": "agency applying behalf company qa",
    "5bdbb0c9": "card citizen cpt gc green h1b holder opt states united",
    "5bfb91b2": "affiliated anyone corp department domestic following former friends hiring if immediate includes information known lvt member members name not others partners people role sie significant studios support time vmd",
    "5fc15de7": "year",
    "5fd3ac6e": "employee if name position type",
    "69113b90": "active armed duty forces member protected states status united",
    "6f17306d": "spoken written",
    "70b11ddc": "states united",
    "76fad80d": "ability acceptable active details dod eligibility federal government hold if inactive level maintain none not obtain personnel position positions require requirement requires security",
    "7ba98b07": "chicago example il write",
    "7bc28eb9": "years",
    "7d3c1ee1": "comfortable experience hands most professional testing",
    "7eeee7a2": "apply jobs resume",
    "872eb6ce": "b2b blockchain building business clinical company crypto data ehr environment experience fast growth handle high indsutry information other paced patient professional regulated supporting systems technology testing within worked workflows working",
    "8a261f15": "assurance building co engineering hands internship job maintaining op paid part production professional relevant software strategy total writing written",
    "8aac02a2": "1b 1b1 active ahead applying authorization based begin c2c card case company continue cpt ead employ employer employment ever example future green holders if includes legally letter longer maintain moment opt order permanent plan re related residency role states status stem temporary term through time tn training transfer type united usa work",
    "8b6bf9f7": "many worked years",
    "8cc74443": "110k 90k accept acknowledge agree align aligns amount annual base based benefits bonus browser cash commission consider contract currency dollars easy express forms freelance fund future gross hour hourly housing hrly include insurance make minimum month monthly new not note number offer opportunity other position posting project provident requested role roles social specific starting supported svgs total usd w2 year yearly",
    "8d914a80": "reason",
    "8ffdefa8": "comfortable w2 working",
    "90ad2909": "authorized legally",
    "917d6c4d": "accurately describes identify most",
    "93ac6835": "after description job listed review",
    "a08798fb": "authorized employer legally pass require sponsorship work",
    "a7690b6d": "employed if",
    "a8fffe42": "disabilities experience testing users",
    "a968b551": "below code country full including mailing state",
    "aa18929d": "accurately describes identify most",
    "aa84c937": "automated automation engineering exp experience focused includes including qa quality sdet software test testing tests writing",
    "b084f1dd": "location need role specified work",
    "b1d0be27": "job perform",
    "b3d2db6b": "allowed america authorized basis canada citizen eligible employer full future kind legally need needing permanent requiring resident states time transfer united visa work",
    "b5d162b6": "home local number primary secondary",
    "b768b100": "day least",
    "c2d383c6": "1320a 7b adjudicated against alien armed charge charged child code committed conditions controlled crime defined depressant discharged domestic drug element even ever fda federal federally force forces funded general government harassing identified if imprison imprisoned included including ineligible information instructions intimate issued judge justice magistrate marijuana martial member military more narcotic one other otherwise participate partner person probation programs protection received referred sentence shorter stalking state states stimulant subject substance threatening under uniform united usc use violation violence year",
    "c782ae3f": "perform project related",
    "d2a9af4b": "code live write",
    "d3cceadf": "available below date ensure if interview link page part process profile reviewed talent team up url urlplease",
    "d86e4e6e": "afs best describes determine eligibility many option positions require roles specific states united",
    "d9561f6c": "above accordance accurate affect allow answers applicant application authorize background best candidacy checking collected collecting collection company conditions consideration contractor correct dates declaration demographic disclosure discrepancies dismissal disqualification during employed employment eu experience facts factual false falsification federal following forms general given grounds if included including interview job knowledge law lead leads listed misleading misrepresentation name not offer omission omissions onboarding page provided purposes qualifications recruitment regulation rejected release reporting rescission researchers responses result resume selecting stated statements storing subject surveys termination terms titles true truthful understood used user verification withdrawn",
    "dd8266ce": "desired",
    "dfb570d1": "latinx",
    "dfbe0d14": "after consider dd deadline desired forward hired ideal if made mm move new offer passing position process projected selection soonest yyyy",
    "e04f8e1e": "address correctly during free gender interview like personal prefer preferred process use",
    "e737f910": "computer engineering equivalent experience information related relevant science software technology",
    "ed562fc1": "audio comfortable consent consistent evaluation hiring includes internal process team use video",
    "f1824516": "access based below deemed determine eligibility following information law materials meet order position receive require requirements requires responses solely subject technology under used",
    "f1a985ee": "ever states united",
    "f2563efa": "applying before event open opening opportunity person position referred site",
    "f784181b": "3rcj2dvv agree application apply com communication consent data during follow frequency future give help hiring https if informational job like mobile note number opt out permission pertain phone policy privacy process provided providing rates receive receiving recruiting regarding related relation reply send standard status stop time tinyurl up updates use varies view",
    "f7ac6df9": "able australia canada complete either ireland kingdom new present project remotely zealand",
    "fb4ce44f": "acknowledge applicable applicants behalf clearance company completion compliance consent criminal drug either employment if laws make offer offered party performed position receive requires role statement submit submitted successful test third undergo understand upon vendor willing",
    "fd3f390f": "activities auditory chronic click cognitive communication condition consider emotional hearing including information learning life limits major mental mobility more one other person physical seeing speaking status substantially visual"
  };

  // engine/forms/gate.ts
  var norm2 = (s) => s.toLowerCase().replace(/\*|\(required\)|\(optional\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
  function ruleId(re, prefix = "") {
    let h = 2166136261;
    const s = prefix + re.source;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    return h.toString(16).padStart(8, "0");
  }
  var TURN = [
    ["not", /\b(not|cannot|can t|don t|doesn t|didn t|won t|isn t|aren t|wasn t|weren t|haven t|hasn t|hadn t|wouldn t|shouldn t|couldn t|unable|neither|nor)\b/],
    ["never", /\bnever\b/],
    ["no", /\bno\b/],
    ["only", /\bonly\b/],
    ["unless", /\b(unless|except|excluding)\b/],
    ["without", /\bwithout\b/],
    ["revoked", /\b(revok\w*|denied|deny|suspend\w*|rescind\w*|terminat\w*)\b/],
    ["depend", /\b(tied to|depend\w*|contingent|sponsored by|basis of|limited to|restricted to)\b/],
    ["other", /\b(other|another|foreign|second|dual|multiple|more than one|outside)\b/],
    ["spouse", /\b(spouse|husband|wife|dependents?|family members?|relatives?)\b/],
    // a time window ("in the past 10 years", "last 24 months"): her facts have none, except where a rule says
    ["time", /\b(last|past|previous|prior|within( the)?( last| past)?) (\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|few|several)\b ?(\w+ )?(years?|months?|weeks?|yrs)\b/],
    ["employer", /\b(previous|current|former|past|prior|last|most recent|present)( or (previous|current|former|past|prior|last|most recent|present))? (employer|company|job|role|position|employment|organization)\b/]
  ];
  var PLACES = [
    "canada",
    "canadian",
    "united kingdom",
    "uk",
    "britain",
    "british",
    "england",
    "scotland",
    "wales",
    "european union",
    "eu",
    "europe",
    "european",
    "australia",
    "australian",
    "new zealand",
    "ireland",
    "india",
    "indian",
    "germany",
    "german",
    "mexico",
    "mexican",
    "brazil",
    "philippines",
    "singapore",
    "israel",
    "poland",
    "spain",
    "france",
    "netherlands",
    "portugal",
    "romania",
    "ukraine",
    "argentina",
    "colombia",
    "costa rica",
    "chile",
    "peru",
    "japan",
    "china",
    "chinese",
    "south africa",
    "nigeria",
    "kenya",
    "egypt",
    "turkey",
    "italy",
    "sweden",
    "norway",
    "denmark",
    "finland",
    "switzerland",
    "austria",
    "belgium",
    "czech republic",
    "czechia",
    "hungary",
    "serbia",
    "croatia",
    "greece",
    "bulgaria",
    "estonia",
    "latvia",
    "lithuania",
    "uae",
    "united arab emirates",
    "saudi arabia",
    "qatar",
    "pakistan",
    "bangladesh",
    "vietnam",
    "thailand",
    "malaysia",
    "indonesia",
    "korea",
    "taiwan",
    "hong kong",
    "russia",
    "venezuela",
    "iran",
    "cuba",
    "syria",
    "sudan",
    "belarus",
    "north korea",
    "latam",
    "latin america",
    "emea",
    "apac",
    "alabama",
    "alaska",
    "arizona",
    "arkansas",
    "california",
    "colorado",
    "connecticut",
    "delaware",
    "florida",
    "georgia",
    "hawaii",
    "idaho",
    "illinois",
    "indiana",
    "iowa",
    "kansas",
    "kentucky",
    "louisiana",
    "maine",
    "maryland",
    "massachusetts",
    "michigan",
    "minnesota",
    "mississippi",
    "missouri",
    "montana",
    "nebraska",
    "nevada",
    "new hampshire",
    "new jersey",
    "new mexico",
    "new york",
    "north dakota",
    "ohio",
    "oklahoma",
    "oregon",
    "pennsylvania",
    "rhode island",
    "south carolina",
    "south dakota",
    "tennessee",
    "texas",
    "utah",
    "vermont",
    "virginia",
    "washington",
    "west virginia",
    "wisconsin",
    "wyoming"
  ];
  var STOP = new Set("a an the you your yours yourself are is am was were be been being do does did will would can could should shall may might must of to in for with and or on at by from as into about over per via than then that this these those it its it s there here we us our ours they them their i me my mine he she his her what which who whom whose when where how why whether please kindly select choose enter provide indicate specify list share let know tell confirm answer check box field question questions yes no y n n a na optional required mandatory currently current presently now today also any all each every some such so just have has had having get got e g eg ie etc".split(" "));
  var HINTS = /\b(yes (or |and )?no|y n|yes no|no yes|true (or )?false)\b/g;
  var mode;
  function ruleWords(re) {
    const s = re.source;
    let out = "";
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "\\") {
        out += /[a-zA-Z]/.test(s[i + 1] ?? "") ? " " : s[i + 1] ?? "";
        i++;
        continue;
      }
      if (s.startsWith("(?!", i) || s.startsWith("(?<!", i)) {
        let depth = 0;
        let cls = false;
        for (; i < s.length; i++) {
          const ch = s[i];
          if (ch === "\\") {
            i++;
            continue;
          }
          if (cls) {
            if (ch === "]") cls = false;
            continue;
          }
          if (ch === "[") cls = true;
          else if (ch === "(") depth++;
          else if (ch === ")" && --depth === 0) break;
        }
        out += " ";
        continue;
      }
      out += /[a-z0-9 ]/i.test(s[i]) ? s[i] : " ";
    }
    return " " + out.toLowerCase().replace(/\s+/g, " ").trim() + " ";
  }
  var cache = /* @__PURE__ */ new Map();
  function info(re, prefix) {
    const id = ruleId(re, prefix);
    let i = cache.get(id);
    if (!i) {
      const words = ruleWords(re);
      i = { words, turns: new Set(TURN.filter(([, t]) => t.test(words)).map(([k]) => k)) };
      cache.set(id, i);
    }
    return { id, ...i };
  }
  function named(w, words) {
    if (words.includes(` ${w} `)) return true;
    for (let j = w.length - 1; j >= 4; j--) if (words.includes(` ${w.slice(0, j)} `)) return true;
    return false;
  }
  var PHRASES = /\b(n a )?if not applicable\b|\bif not\b(?! applicable)|\bnot applicable\b|\bif applicable\b|\b(including )?(but )?not limited to\b|\bif (you are )?not (currently )?(local|based|located|living)( (in|to|near))?\b|\bwithout (any )?restrictions?\b|\b(or )?(enter|type|write|put) n a if .*$/g;
  var FOLLOW_UP = /^(\W*)(if (yes|so|applicable|referred)\b|if not,|(enter|type|write|put) .*\bn ?\/? ?a\b)/i;
  function gateFail(label, re, prefix = "", opts = {}, company = "") {
    if (opts.off) return void 0;
    const base = info(re, prefix);
    const r = { ...base, words: base.words + (opts.words ?? "") + " " + norm2(company) + " " };
    const allow = new Set(opts.allow ?? []);
    const raw = label.replace(/\s+/g, " ").trim();
    const sentences = raw.split(/(?<=[.?!])\s+(?=\S)/).filter((x) => /[a-z]{2}/i.test(x));
    if (sentences.length > 1 && !allow.has("if") && !r.words.includes(" if ") && sentences.some((x) => !FOLLOW_UP.test(x) && /\b(if|unless|only|except|provided|should answer|answer (yes|no)|when)\b/i.test(x))) return "a condition in another sentence";
    if (raw.split("?").slice(1, -1).some((x) => !FOLLOW_UP.test(x.trim()) && (x.match(/[a-z]{2,}/gi) ?? []).length >= 3) && !allow.has("two")) return "two questions";
    const k = " " + norm2(raw).replace(HINTS, " ").replace(PHRASES, " ") + " ";
    for (const [name, t] of TURN) if (t.test(k) && !r.turns.has(name) && !allow.has(name)) return `the word "${t.exec(k)[0]}"`;
    const usOr = /\b(US|U\.S\.?|USA|United States|America)\b/.test(raw) && /\bor\b/.test(k) && !/\band\b/.test(k);
    if (!allow.has("place") && !usOr) {
      for (const p of PLACES) if (k.includes(` ${p} `) && !r.words.includes(` ${p} `)) return `the place "${p}"`;
    }
    const left = [...new Set(k.split(" ").filter((w) => w.length > 1 && !/^\d+$/.test(w) && !STOP.has(w) && !named(w, r.words)))];
    if (mode?.record) {
      mode.record(r.id, left);
      return void 0;
    }
    const v = VOCAB[r.id];
    const known = v ? new Set(v.split(" ")) : /* @__PURE__ */ new Set();
    const unknown = left.filter((w) => !known.has(w));
    return unknown.length ? `words the rule was not written for: ${unknown.slice(0, 4).join(", ")}` : void 0;
  }

  // engine/forms/facts.ts
  var n = questionKey;
  var YES = YES_OPTS;
  var NO = NO_OPTS;
  var DECLINE = [/\b(prefer not|don t wish|do not wish|choose not|decline|not to (say|disclose|answer)|rather not)\b/];
  function yn(q, yes) {
    if (q.options?.length) {
      const o = chooseOption(q.options, yes ? YES : NO);
      return o ? { kind: "value", value: o, source: "facts" } : void 0;
    }
    if (q.type === "checkbox") return yes ? { kind: "value", value: "true", source: "facts" } : { kind: "skip", reason: "unchecked (facts)" };
    return { kind: "value", value: yes ? "Yes" : "No", source: "facts" };
  }
  var tri = (q, v) => v === "yes" ? yn(q, true) : v === "no" ? yn(q, false) : void 0;
  var val = (q, v, want) => {
    if (!v) return void 0;
    if (!q.options?.length) return { kind: "value", value: v, source: "facts" };
    const o = chooseOption(q.options, want ?? [new RegExp(`^${n(v)}$`), new RegExp(`\\b${n(v)}\\b`)]);
    return o ? { kind: "value", value: o, source: "facts" } : void 0;
  };
  function yearBand(options, years2) {
    const fits = [];
    for (const o of options) {
      const k = n(o);
      if (/\b(months?|mos?|weeks?|days?)\b/.test(k)) continue;
      let lo, hi;
      let m;
      if (/^(none|no experience|0)$/.test(k) || /^none\b/.test(k)) [lo, hi] = [0, 0];
      else if ((m = /\b(less than|under|fewer than|below) (\d+)/.exec(k)) || (m = /^<\s*(\d+)/.exec(o.trim()))) [lo, hi] = [0, Number(m[m.length - 1]) - 0.01];
      else if (m = /\b(more than|over|above) (\d+)/.exec(k)) [lo, hi] = [Number(m[2]) + 0.01, Infinity];
      else if ((m = /^(\d+)\s*\+/.exec(o.trim())) || (m = /\b(\d+) (or more|and above|plus)\b/.exec(k))) [lo, hi] = [Number(m[1]), Infinity];
      else if (m = /\b(\d+)\s*(?:-|to)\s*(\d+)\b/.exec(o.replace(/–/g, "-"))) [lo, hi] = [Number(m[1]), Number(m[2]) + 0.99];
      else if (m = /^(\d+)( years?)?$/.exec(k)) [lo, hi] = [Number(m[1]), Number(m[1]) + 0.99];
      if (lo === void 0 || hi === void 0) continue;
      if (years2 >= lo && years2 <= hi) fits.push([o, hi - lo, lo]);
    }
    fits.sort((a, b) => a[1] - b[1] || b[2] - a[2]);
    return fits[0]?.[0];
  }
  var SKILLS = [
    [/\bselenium\b/, "selenium"],
    [/\bplaywright\b/, "playwright"],
    [/\b(javascript|typescript|js|ts)\b/, "jsts"],
    [/\bjava\b/, "java"],
    [/\bpython\b/, "python"],
    [/\b(jmeter|performance|load)\b/, "perf"],
    [/\bapi\b|\bapis\b|\brest\b/, "api"],
    [/\bsql\b|\bdatabase\b/, "sql"],
    [/\bci ?cd\b|\bjenkins\b|\bpipelines?\b/, "cicd"],
    [/\bmanual\b/, "manual"],
    [/\b(ai|gen ai|genai|llm)\b/, "ai"],
    [/\b(automation|automated|sdet)\b/, "automation"],
    [/\b(qa|quality|testing|tester|test)\b/, "qa"]
  ];
  var YEAR_WORDS = new Set(
    "how many years long have has had you your of experience exp do does did in with as a an the and or total overall relevant professional hands on handson writing write maintaining maintain building build built designing working work worked using use used doing test tests testing tester automation automated automating software qa quality assurance engineering engineer engineers sdet strategy strategies framework frameworks scripts script production paid job role roles career industry field level selenium playwright java javascript typescript js ts python jmeter performance load api apis rest sql database databases ci cd jenkins pipeline pipelines manual ai gen genai llm web ui end to e2e e integration regression functional written part internship co op coursework personal projects yourself that includes include including at least more than plus".split(" ")
  );
  function years(q, f) {
    const k = n(q.label);
    if (!/\b(how many years|years of|how long have you|number of years|years experience)\b/.test(k) && !/^(years of experience|experience in years|experience years)$/.test(k)) return void 0;
    if (!f.years) return void 0;
    if (k.split(" ").some((w) => w && !YEAR_WORDS.has(w) && !/^\d+$/.test(w))) return void 0;
    const named2 = [...new Set(SKILLS.filter(([re]) => re.test(k)).map(([, s]) => s))];
    const all = named2.length ? named2.map((s) => f.years[s]) : [f.years.qa];
    const y = all[0];
    if (y === void 0 || all.some((x) => x !== y)) return void 0;
    if (q.options?.length) {
      const o = yearBand(q.options, y);
      return o ? { kind: "value", value: o, source: "facts" } : void 0;
    }
    return { kind: "value", value: String(y), source: "facts" };
  }
  var LANGS = ["english", "turkish", "spanish", "french", "german", "portuguese", "italian", "russian", "ukrainian", "polish", "dutch", "arabic", "hindi", "chinese", "mandarin", "cantonese", "japanese", "korean", "vietnamese", "hebrew", "greek"];
  var HOME_AREA = /\b(raleigh|durham|cary|chapel hill|research triangle|triangle area|morrisville|apex|wake forest|garner|wake county)\b/;
  var HOME = { test: (k) => HOME_AREA.test(k) || /\b(north carolina|nc)\b/.test(k) && (/\bstates?\b/.test(k) || !/\b(?!(in|of|to|the|at|near|within|from|based|located|live|living|reside|residing|currently|state|states|area|our|an?|and|or|following|either)\b)[a-z]{3,} (nc|north carolina)\b/.test(k.replace(HOME_AREA, " "))) };
  var ABROAD = /\b(china|mainland|russia|beijing|shanghai|moscow|london|uk|united kingdom|england|toronto|vancouver|montreal|canada|dublin|ireland|berlin|munich|germany|amsterdam|netherlands|paris|france|madrid|spain|lisbon|warsaw|poland|bangalore|bengaluru|hyderabad|pune|india|singapore|sydney|melbourne|australia|tel aviv|israel|mexico city|sao paulo|tokyo|manila|krakow)\b/;
  var PLACE_Q = /\b(office|onsite|on site|in person|in office|hybrid|commut\w*|local to|located in|based in|live in|living in|reside in)\b|\b(?!(your|my|the|this|that|an?|any|of|focus|expertise|technical|functional|subject|key|following|problem|same|each|every|one|which|what)\b)\w+ area\b/;
  var CONSENT_OK = /\b(misrepresentation|falsification|false (statements|information)|omissions? of facts)\b|\bterms\b|\b(collect\w*|stor\w*|process\w*) (and \w+ )?(my|your) (responses|answers)\b|\b(information|answers|statements|responses|details)\b.*\b(true|accurate|correct|complete|truthful)\b|\b(true|accurate|correct|complete|truthful)\b.*\b(information|answers|statements)\b|\bprivacy (policy|notice|statement)\b|\bterms (of (use|service)|and conditions of (use|this (site|website|portal))|and conditions)\b|\b(process\w*|use|collect\w*|stor\w*|shar\w*) (of )?(my|your) (personal )?(information|data)\b|\bpersonal (information|data)\b|\bdata (protection|processing)\b|\bgdpr\b|\bauthorize (the )?investigation of (all )?statements\b|\bi will complete the eeo\b|^affirmation$|^acknowledge(ment)?$/;
  var CONSENT_BIND = /\bterms (and conditions )?of (employment|(the |this |your )?(employment|offer|contract))\b|\bemployment (contracts?|agreements?|at will)\b|\bat will\b|\bcontracts?\b|\bcontractor agreements?\b|\baccept (the|this|our) offer\b|\bagreements?\b|\bbound by\b|\barbitration\b|\bnon ?disclosure\b|\bnda\b|\bnon ?compet\w*|\bseverance\b/;
  var TIME_NOW = /\b(currently|presently|right now|at present|these days|today)\b/;
  var TIME_WINDOW = /\b(last|past|previous|prior|recent|within( the)?( last| past)?) (\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|few|several)\b ?(\w+ )?(years?|months?|weeks?|days?|yrs)\b/;
  var NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20 };
  function withinFive(k) {
    const m = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty) (years?|yrs|months?)\b/.exec(k);
    if (m) {
      const v = /^\d+$/.test(m[1]) ? Number(m[1]) : NUMW[m[1]];
      return m[2].startsWith("month") ? v <= 60 : v <= 5;
    }
    return /\b(currently|presently|now|active duty|are you (a )?(member|serving))\b/.test(k);
  }
  var CONSENT_NO = /\b(i|we|you)( hereby)? (do not|don t|decline|refuse|withdraw|object|will not|won t|no longer|disagree)\b|^(no|do not|don t|decline|disagree)\b|\bopt out\b/;
  var KIND_OF_BUSINESS = /^(software|consulting|robotics|health|healthcare|medical|technology|tech|systems?|solutions?|financial|finance|fintech|saas|startup|government|federal|defen[cs]e|staffing|insurance|media|gaming|game|energy|retail|ecommerce|e commerce|banking|bank|biotech|pharma\w*|telecom\w*|automotive|manufacturing|logistics|marketing|advertising|security|cybersecurity|cloud|data|ai|hardware|engineering|construction|education|edtech|legal|travel|hospitality|nonprofit|public|private|fortune|global|large|small|similar|competing|competitor|different|other|previous|tech\w*|it|us|u s|american|consumer|enterprise|b2b|b2c)$/;
  var CONSENT_ABOUT_HER = /\b(i am|i m)( an?| the| currently| not| now)* (\w+ )?(applicant|employee|resident|citizen|member|veteran|student|contractor|located|based|living|over|under|eligible|authori[sz]ed|national)\b/;
  var DID = [
    [/\b(design\w*|build\w*|built|implement\w*|architect\w*|lead\w*|maintain\w*)\b.*\b(test )?automation frameworks?\b|\bautomated test frameworks?\b|\btest automation frameworks?\b/, "frameworks"],
    [/\btest strateg\w*\b/, "strategy"],
    [/\b(quality )?metrics\b|\bdefect data\b/, "metrics"],
    [/\blead\w* quality initiatives\b|\b(release )?risks? to (technical and business )?stakeholders\b/, "leadQuality"],
    [/\b(api and ui|ui and api) (testing|automation)\b|\bautomated api and ui\b/, "apiUi"],
    [/\b(ci ?cd|pipelines?)\b|\btriggered by commits\b|\bwithout manual execution\b/, "cicd"],
    [/\b(performance|load) test\w*\b/, "performance"],
    [/\b(aws|azure|gcp|google cloud|cloud platforms?)\b/, "cloud"],
    [/\bhl7\b|\bfhir\b/, "fhir"],
    [/\b(golang|go|rust)\b/, "goRust"],
    [/\benterprise applications?\b/, "enterprise"],
    [/\bai\b.*\b(entire|whole|full|end to end)\b.*\b(life ?cycle)\b/, "aiLifecycle"],
    [/\blegacy code\w*\b/, "legacy"],
    [/\b(crypto\w*|wallets?|dex|dexs|blockchain|web3)\b/, "crypto"],
    [/\b(young children|education products|learning products|edtech)\b/, "eduProducts"]
  ];
  var FACT_RULES = [
    // her answer to this exact question (company specific)
    [/./, (q, f) => {
      const v = f.byQuestion?.[n(q.label)];
      if (v === void 0) return void 0;
      if (!q.options?.length) return q.type === "checkbox" ? /^(yes|evet|true)$/i.test(v) ? { kind: "value", value: "true", source: "facts" } : { kind: "skip", reason: "unchecked (facts)" } : { kind: "value", value: v, source: "facts" };
      const o = q.options.find((x) => x === v) ?? q.options.find((x) => n(x) === n(v));
      return o ? { kind: "value", value: o, source: "facts" } : void 0;
    }, { off: true }],
    // legal history (one employer asked eleven of these): all No when she said so
    [
      /\b(convicted|felony|misdemeanor|fugitive|indictment|court order|restraining|dishonorabl\w*|mental (defective|institution)|unlawful user|addicted|debarred|excluded by the oig|illegally or unlawfully)\b/,
      (q, f) => f.legalAllNo ? yn(q, false) : void 0,
      { allow: ["other", "not", "two", "time"] }
    ],
    [/\badmitted to the (united states|u s) under a nonimmigrant visa\b/, (q) => yn(q, false)],
    // US citizen (profile)
    // SMS before consent boxes
    // a box that asks the opposite ("Opt out of text messages", "Stop text messages") is hers (eighth review A5);
    // the usual "reply STOP to opt out" / "you can opt out at any time" inside a consent text does not count
    [/\bsms\b|\btext messag\w*|\btext you\b|\btexting\b|\bvia text\b|\bcontacted by text\b/, (q, f) => {
      if (f.sms === void 0) return void 0;
      const k = n(q.label).replace(/\b(reply|text|send|msg|message)( the word)? stop\b[^.]*?\b(to )?(opt out|unsubscribe|cancel|end|stop)\b( at any time)?/g, " ").replace(/\bto (opt out|unsubscribe|cancel)\b[^.]*?\b(reply|text|send)( the word)? stop\b/g, " ").replace(/\b(you )?(can|may) (opt out|unsubscribe|cancel)( of [a-z ]+?)?( at any time)?\b/g, " ").replace(/\bopt out at any time\b/g, " ");
      if (/\bopt(ing|ed)? ?out\b|\bstop\b|\bunsubscribe\w*\b|\bdo not\b|\bdon t\b|\bno longer\b|\bdecline\b|\bwithdraw\w*\b|\bunless\b/.test(k)) return void 0;
      return yn(q, f.sms);
    }],
    [/\bhow did you (first |initially )?(hear|learn|find out|find)\b|\bwhere did you (first )?(hear|find|learn|see)\b|^(job |referral )?source$|^how did you hear/, (q, f) => {
      if (!f.heardFrom || /\b(cause|bug|issue|problem|root|defect|flaky|error|failure)\b/.test(n(q.label))) return void 0;
      const want = {
        // LinkedIn alone, not "LinkedIn Recruiter reached out" or "Social Media (LinkedIn, Facebook)" (sixth review B12)
        LinkedIn: [/^linked ?in$/, /^linked ?in (job )?(posting|post|ad|board|jobs?)$/],
        "Company website": [/\b(company|careers?) (web ?site|page|site)\b/, /\bcareers? page\b/, /^(our |company )?web ?site$/],
        // a job board in general, not Indeed by name (eighth review A9)
        "Job board": [/^job (sites?|boards?)$/, /^(online )?job (sites?|boards?|search)\b/, /\b(another|other|online) (online )?job (sites?|boards?)\b/, /\bjob (sites?|boards?|search)\b/, /\bjob posting on a site\b/]
      };
      if (!q.options?.length) return { kind: "value", value: f.heardFrom, source: "facts" };
      const o = chooseOption(q.options, want[f.heardFrom] ?? []);
      return o ? { kind: "value", value: o, source: "facts" } : void 0;
    }],
    // background check / drug test
    [/\bbackground (check|screen\w*|investigation)\b|\breference checks?\b|\bcheck of (their|your) background\b/, (q, f) => f.backgroundCheck === void 0 || !q.options?.length && q.type !== "checkbox" && /\b(date|when can|how soon|explain|describe)\b/.test(n(q.label)) || q.type === "textarea" ? void 0 : yn(q, f.backgroundCheck), { allow: ["if"] }],
    [/\bdrug (test\w*|screen\w*)\b/, (q, f) => f.drugTest === void 0 ? void 0 : yn(q, f.drugTest)],
    // security clearance
    [/\bclassified environment\b/, (q, f) => f.clearanceEligible === void 0 ? void 0 : q.options?.length ? val(q, "0", [/^0$/, /^none$/, /^0 years?$/]) : { kind: "value", value: "0", source: "facts" }],
    [/\bclearance\b/, (q, f) => {
      const k = n(q.label);
      const opts = q.options ?? [];
      if (/\b(denied|revok\w*|suspend\w*|terminat\w*|lost|expired)\b/.test(k)) return void 0;
      if (!/\b(eligib\w*|obtain\w*|able to (get|obtain)|willing|qualify|could you (get|obtain)|apply for)\b/.test(k))
        return opts.length ? val(q, "None", [/^none$/, /^no active clearance$/, /\bno (active )?clearance\b/, /^no$/]) : { kind: "value", value: "None", source: "facts" };
      if (!f.clearanceEligible || f.clearanceEligible === "ask") return void 0;
      const yes = f.clearanceEligible === "yes";
      if (opts.length) {
        const o = chooseOption(opts, yes ? [/\bi am eligible\b(?!.*\b(but|not|only|if)\b)/, ...YES] : [/\bineligible\b/, ...NO]);
        return o ? { kind: "value", value: o, source: "facts" } : void 0;
      }
      return yn(q, yes);
    }, { allow: ["if", "not", "two"] }],
    // non-compete and other agreements that restrict her
    [
      /\bnon ?compet\w*|\brestrictive covenants?\b|\bnon ?solicit\w*|\bpost employment restrictions\b|\b(agreements?|obligations?|commitments?|covenants?)\b.*\b(restrict|imped|interfer|preclud|limit|prohibit)\w*|\bbound by any agreements?\b/,
      // a question that also names confidentiality / NDA agreements: she may have one, so it is hers to answer
      (q, f) => f.nonCompete === void 0 || q.type === "textarea" || /\b(confidentiality|non ?disclosure|nda|proprietary information|dod|ethics|government|tell us|explain|describe|details|if (you (select|selected|answered) )?yes)\b/.test(n(q.label)) ? void 0 : yn(q, f.nonCompete),
      { allow: ["employer", "other", "two"] }
    ],
    // worked for this company before
    [/\b(worked|work|been employed|employed|been an employee)\b.*\b(for|at|by|with)\b|\b(previous|former|current) .*\bemployee\b|\bunder a different name\b|\bas a contractor\b/, (q, f, c) => {
      const k = n(q.label);
      if (/\b(projects? (with|for)|clients?|on behalf of|at your current employer|vendors?|contractor for|through (an?|your) (agency|employer|vendor))\b/.test(k)) return void 0;
      const co = n(c.job.company).split(" ").filter((w) => w.length > 2 && !/^(inc|llc|ltd|corp|the|company|group|technologies|services)$/.test(w))[0];
      const initials = n(c.job.company).split(" ").filter((w) => w && !/^(inc|llc|ltd|corp|the|of|and)$/.test(w)).map((w) => w[0]).join("");
      const aboutThem = co && new RegExp(`\\b${co}\\b`).test(k) || initials.length >= 2 && new RegExp(`\\b${initials}\\b`).test(k) || /\b(us|our company|this company|subsidiar\w*|affiliat\w*)\b/.test(k) || !!co && new RegExp(`\\ban? ${co}( \\w+)? company\\b`).test(k) || /\ban? ([A-Z][\w&.-]*) company\b/.test(q.label) && !KIND_OF_BUSINESS.test(n(/\ban? ([A-Z][\w&.-]*) company\b/.exec(q.label)[1]));
      if (!aboutThem || /\bhave you (ever )?(previously )?(applied|interviewed)\b|\breferr|\brelat(ed|ive)|\bfamily\b/.test(k)) return void 0;
      if (q.type === "textarea" || /\bworked with\b/.test(k) && !/\bworked with us\b/.test(k)) return void 0;
      if (f.otherEmployers === void 0) return void 0;
      const mine = [...f.resumeEmployers ?? [], ...f.otherEmployers].map((e) => n(e));
      if (mine.some((e) => e && (n(c.job.company).includes(e) || e.includes(n(c.job.company))))) return void 0;
      if (/\bcontractor\b/.test(k) && q.options?.length) return val(q, "No", [/^no$/]);
      return yn(q, false);
    }, { allow: ["employer", "other", "two", "if", "time"] }],
    [/\b(relat(ed|ive|ives)|family|spouses?|in ?laws?|close personal relationships?)\b.*\b(work\w*|employ\w*|employees?|staff)\b/, (q, f) => {
      if (f.relativesAtCompanies !== "no") return void 0;
      if (!q.options?.length && q.type !== "checkbox" && /\b(name|specify|list)\b/.test(n(q.label))) return q.required ? { kind: "value", value: "N/A", source: "facts" } : { kind: "skip", reason: "no relatives there (facts)" };
      return yn(q, false);
    }, { allow: ["spouse", "if", "employer", "not", "two"] }],
    [/\breferr(ed|al)\b/, (q, f) => {
      if (f.referred !== "no") return void 0;
      if (!q.options?.length && q.type !== "checkbox" && (/\b(name|who|code|email|e mail|id)\b/.test(n(q.label)) || !/^(were|was|are|have|did|do|is)\b/.test(n(q.label))))
        return q.required ? { kind: "value", value: "N/A", source: "facts" } : { kind: "skip", reason: "not referred (facts)" };
      return yn(q, false);
    }],
    [/\b(armed forces|reserves|national guard|military)\b|\bemployed by any (u s |us )?(federal|state)\b/, (q, f) => (
      // the fact covers the last five years: only a question about five years or less, or about now (seventh review B4)
      f.militaryOrGov5y === void 0 || /\b(spouse|family member|dependent|support\w*|missions?|allied)\b/.test(n(q.label)) || !withinFive(n(q.label)) ? void 0 : yn(q, f.militaryOrGov5y)
    ), { allow: ["time"] }],
    [/\binterview\b.*\brecord\w*|\brecord\w*\b.*\binterview\b/, (q, f) => f.interviewRecording === void 0 ? void 0 : yn(q, f.interviewRecording)],
    // relocation assistance (the relocation rule in answers.ts leaves these out)
    [/\brelocation (assistance|package|support|help|benefits?)\b/, (q, f) => tri(q, f.relocationAssistance) ?? (f.prefersRelocationHelp && /\b(need|require)\b/.test(n(q.label)) ? yn(q, false) : void 0)],
    [/\btravel\b/, (q, f) => {
      if (f.travelPercent === void 0 || q.options?.some((o) => /%/.test(o))) return void 0;
      if (!q.options?.length && q.type !== "checkbox" && (/%|\bpercent\w*\b|\bhow much\b/.test(q.label.toLowerCase()) && !/(\d{1,3})\s*%/.test(q.label))) return { kind: "value", value: `Up to ${f.travelPercent}%`, source: "facts" };
      if (q.type === "textarea") return void 0;
      const p = /(\d{1,3})\s*%/.exec(q.label);
      return yn(q, f.travelPercent > 0 && (!p || Number(p[1]) <= f.travelPercent));
    }, { allow: ["other"] }],
    // employment type
    [/^(?!.*\b(1099|c2c|corp to corp)\b)(?=.*\bw ?2\b)/, (q, f) => q.type === "textarea" ? void 0 : f.employment ? yn(q, f.employment.some((e) => e === "fulltime" || e === "contract-w2")) : void 0],
    [/\bc2c\b|\bcorp to corp\b/, (q, f) => q.type === "textarea" || /\brate\b/.test(n(q.label)) ? void 0 : f.employment ? yn(q, f.employment.includes("c2c")) : void 0],
    [/\b1099\b|\bindependent contractor\b|\bindividual contractor\b/, (q, f) => {
      if (!f.employment || q.type === "textarea" || /\brate\b/.test(n(q.label)) && !q.options?.length) return void 0;
      if (q.options?.length) return val(q, "Individual contractor", [/\bindividual\b/, /\bindependent\b/, /\bmyself\b/]);
      return yn(q, f.employment.includes("1099"));
    }],
    [/\b(expected|desired|target) (hourly )?rate\b|\bhourly rate\b|\brate in usd\b/, (q, f) => {
      if (!f.hourlyRate) return void 0;
      if (q.options?.length) {
        const o = q.options.find((x) => {
          const m = /(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/.exec(x.replace(/,/g, ""));
          return m && Number(m[1]) <= f.hourlyRate && f.hourlyRate <= Number(m[2]);
        });
        return o ? { kind: "value", value: o, source: "facts" } : void 0;
      }
      return { kind: "value", value: q.type === "number" ? String(f.hourlyRate) : `$${f.hourlyRate} per hour`, source: "facts" };
    }],
    [/\b(current|previous|prior|last|most recent|present)\b( \w+){0,2} (salary|compensation|pay|wage)\b(?!.*\b(expect\w*|desired|range|requirement)\b)/, (q, f) => {
      if (!f.currentSalary) return void 0;
      const digits = f.currentSalary.replace(/[^0-9]/g, "");
      return q.type === "number" ? digits ? { kind: "value", value: digits, source: "facts" } : void 0 : q.options?.length ? void 0 : { kind: "value", value: f.currentSalary, source: "facts" };
    }, { allow: ["employer"] }],
    [/^county$|\bcounty of residence\b|\b(what|which) county\b|^county - address/, (q, f) => val(q, f.county, f.county ? [new RegExp(`^${n(f.county)}$`), new RegExp(`^${n(f.county).replace(/ county$/, "")}( county)?$`)] : void 0)],
    // EEO extras
    [/\bpronouns?\b/, (q, f) => q.options?.length ? (() => {
      const o = chooseOption(q.options, f.pronouns ? [/^she ?her$/, /\bshe ?her\b/] : DECLINE);
      return o ? { kind: "value", value: o, source: "facts" } : void 0;
    })() : f.pronouns ? { kind: "value", value: f.pronouns, source: "facts" } : void 0],
    [/\bsexual orientation\b/, (q, f) => q.options?.length ? (() => {
      const o = chooseOption(q.options, f.orientation ? [new RegExp(`^${n(f.orientation)}$`), /^straight\b/] : DECLINE);
      return o ? { kind: "value", value: o, source: "facts" } : void 0;
    })() : void 0],
    // languages
    [/\benglish\b.*\b(proficien\w*|level|fluen\w*)|\b(proficien\w*|level|fluen\w*)\b.*\benglish\b/, (q, f) => val(q, f.english, f.english ? [new RegExp(`^${n(f.english)}`), new RegExp(`\\b${n(f.english)}\\b`)] : void 0)],
    [/\b(languages?)\b.*\b(speak|fluent\w*|fluently)\b|\bwhat languages\b/, (q, f) => f.languages?.length && !q.options?.length ? { kind: "value", value: f.languages.join(", "), source: "facts" } : void 0],
    [new RegExp(`\\b(proficien\\w*|fluen\\w*|speak)\\b.*\\b(${LANGS.join("|")})\\b`), (q, f) => {
      if (!f.languages?.length || q.options?.length && !chooseOption(q.options, YES)) return void 0;
      const k = n(q.label);
      const asked = LANGS.filter((l) => new RegExp(`\\b${l}\\b`).test(k));
      if (!asked.length) return void 0;
      const mine = f.languages.map((l) => n(l));
      if (/\b(intermediate|advanced|beginner|native|level|or higher|or above|a1|a2|b1|b2|c1|c2|professional proficiency|or have)\b/.test(k)) return void 0;
      const either = new RegExp(`\\b(${LANGS.join("|")}) or (${LANGS.join("|")})\\b`).test(k);
      return yn(q, either ? asked.some((l) => mine.includes(l)) : asked.every((l) => mine.includes(l)));
    }],
    [/\b(what|which) ai (tools?|development tools?|assistants?)\b|\bai tools? (do|have) you (use|used)\b/, (q, f) => f.aiTools && !/\bhow do you validate\b|\bhave you also\b|\band (what|how|why)\b|\bexample/.test(n(q.label)) ? { kind: "value", value: f.aiTools, source: "facts" } : void 0],
    // education
    [/^(highest )?(degree|level of education|education level|highest qualification( held)?|degree obtained( in progress)?|highest degree( earned| obtained)?)$|^highest (level of )?education( achieved| completed| level)?$|^(what is|what s) (the |your )?highest (level of )?(education|degree)( (level|you have))?( (completed|obtained|achieved|earned))?$/, (q, f) => {
      const d = f.degree;
      if (!d?.level) return void 0;
      if (!q.options?.length) return { kind: "value", value: d.level, source: "facts" };
      const bachelor = /bachelor/i.test(d.level);
      const DONE = String.raw`(?!.*\b(no degree|coursework|courses|incomplete|in progress|pursuing|currently|some|partial|enrolled|working towards?|candidate)\b)`;
      const want = bachelor ? [/^bachelor s( degree)?$/, new RegExp(String.raw`^${DONE}bachelor s\b`), new RegExp(String.raw`^${DONE}(\w+ )?bachelor`), /^b ?sc$|^bs$|^b s$/] : /master/i.test(d.level) ? [/^master s( degree)?$/, new RegExp(String.raw`^${DONE}(\w+ )?master`), /^m ?s$/] : [new RegExp(String.raw`^${DONE}.*(doctor|phd)`)];
      const o = chooseOption(q.options, want);
      return o ? { kind: "value", value: o, source: "facts" } : void 0;
    }],
    [/^(school|school name|university|college|institution|school or university|name of (school|university|institution))$/, (q, f) => val(q, f.degree?.school, f.degree?.school ? [new RegExp(`^${n(f.degree.school)}$`), new RegExp(`\\b${n(f.degree.school).split(" ")[0]}\\b`), /^other\b/] : void 0)],
    [/^(discipline|major|field of study|area of study|area of study major|course of study|degree field)$/, (q, f) => val(q, f.degree?.field, f.degree?.field ? [new RegExp(`^${n(f.degree.field)}$`)] : void 0)],
    [/\bgraduation (year|date)\b|\byear of graduation\b|^(year )?graduated$/, (q, f) => q.type === "textarea" || /\b(history|school|degree|institution)\b/.test(n(q.label)) ? void 0 : val(q, f.degree?.year)],
    [/^school location\b|\bschool (city|country)\b/, (q, f) => val(q, f.degree?.city)],
    [/^did you graduate$/, (q, f) => f.degree?.level ? yn(q, true) : void 0],
    [/^school type$/, (q, f) => f.degree?.level && q.options?.length ? val(q, "University", [/^universit/, /^(college|university)$/, /\buniversit/, /^college$/]) : void 0],
    [/\b(hold|have)\b.*\bbachelor s?( degree)?\b|^bachelor s? degree in\b/, (q, f) => {
      const d = f.degree;
      if (!d?.usEquivalent || !d.level) return void 0;
      if (/\b(relevant|related|computer|engineering|information technology)\b/.test(n(q.label)) && !d.relevant && !/\b(comput|software|information|engineer)/i.test(d.field ?? "")) return void 0;
      return yn(q, true);
    }],
    // years per skill (options are year bands)
    [/./, (q, f) => years(q, f), { words: " how many years long number experience " + SKILLS.map(([re]) => ruleWords(re)).join(" ") }],
    // her industries, team lead, accessibility, mobile: only plain "do you have / have you" yes-no questions
    [/^(do you have|have you|are you)\b(?!.*\b(tax|accounting|calculations?|spreadsheets?|excel|regulations?|reconciliation|standards?|interoperability|hl7|fhir|compliance|hipaa)\b).*\b(fintech|finance|financial (services|industry|sector|institutions?|products?)|banking|insurance|health ?care|healthcare|saas|software as a service|start ?up|early stage|medical device|samd)\b/, (q, f) => {
      if (!f.industries || q.type === "text" || q.type === "textarea") return void 0;
      const k = n(q.label);
      if (/\b\d+\s*\+?\s*(years?|yrs|months?)\b|\b(at least|more than|over|minimum of) \w+ (years?|yrs)\b/.test(k) || TIME_NOW.test(k) || TIME_WINDOW.test(k) || !/\b(experience\w*|worked|working|background|industry|domain|sector|space)\b/.test(k)) return void 0;
      const twoAll = !/\bor\b/.test(k);
      const has = (re) => f.industries.some((i) => re.test(i));
      const asked = [];
      if (/\b(fintech|finance|financial|banking)\b/.test(k)) asked.push(has(/fintech/));
      if (/\binsurance\b/.test(k)) asked.push(has(/insurance/));
      if (/\bhealth ?care\b|\bhealthcare\b/.test(k) && !/\bmedical device|samd\b/.test(k)) asked.push(has(/health/));
      if (/\bsaas\b|\bsoftware as a service\b/.test(k)) asked.push(has(/saas/));
      if (/\bstart ?up\b|\bearly stage\b/.test(k)) asked.push(has(/startup/));
      if (/\bmedical device\b|\bsamd\b/.test(k)) asked.push(has(/samd/));
      return asked.length ? yn(q, twoAll ? asked.every(Boolean) : asked.some(Boolean)) : void 0;
    }, { allow: ["other"] }],
    // "hands-on testing myself" vs "planned and led test cycles for other testers"
    [/\bdirects? other testers\b|\b(led|lead|leading|directed|managed)\b.*\btesters\b/, (q, f) => {
      if (!f.ledTeams || !q.options?.length || chooseOption(q.options, YES)) return void 0;
      const o = chooseOption(q.options, f.ledTeams === "lead" ? [/\b(planned|led|lead|directed)\b/] : [/\bhands on testing myself\b/, /\bhands on\b(?!.*\b(led|lead|planned)\b)/]);
      return o ? { kind: "value", value: o, source: "facts" } : void 0;
    }],
    [/\b(led|lead|leading|directed|directing|managed|managing)\b.*\b(testers|test team|qa team|team of|qa engineers|other testers)\b/, (q, f) => !f.ledTeams || q.options?.some((o) => !/^(yes|no)\b/i.test(o)) ? void 0 : yn(q, f.ledTeams === "lead")],
    [/^(do you have|have you)\b.*\b(wcag|section 508|accessibility)\b/, (q, f) => f.accessibility === void 0 || q.type === "textarea" || q.type === "text" || q.label.includes(",") || /\b(remediat\w*|fixing)\b/.test(n(q.label)) ? void 0 : yn(q, f.accessibility)],
    [/^(do you have|have you)\b.*\bmobile (app )?test\w*\b/, (q, f) => f.mobile ? yn(q, f.mobile !== "none") : void 0],
    // her full address (the profile street has no house number)
    [/^(your )?(physical|legal|home|mailing|residential|permanent|current) address$|^what is your (physical|home|legal|mailing|current) address$|^full address$/, (q, f) => f.address && !q.options?.length ? { kind: "value", value: f.address, source: "facts" } : void 0],
    [/^(what|which) (test |testing )?(automation )?(tools|frameworks|testing frameworks|test frameworks|automation tools)( have you| do you)( primarily| mostly)? (worked with|used|use)\b|^(what|which) testing frameworks have you\b/, (q, f) => f.tools && !q.options?.length ? { kind: "value", value: f.tools, source: "facts" } : void 0],
    [/^(what|which) programming languages (are you|do you)\b/, (q, f) => f.testLanguages && !q.options?.length ? { kind: "value", value: f.testLanguages, source: "facts" } : void 0],
    [/\b(which|what) (programming )?language do you (write|use) (most|mostly)\b|\blanguage do you write most of your test code\b/, (q, f) => {
      if (!f.mainLanguage) return void 0;
      if (!q.options?.length) return { kind: "value", value: f.mainLanguage, source: "facts" };
      const want = /typescript|javascript/i.test(f.mainLanguage) ? [/\b(javascript|typescript)\b/] : [new RegExp(`^${n(f.mainLanguage)}$`), new RegExp(`\\b${n(f.mainLanguage)}\\b`)];
      const o = chooseOption(q.options, want);
      return o ? { kind: "value", value: o, source: "facts" } : void 0;
    }],
    [/^(skills|key skills|top (3|three) skills|highlight your (professional |technical |professional technical )?skills|technical skills)( highlight your top (3|three) skills)?$/, (q, f) => f.topSkills && !q.options?.length ? { kind: "value", value: f.topSkills, source: "facts" } : void 0],
    [/^reason for leaving$|^why (are you|did you) (leaving|leave|looking)\b/, (q, f) => f.reasonLeaving && !q.options?.length ? { kind: "value", value: f.reasonLeaving, source: "facts" } : void 0],
    [/^(what|which) country are you (from|originally from)$|^country of (origin|birth)$/, (q, f) => val(q, f.countryFrom, f.countryFrom ? [new RegExp(`^${n(f.countryFrom)}$`), /^others?$/] : void 0)],
    [/\b(meet|satisfy) (each of |all of )?the (basic|minimum|required) qualifications\b/, (q, f) => {
      if (f.basicQuals === "yes") return yn(q, true);
      if (f.basicQuals === "unsure" && q.options?.length) {
        const o = chooseOption(q.options, [/\bnot sure\b|\bunsure\b/]);
        return o ? { kind: "value", value: o, source: "facts" } : void 0;
      }
      return void 0;
    }],
    [/\b(previously|ever) interviewed with\b|\binterviewed (with|at) .* (before|within|in the past)\b/, (q, f, c) => {
      if (!f.interviewedCompanies) return void 0;
      const co = n(c.job.company);
      return f.interviewedCompanies.some((x) => n(x) && (co.includes(n(x)) || n(x).includes(co))) ? void 0 : yn(q, false);
    }],
    [/^(current |most recent )?(position|job title|title|current title|current job title)$/, (q, f) => f.resumeEmployers?.length && !q.options?.length ? { kind: "value", value: "QA Automation Engineer", source: "facts" } : void 0],
    // "Current Salary" asked as a currency and a period list
    [/\b(current|previous|present) (base )?(salary|compensation|pay)\b/, (q, f) => {
      if (!f.currentSalary || !q.options?.length) return void 0;
      const o = chooseOption(q.options, [/^(us dollar|usd|united states dollar)\b/, /\bus dollar\b|\busd\b/, /^year(ly)?$/, /^annual(ly)?$/]);
      return o ? { kind: "value", value: o, source: "facts" } : void 0;
    }],
    // "Do you have 2+ years of ...", "more than 4 years of exp": her years against the number asked
    [/\b(\d+)\s*\+?\s*(years|yrs)\b|\b(at least|more than|over|minimum of) (\d+) (years|yrs)\b/, (q, f) => {
      if (!f.years || q.type === "textarea" || q.options?.length && !chooseOption(q.options, YES)) return void 0;
      const k = n(q.label);
      if (!/^(do|have|are|did)\b/.test(k) || /\bhow many\b/.test(k)) return void 0;
      const rest = k.replace(/\b\d+\b/g, " ").split(" ").filter((w) => w && !YEAR_WORDS.has(w) && !/^(do|you|have|has|are|of|exp|experience|years|yrs|in|with|a|the|least|more|than|over|minimum|focused|on|or|and|plus|that|includes|yourself|writing|software|including|engineering)$/.test(w));
      if (rest.length) return void 0;
      const nums = [...q.label.matchAll(/(\d+)\s*\+?\s*(?:years|yrs)/gi)].map((m) => Number(m[1]));
      const need = Math.max(...nums, ...[...k.matchAll(/\b(?:at least|more than|over|minimum of) (\d+)/g)].map((m) => Number(m[1]) + (/more than|over/.test(m[0]) ? 0.01 : 0)));
      const skill = SKILLS.find(([re]) => re.test(k))?.[1] ?? "qa";
      const have = f.years[skill] ?? f.years.qa;
      return have === void 0 || !Number.isFinite(need) ? void 0 : yn(q, have >= need);
    }],
    [/^(have you|do you) (used|use)\b.*\b(gen ?ai|genai|generative ai|ai) (tools?|assistants?)\b.*\b(testing|development|work)\b/, (q, f) => f.years?.ai !== void 0 ? yn(q, f.years.ai > 0) : void 0],
    [/\bexperience level with\b.*\b(selenium|playwright)\b/, (q, f) => {
      const y = Math.max(f.years?.selenium ?? 0, f.years?.playwright ?? 0);
      if (!q.options?.length || !y) return void 0;
      const o = chooseOption(q.options, y >= 2 ? [/\bdemonstrable\b/, /\bextensive\w*\b/, /\bexpert\b/] : [/\bnot extensively\b/]);
      return o ? { kind: "value", value: o, source: "facts" } : void 0;
    }],
    // a contract at a stated hourly rate: yes when it is at least her rate and she takes contracts
    [/\b\d+( \d+)? (hour|hr)\b|\bper hour\b/, (q, f) => {
      const m = /\$\s?(\d+(?:\.\d+)?)\s*(?:\/|per)\s*(?:hour|hr)/i.exec(q.label);
      if (!m || !f.hourlyRate || !f.employment || !/\bcontract\b/i.test(q.label)) return void 0;
      return yn(q, Number(m[1]) >= f.hourlyRate && f.employment.includes("contract-w2"));
    }],
    // a location list with a "willing to relocate" choice (no yes/no)
    [/\b(work )?location\b|\bwhich of the following applies\b/, (q, f) => {
      if (!q.options?.length || chooseOption(q.options, YES) || f.onsiteElsewhere !== "yes" || q.options.some((o2) => HOME.test(n(o2)))) return void 0;
      const o = chooseOption(q.options, [/\bwilling to relocate\b/, /\bwill relocate\b/]);
      return o ? { kind: "value", value: o, source: "facts" } : void 0;
    }, { allow: ["place"] }],
    // "select which office is within commuting distance of your current home address" (Akoya): the one in her own area,
    // when exactly one is. Any other wording around it does not change that, so the word gate is off.
    [/\bwhich (of (our|the|these) )?(offices?|locations?|city|cities|hubs?)\b.*\b(commuting|driving) distance\b.*\b(home|you|your)\b/, (q) => {
      const near = (q.options ?? []).filter((o) => HOME_AREA.test(n(o)) && !/\b(not|none|except)\b/.test(n(o)));
      return near.length === 1 ? { kind: "value", value: near[0], source: "facts" } : void 0;
    }, { off: true }],
    // "are you within driving distance of one of our hub cities?" with a "none of these" choice
    [/\b(driving|commuting) distance\b|\bwithin reason(able)? (distance|driving)\b/, (q) => {
      if (!q.options?.length || q.options.some((o2) => HOME.test(n(o2)))) return void 0;
      const o = chooseOption(q.options, [/\bdo not live\b|\bnot within\b|\bnone of\b|\bnot in (driving|commuting) distance\b/]);
      return o ? { kind: "value", value: o, source: "facts" } : void 0;
    }],
    // multi-choice "which of these have you done QA for" with a "none of these"
    [/\b(which|select all) .*\b(have you|you have) (done|worked on|tested)\b|\bhave you done qa for\b/, (q, f) => {
      if (!f.did || !q.options?.length) return void 0;
      const picked = q.options.filter((o) => {
        const hits = DID.filter(([re]) => re.test(n(o)));
        return hits.length && hits.every(([, key]) => f.did.includes(key));
      });
      if (picked.length) return { kind: "value", value: q.type === "multiselect" || q.type === "checkbox" ? picked : picked[0], source: "facts" };
      if (q.options.every((o) => DID.some(([re]) => re.test(n(o))) || /\bnone\b/.test(n(o)))) {
        const none = chooseOption(q.options, [/\bnone\b/]);
        return none ? { kind: "value", value: none, source: "facts" } : void 0;
      }
      return void 0;
    }],
    // "have you done X" from her ticked list: every topic named must be one of hers
    [/^(do you have|have you|are you familiar|experience|hands on experience|ability to|bachelor)\b|\bexperience\b.*\?$/, (q, f) => {
      if (!f.did || q.type === "textarea" || q.options?.length && !chooseOption(q.options, YES)) return void 0;
      const k = n(q.label);
      const hits = DID.filter(([re]) => re.test(k)).map(([, key]) => key);
      if (!hits.length) return void 0;
      if (hits.every((h) => f.did.includes(h))) return yn(q, true);
      return hits.length === 1 ? yn(q, false) : void 0;
    }],
    // offices in another place: hybrid / onsite (Raleigh-area questions are yes)
    [PLACE_Q, (q, f) => {
      const k = n(q.label);
      if (/\b(authori[sz]\w*|eligib\w*|sponsor\w*|visa|work permit|right to work|citizen\w*)\b/.test(k)) return void 0;
      const named2 = HOME.test(k) || /\b[a-z]+ (area|office|city|metro)\b/.test(k.replace(/\b(our|the|your|this|an?|any|that|its|their|company|main|local|nearest|closest|home|head) (area|office|city|metro)\b/g, " ")) || /\b(in|to|near|of) (?!(our|the|your|this|an?|any|person|office|site|hybrid|work|commute|relocate)\b)[a-z]+/.test(k);
      if (/\b(united states|u s|usa|us|america)\b/.test(k) && !/\b(office|hybrid|onsite|on site|commut)\b/.test(k)) return void 0;
      if (/^(which|what|where|how|in which|in what)\b/.test(k)) return void 0;
      const home = HOME.test(k);
      if (ABROAD.test(k) || /\b(accommodat\w*|interview\w*)\b/.test(k)) return void 0;
      if (!home && /\bcommut\w*\b/.test(k) && !/\b(relocat\w*|local|located|based|live|living|reside)\b/.test(k) && !(q.options ?? []).some((o) => /\brelocat/.test(n(o))) && (/\bhybrid\b/.test(k) ? f.hybridElsewhere : f.onsiteElsewhere) === "yes") return void 0;
      const reloc = q.options?.length ? chooseOption(q.options.filter((o) => !/\b(own expense|my own cost|at my expense)\b/.test(n(o))), [/\bwilling to relocate\b/, /\bwill relocate\b/, /\brelocat\w*\b(?!.*\bnot\b)/]) : null;
      const livesQ = /^(are you|do you)( currently)? (local|located|based|live|living|reside|residing)\b/.test(k) || /\bcurrently (local|located|based|living|residing)\b/.test(k) || /\b(are|do) you (currently )?(live|reside|located|based)\b/.test(k);
      if (livesQ && !named2) return void 0;
      if (livesQ && !home && reloc && /\bhybrid|commut|office\b/.test(k)) {
        const v2 = /\bhybrid\b/.test(k) ? f.hybridElsewhere : f.onsiteElsewhere;
        return v2 === "yes" ? { kind: "value", value: reloc, source: "facts" } : void 0;
      }
      if (livesQ && !/\b(willing|if required)\b/.test(k)) return q.options?.length && !chooseOption(q.options, home ? YES : NO) ? void 0 : yn(q, home);
      if (home) return yn(q, true);
      const v = /\bhybrid\b/.test(k) && !/\b5 days\b|\bfive days\b/.test(k) ? f.hybridElsewhere : f.onsiteElsewhere;
      if (!v || v === "ask") return void 0;
      if (v === "yes" && reloc) return { kind: "value", value: reloc, source: "facts" };
      if (q.options?.length) {
        const o = chooseOption(q.options, v === "yes" ? YES : [/^(i am )?not (able|willing)\b(?!.*\b(but|unless|if|only)\b)/, ...NO]);
        return o && !(v === "yes" && /\b(local|live|living|located|reside|based)\b/.test(n(o))) ? { kind: "value", value: o, source: "facts" } : void 0;
      }
      return yn(q, v === "yes");
    }, { allow: ["place"] }],
    // "information is true" / privacy / terms consent boxes
    [/\b((i |hereby |you )certify|certify that|certifying|certification of|confirm|declare|attest|affirm\w*|acknowledg\w*|i agree|agree to|consent to|i consent|i have read|i understand that|i will complete the eeo)\b|\b(process\w*|use) (of )?(my|your) personal (information|data)\b|\bdata protection\b|\bprivacy (policy|notice)\b|^affirmation$|^acknowledge(ment)?$/, (q, f) => {
      if (!f.attest || /\b(salary|compensation|pay|range|rate|expectations?)\b/.test(n(q.label)) || /\b(marketing|newsletters?|job alerts?|promotional|promotions|offers|updates about|future (job |)(opportunities|openings|roles|positions|vacancies)|retain\w*|retention|for up to \d+ (months|years)|talent (community|network|pool)|sms|text messages?)\b/.test(n(q.label))) return void 0;
      if (!f.attest || /\b(marked|safe sender|sender addresses)\b|\b(whether (or not )?you|(any|your|of|have|has|prior|previous) experience|you (currently )?(reside|live)|residing|located in|outside (of )?(the|mainland))\b|\blicen[cs]e\b|^(do|does|are|have|can|will) you (have|hold|possess)\b/.test(n(q.label))) return void 0;
      if (!CONSENT_OK.test(n(q.label))) return void 0;
      if (CONSENT_NO.test(n(q.label)) || CONSENT_ABOUT_HER.test(n(q.label)) || CONSENT_BIND.test(n(q.label))) return void 0;
      if (q.type === "checkbox") return { kind: "value", value: "true", source: "facts" };
      if (q.options?.length) {
        const o = chooseOption(q.options, [/^(yes|i agree|agree|i confirm|confirm|acknowledge|i acknowledge|accept|i accept|i certify)\b/]);
        return o ? { kind: "value", value: o, source: "facts" } : void 0;
      }
      return void 0;
    }, { allow: ["place", "if", "not", "no", "without", "other", "revoked", "two", "unless", "employer", "only", "depend"] }]
  ];
  function factAnswer(q, c, gate = true, exactOnly = false) {
    const f = c.answers.facts;
    if (!f || !Object.keys(f).length) return void 0;
    const k = n(q.label);
    for (const [re, fn, g] of FACT_RULES) {
      if (!re.test(k) || exactOnly && !g?.off) continue;
      const a = fn(q, f, c);
      if (!a) continue;
      return gate && a.kind === "value" && gateFail(q.label, re, "f:", g, c.job.company) ? void 0 : a;
    }
    return void 0;
  }
  function factValue(f, id) {
    let v = f;
    for (const p of id.split(".")) v = v && typeof v === "object" ? v[p] : void 0;
    if (v === void 0 || v === null || v === "") return void 0;
    return Array.isArray(v) ? v.join(", ") || "(none)" : typeof v === "object" ? void 0 : String(v);
  }

  // engine/forms/answers.ts
  function questionKey(label) {
    return label.toLowerCase().replace(/\*|\(required\)|\(optional\)/g, " ").replace(/(^|[^a-z0-9])c\+\+/g, "$1 cpp ").replace(/(^|[^a-z0-9])([cf])#/g, "$1 $2sharp ").replace(/(^|[^a-z0-9])\.net\b/g, "$1 dotnet ").replace(/[^a-z0-9]+/g, " ").trim();
  }
  var n2 = (s) => questionKey(s);
  var FILLER = /* @__PURE__ */ new Set(["a", "an", "the", "you", "your", "do", "are", "is", "please", "what", "this", "have", "we", "us", "our", "be"]);
  function similarKey(key, keys) {
    const seq = (k) => k.split(" ").filter((w) => w && !FILLER.has(w)).join(" ");
    const a = seq(key);
    if (a.split(" ").length < 2) return void 0;
    return keys.find((k) => seq(k) === a);
  }
  function chooseOption(options, want) {
    if (!options?.length) return null;
    for (const re of want) {
      const hits = [...new Set(options.filter((o) => re.test(n2(o))))];
      if (hits.length === 1) return hits[0];
    }
    return null;
  }
  function matchOption(options, text) {
    const norm3 = (x) => n2(x).replace(/\bunited states?( of america)?\b|\bu s a?\b|\busa\b/g, "us");
    const t = norm3(text);
    const exact = options.find((o) => norm3(o) === t);
    if (exact) return exact;
    const words = (x) => norm3(x).split(" ").filter((w) => w.length > 1 || w === "a");
    const tw = new Set(words(text));
    const TURN2 = /\b(but|not|no|yes|except|unless|only|if|maybe|depends?|partly|partially|some|later|soon|yet)\b/;
    const one = (o) => {
      const w = norm3(o);
      if (!t.startsWith(w + " ")) return false;
      const rest = t.slice(w.length + 1);
      return !TURN2.test(rest) && !options.some((x) => x !== o && norm3(x) && new RegExp(`\\b${norm3(x)}\\b`).test(rest));
    };
    const hits = options.filter((o) => words(o).length && (words(o).length < 2 ? one(o) : words(o).every((w) => tw.has(w) || tw.has(w.replace(/s$/, "")))));
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) {
      const best = hits.sort((a, b) => words(b).length - words(a).length);
      if (words(best[0]).length > words(best[1]).length) return best[0];
    }
    return null;
  }
  var STATE_NAMES = { NC: "north carolina" };
  var STATE_WANT = (c) => {
    const st = c.profile.person.state.toLowerCase();
    const name = STATE_NAMES[c.profile.person.state.toUpperCase()];
    return [new RegExp(`^${st}$`), ...name ? [new RegExp(`^${name}$`), new RegExp(`^${name}\\b`)] : []];
  };
  var CITIZEN_OPTS = [/^(a )?(us|u s|united states) citizen( or national)?$/, /^(?!.*\b(non|not|spouse|requir\w*|sponsor\w*|pending|dual|of a|other)\b)(i am )?(an? )?(us|u s|united states) citizen\b/];
  function yesNo(q, yes, source, text) {
    if (q.options?.length) {
      const o = chooseOption(q.options, yes ? YES_OPTS : NO_OPTS);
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
    // a follow-up box to a question she answers "no" ("If yes, what type of sponsorship?", "If yes, name and relationship")
    [/^if (yes|so|applicable|you answered (yes|y)|you selected yes)\b/, (q) => q.type !== "text" && q.type !== "textarea" ? NEXT : !/\b(sponsor\w*|visa|relat\w*|family|referr\w*|convict\w*|non ?compete|covenant|former(ly)? employ\w*|previously (employed|worked)|worked (for|at|here)|disabilit\w*|accommodat\w*|clearance|military)\b/.test(n2(q.label)) ? NEXT : q.required ? { kind: "value", value: "N/A", source: "fixed" } : { kind: "skip", reason: "follow-up to a no" }],
    // files
    [/(resume|curriculum vitae)|\bcv\b/, (q) => q.type === "file" || q.type !== "text" && q.type !== "textarea" && /attach|upload/.test(n2(q.label)) ? { kind: "file", file: "resume" } : { kind: "ask", reason: "resume as text" }],
    [/\bcover letter\b/, (q) => q.required ? { kind: "file", file: "cover" } : { kind: "skip", reason: "optional cover letter" }],
    // identity
    // a box that asks for the legal name gets her legal first name, every other name box the name she goes by
    [/^(legal first name|first name legal|legal given name|(what is your )?legal first name|first name as (it )?appears on (a |your )?(government |legal )?(issued )?(id|identification|documents?))$/, (_q, c) => c.profile.person.legalFirstName ? { kind: "value", value: c.profile.person.legalFirstName, source: "profile" } : { kind: "ask", reason: "legal first name" }],
    [/^(full )?legal name( first and last| first last| first middle last)?$|^(what is your )?full legal name( as it appears on (a|your) government (issued )?id)?$/, (_q, c) => c.profile.person.legalFirstName ? { kind: "value", value: `${c.profile.person.legalFirstName} ${c.profile.person.lastName}`, source: "profile" } : { kind: "ask", reason: "legal name" }],
    [/^first name$|^given name$|^preferred (first )?name$/, (_q, c) => ({ kind: "value", value: c.profile.person.firstName, source: "profile" })],
    [/^(legal )?last name$|^family name$|^surname$/, (_q, c) => ({ kind: "value", value: c.profile.person.lastName, source: "profile" })],
    [/^(what is your )?preferred (first )?name$/, (_q, c) => ({ kind: "value", value: c.profile.person.firstName, source: "profile" })],
    [/^(full )?name( first and last| first last| first middle last)?$|^your name$|^name and surname$/, (_q, c) => ({ kind: "value", value: `${c.profile.person.firstName} ${c.profile.person.lastName}`, source: "profile" })],
    // "Valid Email" / "Retype Valid Email" (SuccessFactors), "Confirm email address": the same address again
    [/^(your )?(valid |primary |preferred )?(e ?mail|email address)( address)?$|^(confirm|retype|re ?type|re ?enter|repeat|verify)( your)?( valid)? (e ?mail|email address)( address)?$/, (_q, c) => ({ kind: "value", value: c.profile.person.email, source: "profile" })],
    [/\b(phone|mobile|cell|telephone)\b(?!.*\b(country|code|extension|ext|type|carrier)\b)(?<!\b(country|code) .*)/, (q, c) => phone(q, c)],
    // she is a US citizen (profile): status pickers get "US Citizen"
    [/^(what is your )?(current )?(work authori[sz]ation|citizenship|visa|immigration|work permit)( status)?( in the (united states|us|u s))?$/, (q) => q.options?.length ? choice(q, "US Citizen", CITIZEN_OPTS, "profile") : { kind: "value", value: "US Citizen", source: "profile" }],
    // legal questions about her current employment terms: only she knows (asked once, then learned)
    [/non-?compete|restrictive covenant|garden leave|non-?solicit/, () => ({ kind: "ask", reason: "your non-compete / covenant situation" })],
    [/\b(country|city|location)\b.*\b(time ?zone)\b|\btime ?zone\b.*\b(country|city|location)\b/, (_q, c) => ({ kind: "value", value: `United States, ${c.profile.person.city}, ${c.profile.person.state}, Eastern Time (ET)`, source: "profile" })],
    [/^city$/, (q, c) => q.options?.length ? NEXT : { kind: "value", value: c.profile.person.city, source: "profile" }],
    [/^(current )?(location|city)( city)?$|where (are you|you are) (currently )?(located|based)|where do you (currently )?reside( city state)?$/, (_q, c) => ({ kind: "value", value: `${c.profile.person.city}, ${c.profile.person.state}`, source: "profile" })],
    // where she lives, asked as a sentence (2026-12-23: these waited for her although the profile has the answer)
    [
      /^(what |which |in what |in which |please select (your )?)?(current |us |u s )?state (of (permanent |current |primary )?residence|(do |are )?you (currently |permanently |primarily )?(reside|live|living|located|based)( in)?)$|^state of residence$/,
      (q, c) => choice(q, c.profile.person.state, STATE_WANT(c), "profile")
    ],
    [/^(what |which |in what |in which )?city (do |are )?you (currently )?(reside|live|living|located|based)( in)?$/, (q, c) => q.options?.length ? NEXT : { kind: "value", value: c.profile.person.city, source: "profile" }],
    [/^town$|^(which|what) (town or city|city or town) are (you|your) (currently )?(based|located|living)( in)?$/, (q, c) => q.options?.length ? NEXT : { kind: "value", value: c.profile.person.city, source: "profile" }],
    [/^(which|what) (us |u s )?state are you (currently )?(located|based|living)( in)?$/, (q, c) => choice(q, c.profile.person.state, STATE_WANT(c), "profile")],
    [/^(what is your )?current (location|city (and )?state)$/, (q, c) => q.options?.length ? NEXT : { kind: "value", value: `${c.profile.person.city}, ${c.profile.person.state}`, source: "profile" }],
    [/^are you (currently )?(located|based) in the (us|u s|usa|united states)$/, (q) => yesNo(q, true, "profile")],
    // the employer she named herself once (saved answer "current or most recent employer")
    [/^(current )?(company|employer)( name)?$|^current (company|employer)( name)?$|^current or most recent (company|employer)$|\bname of your current (company|employer)\b/, (_q, c) => {
      const v = c.answers.learned["current or most recent employer"];
      return v ? { kind: "value", value: v, source: "learned" } : NEXT;
    }],
    [/^(in )?(what|which) city (and |or )?state (do |are )?you (currently )?(reside|live|living|located|based)( in)?$/, (q, c) => q.options?.length ? NEXT : { kind: "value", value: `${c.profile.person.city}, ${c.profile.person.state}`, source: "profile" }],
    [/^state( (or )?province( (or )?(territory|region))?)?$|^province$|^province or state$|^state or (territory|region)$|^(from )?which state will you be working( from)?$/, (q, c) => choice(q, c.profile.person.state, [new RegExp(`^${c.profile.person.state.toLowerCase()}$`), /^north carolina$/], "profile")],
    [/^(phone|mobile)( number)? country( code)?$|^country (calling )?code$|^select country calling code\b/, (q) => !q.options?.length ? { kind: "value", value: "+1", source: "profile" } : choice(q, "United States (+1)", [/^united states\b.*\b1$|^1 united states$/, /^1 us\b/, /^(us|usa)\b.*\b1$/, /^1$/, /^united states( of america)?$/, /^us$/], "profile")],
    [/^country$/, (q, c) => choice(q, c.profile.person.country, [/^united states( of america)?$/, /^us(a)?$/, /^united states\b(?! minor)/], "profile")],
    // a whole address asked in one box ("current address including street, city, state, ZIP and country")
    [/^(current )?location\b.*\b(city|state|zip( code)?)\b/, (q, c) => q.options?.length ? NEXT : { kind: "value", value: `${c.profile.person.city}, ${c.profile.person.state}`, source: "profile" }],
    [/\baddress\b.*\b(street|city)\b.*\b(zip|postal)\b/, (q, c) => c.profile.person.street && c.profile.person.zip && !q.options?.length ? { kind: "value", value: `${c.profile.person.street}, ${c.profile.person.city}, ${c.profile.person.state} ${c.profile.person.zip}, United States`, source: "profile" } : NEXT],
    [/^(?!.*\b(street|city|including|service|government|usps|mail)\b)(\S+ ){0,5}\S*\b(zip|postal|zipcode|postcode)\b(\S* ?){0,5}$/, (q, c) => c.profile.person.zip ? { kind: "value", value: c.profile.person.zip, source: "profile" } : q.required ? { kind: "ask", reason: "zip code" } : { kind: "skip", reason: "optional" }],
    // a whole mailing address in one box: street, city, state and zip
    [/\b(full|complete|legal) (mailing |home |residential |street )?address\b/, (q, c) => q.options?.length ? NEXT : c.answers.facts?.address ? { kind: "value", value: String(c.answers.facts.address), source: "facts" } : c.profile.person.street && c.profile.person.zip ? { kind: "value", value: `${c.profile.person.street}, ${c.profile.person.city}, ${c.profile.person.state} ${c.profile.person.zip}, United States`, source: "profile" } : NEXT],
    [/^address including\b/, (q, c) => c.profile.person.street && !q.options?.length ? { kind: "value", value: c.profile.person.street, source: "profile" } : NEXT],
    [/^(?!.*\b(tests?|testing|suites?|including|if any)\b)(\S+ ){0,4}\S*\b(address (line )?2|apartment|apt|suite|unit)\b(\S* ?){0,3}$/, () => ({ kind: "skip", reason: "no second address line" })],
    [/^(home |street |mailing |residential )?address$|\b(street|address line|mailing address)\b/, (q, c) => c.profile.person.street ? { kind: "value", value: c.profile.person.street, source: "profile" } : q.required ? { kind: "ask", reason: "street address" } : { kind: "skip", reason: "optional" }],
    // links (her rule: LinkedIn only when required; no GitHub/portfolio)
    [/\blinkedin\b/, (q, c) => q.required && c.profile.person.linkedin ? { kind: "value", value: c.profile.person.linkedin, source: "profile" } : { kind: "skip", reason: "LinkedIn only when required" }],
    // a link box (not "have you used GitHub Actions?")
    [/\b(github|portfolio|personal (website|site)|website|blog)\b/, (q) => q.options?.length || q.type === "checkbox" || q.type === "radio" || /\bgithub actions\b/.test(n2(q.label)) ? NEXT : q.required ? { kind: "manual", reason: "required GitHub/portfolio link" } : { kind: "skip", reason: "optional link" }],
    // fixed answers
    [/\b(current|previous|prior|last|most recent|present)\b( \w+){0,2} (salary|compensation|pay|wage)\b(?!.*\b(expect\w*|desired|range|requirement)\b)/, () => ({ kind: "ask", reason: "current salary" })],
    // the unit of her pay, not an amount ("Desired Salary Type": Hourly / Yearly)
    [/\b(salary|pay|compensation) (type|basis|frequency|period)\b/, (q) => q.options?.length ? choice(q, "Yearly", [/^year(ly)?$/, /^annual(ly)?$/, /\b(year|annual)/], "fixed") : { kind: "value", value: "Yearly", source: "fixed" }],
    // an employment-history section (Paylocity): pay and dates of a past job, not hers to give from her pay wishes
    [/^(starting|ending|start|end|final) (salary|pay|wage)$|^reason for leaving$/, () => ({ kind: "skip", reason: "employment history box" })],
    [/^(start|end) date$/, (q, c) => c.job.ats === "paylocity" ? { kind: "skip", reason: "employment history box" } : NEXT],
    [/^(?!.*\b(systems?|payroll|software|platforms?|modules?|applications?|tested|testing|benefits administration)\b).*(\b(salary|compensation)\b|\b(pay|rate)\b.*\b(expect|requirement|desired|range|target)|\b(desired|expected|target) (pay|rate)\b)/, (q, c) => (
      // two topics in one box ("current base salary and desired salary", "... and your notice period?"): hers (sixth review B18)
      /\b(current|present|last|previous)( base)? (salary|pay|compensation)\b.*\b(desired|expected|expectation)|\bnotice period\b|\bcontractor\b|\bfull employment\b|\bemployment type\b/.test(n2(q.label)) ? { kind: "ask", reason: "two questions in one box" } : /\b(k|thousands?|000s|lpa|lakhs?|lacs?|crores?)\b/.test(n2(q.label)) ? { kind: "ask", reason: "pay asked in thousands" } : salary(q, c)
    ), { allow: ["not", "other"] }],
    // not the start date of a past job ("Start date at your current employer", a bare "Start Date" in a history block)
    [/^(?!start date$)(?!.*\b(end date|graduat\w*|education|degree|school|year|month|current|previous|prior|former|past|employer|history)\b).*\b(start date|earliest (start|date)|when can you start|availability to start|notice period|available to start)\b/, (q, c) => q.type === "number" ? { kind: "value", value: String(c.answers.startDate.daysFromToday), source: "fixed" } : q.type === "date" ? { kind: "value", value: addDays(c.now, c.answers.startDate.daysFromToday).toISOString().slice(0, 10), source: "fixed" } : !q.options?.length && /\bmm ?dd ?yyyy\b/.test(n2(q.label)) ? { kind: "value", value: addDays(c.now, c.answers.startDate.daysFromToday).toISOString().slice(0, 10).replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$2/$3/$1"), source: "fixed" } : q.options?.length ? noticeOption(q, c.answers.startDate.daysFromToday) : { kind: "value", value: c.answers.startDate.text, source: "fixed" }],
    // work permission for another country only (her authorization is the US one): "authorized to work in Canada?" is No
    // and she would need sponsorship there (a "Yes" here would be untrue; found on an automatic send 2026-12-13)
    [
      /^(?!.*\b(united states|u s a?|usa|us|america|american)\b).*\b(canada|canadian|united kingdom|uk|britain|england|scotland|european union|eu|europe|australia|new zealand|ireland|india|germany|mexico|brazil|philippines|singapore|israel|poland|spain|france|netherlands|portugal|romania|ukraine|argentina|colombia|costa rica|chile|peru|japan|china|south africa|nigeria|kenya|egypt|turkey|italy|sweden|norway|denmark|finland|switzerland|austria|belgium|czech republic|czechia|hungary|serbia|croatia|greece|bulgaria|estonia|latvia|lithuania|uae|united arab emirates|saudi arabia|qatar|pakistan|bangladesh|vietnam|thailand|malaysia|indonesia|south korea|korea|taiwan|hong kong)\b/,
      (q) => /\b(require|need)\b.*\b(sponsor|visa)|\bsponsorship\b/.test(n2(q.label)) ? yesNo(q, true, "fixed") : /\b(legally )?(authorized|eligible|authorised)\b.*\bwork\b|\bright to work\b|\bwork authori[sz]ation\b|\bwork permit\b/.test(n2(q.label)) ? yesNo(q, false, "fixed") : NEXT
    ],
    // "the country where this position is located": the posting's country decides (a German posting is not hers)
    // (eighth review A6: "country/province where this position is located", "country you are applying to", "your country
    // of hire", "the Country specified for this position", "the location this job is posted", "the job location")
    [/\bcountry( province)? (where|in which) (this |the )?(job|position|role|opportunity)( is)? (is )?(located|based|posted)\b|\bcountry( province)? (for which |in which |where |that )?you are applying\b|\b(country|location) (this|the) (role|job|position) is (based|located|posted)( in)?\b|\bwork in that country\b|\bcountry (specified|listed|named|selected) for (this|the) (job|position|role|opportunity)\b|\bcountry of (hire|employment|(this|the) (job|position|role))\b|\b(in|at) the job location\b|\blocation of (this|the) (job|position|role)\b/, (q, c) => {
      const where = jobCountry(c.job);
      if (where === void 0) return { kind: "ask", reason: "which country the job is in" };
      const us = where === "us";
      if (/\b(require|need)\b.*\b(sponsor|visa)|\bsponsorship\b/.test(n2(q.label))) return yesNo(q, us ? c.answers.workAuthorization.needsSponsorship : true, "fixed");
      return yesNo(q, us ? c.answers.workAuthorization.authorized : false, "fixed");
    }],
    // a negated question ("confirm you do NOT require sponsorship", "any reason you would NOT be authorized"): turned round
    [/\b(do not|don t|will not|won t|not) (currently |now or in the future )?(require|need)\b.*\b(sponsor\w*|visa)\b/, (q, c) => yesNo(q, !c.answers.workAuthorization.needsSponsorship, "fixed")],
    [/\b(not|unable to) (be )?(legally )?(authori[sz]ed|eligible|able) to work\b/, (q, c) => yesNo(q, !c.answers.workAuthorization.authorized, "fixed")],
    // her authorization has no end date and is not a temporary visa
    [/\bwork authori[sz]ation\b.*\bexpir\w*|\bexpir\w*\b.*\bwork authori[sz]ation\b|\btemporary (visa|work (permit|authori[sz]ation)|status)\b|\bnon ?immigrant\b/, (q) => yesNo(q, false, "profile")],
    // "authorized to work ... WITHOUT sponsorship" asks for her authorization (yes), not for a need; "restrictions on
    // your right to work" is no (an audit of 2026-12-24 found both answered the wrong way round)
    [/\bwithout\b(?: \w+){0,6}? sponsor\w*/, (q, c) => yesNo(q, c.answers.workAuthorization.authorized && !c.answers.workAuthorization.needsSponsorship, "fixed")],
    [/\brestrictions?\b.*\b(right|authori[sz]ation|eligib\w*|ability) to work\b|\bwork (authori[sz]ation )?restrictions?\b/, (q, c) => yesNo(q, !c.answers.workAuthorization.authorized, "fixed")],
    [/\b(require|need)\b.*\b(sponsor|visa|immigration (support|assistance|help))|\bsponsorship\b/, (q, c) => yesNo(q, c.answers.workAuthorization.needsSponsorship, "fixed")],
    // a status asked in a text box ("Visa Status (H-1/GC/Citizen)"): her status, not "Yes"
    [/^(?!.*\b(require|need|sponsor\w*|expire\w*|expiration)\b).*\b(visa|immigration|citizenship|work authori[sz]ation|residency) status\b/, (q) => q.options?.length ? NEXT : { kind: "value", value: "US Citizen", source: "profile" }],
    // status pickers asked as a sentence ("What is your current immigration status in the United States? (Select ...)")
    [/\b(immigration|citizenship|work authori[sz]ation|visa|residency) status\b/, (q) => q.options?.length ? choice(q, "US Citizen", CITIZEN_OPTS, "profile") : NEXT],
    // export control questions: the option that says she is a US citizen; "would you meet the requirements" is yes
    [/\bexport control|\bexport licen[cs]e\b|\bear controlled\b|\bitar\b/, (q) => /\blicen[cs]e\b.*\b(required|needed|need|necessary)\b|\b(require|need)\w* an? (export )?licen[cs]e\b/.test(n2(q.label)) ? yesNo(q, false, "profile") : q.options?.length && !chooseOption(q.options, YES_OPTS) ? choice(q, "US Citizen", CITIZEN_OPTS, "profile") : yesNo(q, true, "profile")],
    [/\bverification of (both )?(your )?(identity|authori[sz]ation)\b|\bverify (your )?(identity|employment eligibility)\b/, (q) => yesNo(q, true, "fixed")],
    [/\b(legally )?(authorized|eligible|authorised)\b.*\bwork\b|\bright to work\b|\bwork authori[sz]ation\b|^(are you|will you be) (legally )?able to work (lawfully )?in the (united states|us|u s)\b/, (q, c) => {
      const o = q.options?.length && !c.answers.workAuthorization.needsSponsorship ? chooseOption(q.options, [/^yes\b(?=.*\b(not|no|without)\b.*\bsponsor)/]) : null;
      return o ? { kind: "value", value: o, source: "fixed" } : yesNo(q, c.answers.workAuthorization.authorized, "fixed");
    }],
    [/\bdo you (currently )?(live|reside) in the (united states|us|u s)\b/, (q) => yesNo(q, true, "profile")],
    [/^(are you )?(a )?legal (resident|residence)\b.*\b(united states|us|u s)\b/, (q) => yesNo(q, true, "profile")],
    // "is your country of citizenship or residence one of: North Korea, Syria, Iran, Cuba": no (US citizen in Raleigh)
    [/\b(citizen\w*|national|resident|residency)\b.*\b(north korea|syria|iran|cuba|crimea|donetsk|luhansk|belarus)\b/, (q) => q.options?.length && !chooseOption(q.options, NO_OPTS) ? chooseOption(q.options, [/^none\b/, /\bnot applicable\b/]) ? choice(q, "None", [/^none\b/, /\bnot applicable\b/], "profile") : NEXT : yesNo(q, false, "profile")],
    // "confirm that you reside and will work outside Mainland China and Russia": yes
    [/\b(reside|located|live|based|work\w*)\b.*\boutside\b.*\b(china|russia|mainland)\b/, (q) => yesNo(q, true, "profile")],
    // a country asked for: "Country of Citizenship", "Nationality"
    [/^(country|countries) of (citizenship|nationality)\b|^(citizenship|nationality)( country)?$|^(what is your )?(country of )?(citizenship|nationality)$/, (q, c) => choice(q, c.profile.person.country, [/^united states( of america)?$/, /^us(a)?$/, /^united states\b(?! minor)/, /^american$/], "profile")],
    // "have you ever renounced / lost your US citizenship": no
    [/\b(renounc|revok|relinquish|forfeit)\w*\b.*\bcitizenship\b|\bcitizenship\b.*\b(renounc|revok|relinquish)\w*/, (q) => yesNo(q, false, "profile")],
    // citizen of another country, dual citizenship, "related to a citizen employee": not her plain US citizenship
    [/\bnon (us|u s|united states|american) citizen\b|\bnot a (us|u s|united states) citizen\b/, (q) => yesNo(q, false, "fixed")],
    [/\bdual citizen\w*|\bcitizen of (a|any|another) country\b|\bcountry other than\b|\bother citizenships?\b|\b(canadian|mexican|british|indian|chinese|european|eu|uk|turkish) citizen\w*/, () => ({ kind: "ask", reason: "citizenship of another country" })],
    [/^(?!.*\b(citizen facing|citizens services|applications?|products?|platforms?|systems?)\b).*\b(us |u s )?citizen(ship)?\b(?!.*\bemployee)/, (q) => q.options?.length && !chooseOption(q.options, YES_OPTS) ? choice(q, "US Citizen", CITIZEN_OPTS, "fixed") : yesNo(q, true, "fixed")],
    // one list of "USA-NC", "CAN-ON", ...: her state in her country
    [/^(what|which) state and country (do |are )?you (currently )?(reside|live|living|located|based)( in)?$/, (q, c) => q.options?.length ? choice(q, `USA-${c.profile.person.state}`, [new RegExp(`^(usa|us) ${c.profile.person.state.toLowerCase()}$`), new RegExp(`\\b${c.profile.person.state.toLowerCase()}\\b.*\\b(usa|united states)\\b`)], "profile") : NEXT],
    [/^(what|which) country (do |are )?you (currently )?(reside|live|living|located|based)( in)?$|^country of residence$/, (q, c) => choice(q, c.profile.person.country, [/^united states( of america)?$/, /^us(a)?$/, /^united states\b(?! minor)/], "profile")],
    // she lives in Raleigh (US Eastern time): overlap questions with Eastern hours are yes
    [/\b(overlap\w*|work)\b.*\b(u s |us )?eastern (business )?(hours|time)\b|\beastern (time|hours)\b.*\boverlap/, (q) => yesNo(q, true, "profile")],
    [/^do you (currently )?reside (full time )?in the (united states|us|u s)$|^can you work (in this role )?from (within )?the (united states|us|u s)$/, (q) => yesNo(q, true, "profile")],
    [/^(are you|do you) (currently )?(located|based|living|live|reside) in\b(?!.*\b(only|outside)\b).*\b(united states|u s|usa)\b/, (q) => yesNo(q, true, "profile")],
    [/^(?!.*\b(time|when|how long|estimated|assistance|package|where|which)\b)(?!.*\brelocation (is )?not (offered|provided|available|supported)\b)(?!.*\bdo you (currently )?(live|reside)\b).*\brelocat/, (q, c) => relocation(q, c), { allow: ["place"] }],
    [/\b(under|younger than|below) (the age of )?(18|eighteen)\b/, (q) => yesNo(q, false, "fixed")],
    [/\b(18|eighteen) (years|yrs)\b.*\b(age|old|older)\b|\bat least 18\b|\bover 18\b|\b(over|above) the age of (18|eighteen)\b|\bage of (18|eighteen) or (older|over|above)\b|\b(18|eighteen) or (older|over|above)\b|\b18\+/, (q) => yesNo(q, true, "fixed")],
    // EEO (her own answers)
    [/^(?!.*\b(pronoun\w*|\w*pronouns?\w*|identity|orientation|inclusive|design|product|equity|bias|testing|tested|users?)\b).*(\bgender\b|\bsex\b)/, (q, c) => choice(q, c.answers.eeo.gender, [/^female$/, /^woman$/, /^(?!.*\b(trans\w*|male to|to male|non ?binary|but|and|or)\b)(.* )?(female|woman)\b/], "eeo")],
    [/\bhispanic\b|\blatino\b/, (q, c) => c.answers.eeo.hispanicOrLatino ? yesNo(q, true, "eeo") : choice(q, "No", [...NO_OPTS, /^(i am )?not hispanic( or latin\w*)?$/], "eeo")],
    [/^(?!.*\b(race conditions?|test\w*|races)\b).*(\brace\b|\bethnicity\b)/, (q, c) => choice(q, c.answers.eeo.race, [/^white$/, /^white (not|non) hispanic( or latin\w*)?( origin)?$/, /^white\b(?!.*\b(hispanic|latin\w*|two|mixed|multi\w*|and|but)\b)/], "eeo")],
    // "I am not a veteran" before "not a protected veteran" ("I identify as a veteran, just not a protected veteran" is not hers)
    [/\bveteran\b/, (q, c) => choice({ ...q, options: q.options?.filter((o) => !/\b(am|identify as) an? (us |u s )?(protected )?veteran\b/i.test(o)) }, c.answers.eeo.veteran, [/^i am not a veteran\b/, /\bnot a veteran\b/, /^(i am )?not a protected veteran/, /\bdo not fall into\b/, ...NO_OPTS], "eeo")],
    // "can you perform the essential functions ... with or without reasonable accommodation": yes, not the EEO answer
    [/\bessential (functions|duties)\b|\bwith or without (a )?reasonable accommodation\b/, (q) => yesNo(q, true, "fixed")],
    // "any accommodations you would like to request for the interviews?": none (her EEO answer: no disability)
    [/\baccommodations?\b.*\b(request|need|require)\w*\b|\b(request|need|require)\w*\b.*\baccommodations?\b/, (q, c) => !/^no\b/i.test(c.answers.eeo.disability) && !/\bdo not have\b/i.test(c.answers.eeo.disability) ? NEXT : q.options?.length || q.type === "checkbox" ? yesNo(q, false, "eeo") : q.required ? { kind: "value", value: "No", source: "eeo" } : { kind: "skip", reason: "no accommodation needed" }],
    [/^(?!.*\b(test\w*|users?|accessib\w*|products?|design\w*|build\w*|applications?|insurance|benefits)\b).*\bdisabilit/, (q, c) => choice(q, c.answers.eeo.disability, [/^no i do not have a disability/, /\bdo not have a disability\b(?!.*\b(but|had|past|history)\b)/, ...NO_OPTS], "eeo"), { allow: ["other"] }]
  ];
  var MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  function noticeOption(q, days) {
    const ranges = [];
    for (const o of q.options ?? []) {
      const k = n2(o);
      if (/^immediate/.test(k)) {
        ranges.push([o, 0, 0]);
        continue;
      }
      const m = /^(?:in |within |up to |less than )?(\d+|a|one)(?: (?:to )?(\d+))? (day|days|week|weeks|month|months)\b/.exec(k);
      if (!m) continue;
      const u = m[3].startsWith("week") ? 7 : m[3].startsWith("month") ? 30 : 1;
      const lo = /^\d+$/.test(m[1]) ? Number(m[1]) : 1;
      ranges.push([o, m[2] ? lo * u : /^(up to|less than|within)/.test(k) ? 0 : lo * u, (m[2] ? Number(m[2]) : lo) * u]);
    }
    const holds = ranges.filter(([, lo, hi]) => lo <= days && days <= hi);
    if (holds.length === 1) return { kind: "value", value: holds[0][0], source: "fixed" };
    if (holds.length > 1) return { kind: "ask", reason: "two start options fit" };
    const later = ranges.filter(([, lo, hi]) => lo === hi && lo >= days).sort((a, b) => a[1] - b[1]);
    return later[0] ? { kind: "value", value: later[0][0], source: "fixed" } : { kind: "ask", reason: "no start option fits" };
  }
  var FOREIGN = /\b(canada|canadian|united kingdom|uk|britain|england|scotland|european union|eu|europe|australia|new zealand|ireland|india|germany|mexico|brazil|philippines|singapore|israel|poland|spain|france|netherlands|portugal|romania|ukraine|argentina|colombia|costa rica|chile|peru|japan|china|south africa|nigeria|kenya|egypt|turkey|italy|sweden|norway|denmark|finland|switzerland|austria|belgium|czech republic|czechia|hungary|serbia|croatia|greece|bulgaria|estonia|latvia|lithuania|uae|united arab emirates|saudi arabia|qatar|pakistan|bangladesh|vietnam|thailand|malaysia|indonesia|south korea|korea|taiwan|hong kong)\b/;
  var US_STATE_NAMES = /\b(alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming)\b/;
  var AMBIGUOUS = /* @__PURE__ */ new Set(["AR", "CA", "CO", "DE", "ID", "IL", "IN"]);
  var US_STATES = /\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/;
  function jobCountry(job) {
    const loc = (job.location ?? "").trim();
    const k = n2(loc);
    if (!k) return void 0;
    if (/\(\s*\+\s*\d+\s*more\s*\)|\band \d+ more\b/i.test(loc) || loc.split(/;|\|| \/ /).length > 1) return void 0;
    if (/\b(US|USA|U\.S\.A?\.?|United States|America)\b/.test(loc) || /\b(united states|usa)\b/.test(k)) return "us";
    if (US_STATE_NAMES.test(k) || /\bnew england\b/.test(k)) return "us";
    const code0 = /,\s*([A-Z]{2})\s*(?:\(|$|,)/.exec(loc)?.[1];
    if (code0 && US_STATES.test(code0) && !AMBIGUOUS.has(code0)) return "us";
    const k2 = k;
    if (FOREIGN.test(k2)) return "other";
    const code = US_STATES.exec(loc)?.[1];
    if (code && !AMBIGUOUS.has(code)) return "us";
    return void 0;
  }
  function phone(q, c) {
    const k = n2(q.label);
    if (q.options?.length) {
      if (q.options.some((o) => /\+\s?\d/.test(o))) return choice(q, "United States +1", [/^united states\b.*\b1$/, /^(us|usa)\b.*\b1$/, /^\+?1$/], "profile");
      const sms = c.answers.facts?.sms;
      if (q.options.some((o) => /\btext messag|\bsms\b/i.test(o)) && sms !== void 0) return yesNo(q, sms, "facts");
      return NEXT;
    }
    if (q.type === "textarea" || q.type === "checkbox" || q.type === "radio") return NEXT;
    if (/\b(work|company|office|business|employer|reference|references|manager|supervisor|emergency|time|when|screen|interview|testing|experience|apps?|devices?)\b/.test(k) || k.split(" ").length > 6) return NEXT;
    return { kind: "value", value: q.type === "phone" ? c.profile.person.phone.digits : c.profile.person.phone.display, source: "profile" };
  }
  function relocation(q, c) {
    if (!q.options?.length) return yesNo(q, true, "fixed", c.answers.relocation);
    const ok = q.options.filter((o2) => !/\b(own expense|my own cost|at my expense|not|unable|unwilling)\b/.test(n2(o2)));
    const o = chooseOption(ok, [/\b(willing|open|happy|able|plan) to relocat\w*\b/, /\bwill relocat\w*\b/]);
    if (o) return { kind: "value", value: o, source: "fixed" };
    const y = chooseOption(q.options, YES_OPTS);
    if (y && /\b(live|living|local|located|based|reside|residing|currently in)\b/.test(n2(y))) return { kind: "ask", reason: "relocation option says she lives there" };
    return yesNo(q, true, "fixed", c.answers.relocation);
  }
  function salary(q, c) {
    const s = c.answers.salary;
    const k = n2(q.label);
    const hourly = /\b(hourly|hrly|per hour|an hour)\b/.test(k);
    const yearly = /\b(yearly|annual\w*|per year)\b/.test(k);
    if (/\b(day rate|daily|per day)\b/.test(k)) return { kind: "ask", reason: "day rate" };
    if (/\b(minimum|lowest|least)\b/.test(k) && !hourly && !/\bmonth/.test(k) && !q.options?.length) return { kind: "value", value: q.type === "number" ? String(s.rangeMin) : fmtMoney(s.rangeMin), source: "fixed" };
    if (hourly && yearly || /\binclude (whether|the unit)\b|\bper project\b|\bhourly monthly\b/.test(k)) {
      if (q.options?.length) return chooseOption(q.options, [/^year(ly)?$/, /^annual(ly)?$/]) ? choice(q, "Yearly", [/^year(ly)?$/, /^annual(ly)?$/], "fixed") : { kind: "ask", reason: "pay in more than one unit" };
      if (q.type === "number") return { kind: "value", value: String(s.single), source: "fixed" };
      return { kind: "value", value: `${fmtMoney(s.rangeMin)} - ${fmtMoney(s.rangeMax)} per year`, source: "fixed" };
    }
    if (hourly) {
      const rate = c.answers.facts?.hourlyRate;
      if (!rate || q.options?.length) return { kind: "ask", reason: "hourly pay" };
      return { kind: "value", value: q.type === "number" ? String(rate) : `$${rate} per hour`, source: "facts" };
    }
    if (/\bmonth(ly)?\b|\bper month\b/.test(n2(q.label))) {
      const m = Math.round(s.single / 12 / 50) * 50;
      return q.options?.length ? { kind: "ask", reason: "monthly pay band" } : { kind: "value", value: q.type === "number" ? String(m) : fmtMoney(m), source: "fixed" };
    }
    const inLabel = parsePay(q.label);
    if (inLabel && q.options?.length && chooseOption(q.options, YES_OPTS) && /\b(align|aligns|acceptable|comfortable|meet|within|okay|ok|work for you)\b/.test(k)) {
      if (inLabel.unit !== "year") return { kind: "ask", reason: "hourly range in the question" };
      return yesNo(q, s.rangeMin <= inLabel.max, "fixed");
    }
    let pay = s.usePostingMidpoint ? parsePay(c.job.salary) : null;
    if (pay && pay.unit === "hour" && yearly) pay = null;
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
  var YES_NO = /^(yes|no|y|n|true|false)[.!]?$/i;
  var YES_NO_Q = /^(are|do|does|did|have|has|had|is|was|were|will|would|can|could|should|may|might|shall|must|i (have|am|agree|consent|confirm|certify|understand|acknowledge))\b/;
  function fitsBox(q, value) {
    if (Array.isArray(value)) return true;
    const v = String(value).trim();
    if (q.type === "date") return /^\d{4}-\d{2}-\d{2}$|^\d{2}\/\d{2}\/\d{4}$/.test(v);
    if (q.type === "number") return /^-?\d+(\.\d+)?$/.test(v.replace(/[$,]/g, ""));
    if ((q.type === "text" || q.type === "textarea" || !q.type) && !q.options?.length && YES_NO.test(v)) return /\byes ?\/ ?no\b/i.test(q.label) || q.label.split(/[.?!:]\s+/).some((x) => YES_NO_Q.test(n2(x)));
    return true;
  }
  function answerFor(q, c) {
    const a = answerRaw(q, c);
    return a.kind === "value" && !fitsBox(q, a.value) ? { kind: "ask", reason: `"${String(a.value)}" does not fit this box` } : a;
  }
  function answerRaw(q, c) {
    const part = / - (month|day|year|mm|dd|yyyy)$/i.exec(q.label);
    if (part) {
      const whole = answerFor({ ...q, label: q.label.slice(0, part.index), type: "date", options: void 0 }, c);
      const m = whole.kind === "value" && typeof whole.value === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(whole.value) : null;
      if (!m) return whole.kind === "value" ? { kind: "ask", reason: "a date" } : whole;
      const p = part[1].toLowerCase();
      const v = p.startsWith("y") ? m[1] : p.startsWith("m") ? m[2] : m[3];
      const src = whole.source;
      if (!q.options?.length) return { kind: "value", value: v, source: src };
      const o = q.options.find((x) => /^\d+$/.test(x.trim()) && Number(x) === Number(v) || p.startsWith("m") && n2(x).startsWith(MONTHS[Number(v) - 1]));
      return o ? { kind: "value", value: o, source: src } : { kind: "ask", reason: "a date" };
    }
    const grouped = /^(city|state|province|country|county|zip( code)?|postal code) - address( line)?( \d)?$/i.exec(q.label.trim());
    if (grouped) return answerFor({ ...q, label: grouped[1] }, c);
    const under = /^(location|address|home address|current address|mailing address|residence) - (city|state|province|country|county|zip( code)?|postal code|street( address)?)$/i.exec(q.label.trim());
    if (under) return answerFor({ ...q, label: under[2] }, c);
    const hashed = /^(.*\S)\s+[0-9a-f]{8}$/.exec(q.label.trim());
    if (hashed && /[a-z]/i.test(hashed[1])) return answerFor({ ...q, label: hashed[1] }, c);
    const key = questionKey(q.label);
    let ruled;
    let held = false;
    for (const [re, f, g] of RULES) {
      if (!re.test(key)) continue;
      const a = f(q, c);
      if (a === NEXT) continue;
      ruled = a;
      const why = a.kind === "value" ? gateFail(q.label, re, "", g, c.job.company) : void 0;
      if (why) ruled = { kind: "ask", reason: `not sure what it asks (${why})` };
      held = ruled.kind === "ask" && (!!why || /\b(authori[sz]\w*|eligib\w*|sponsor\w*|visa|work permit|right to work|citizen\w*|country)\b/.test(key));
      break;
    }
    if (ruled?.kind === "value" && q.type === "checkbox" && !/^(true|false)$/.test(String(ruled.value))) ruled = { kind: "ask", reason: "a tick box" };
    if (ruled?.kind === "value" && q.options?.length && q.type !== "checkbox") {
      const vals = Array.isArray(ruled.value) ? ruled.value : [ruled.value];
      if (!vals.every((v) => q.options.some((o) => n2(o) === n2(v)))) ruled = { kind: "ask", reason: `no option matches "${vals.join(", ")}"` };
    }
    if (ruled && ruled.kind !== "ask") return ruled;
    const fact = factAnswer(q, c, true, held);
    if (fact) return fact;
    if (held) return ruled;
    const mapped = c.answers.factMap?.[key];
    if (mapped && !unsafeToKeep(q.label) && factValue(c.answers.facts, mapped.fact) === mapped.from) {
      if (!q.options?.length) return { kind: "value", value: mapped.answer, source: "facts (matched)" };
      const o = matchOption(q.options, mapped.answer);
      if (o) return { kind: "value", value: o, source: "facts (matched)" };
    }
    const learned = c.answers.learned[key] ?? c.answers.learned[similarKey(key, Object.keys(c.answers.learned)) ?? ""];
    if (learned !== void 0 && !neverLearn(q.label)) {
      if (!q.options?.length && (q.type !== "checkbox" || /^(true|false)$/.test(learned))) return { kind: "value", value: learned, source: "learned" };
      const o = q.options?.length ? matchOption(q.options, learned) : null;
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
  self.__dsPrivate = privateTopic;
  self.__dsKey = questionKey;
  self.__dsSimilar = similarKey;
})();
