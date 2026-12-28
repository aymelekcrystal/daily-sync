/**
 * Generic form reading and filling with Playwright, for any ATS (design 6). Each ATS adapter only says how to
 * reach the form and how to submit; the fields themselves are read from the page as a person would see them.
 * Dry run fills and screenshots, it never clicks submit.
 */
import type { Page } from "playwright-core";
import type { Question } from "../core/types.js";

export interface PageField extends Question {
  /** Value of data-aa-key set on the element (or on the group's first element). */
  key: string;
  /** For radio and checkbox groups: option label -> element key. */
  optionKeys?: Record<string, string>;
  /** Custom dropdown (role=combobox): options are read by opening it. */
  combobox?: boolean;
}

/** Runs in the page. Kept dependency free: Playwright serializes it. */
export function readInPage(): PageField[] {
  const out: PageField[] = [];
  const n = 0;
  const clean = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
  // visible text only: icons carry fallback text ("SVGs not supported by this browser." on Workable) that no
  // person reads, so it must never become part of a question or an option
  const HIDDEN_TEXT = "svg,style,script,noscript,template";
  const txt = (n: Element | null | undefined): string => {
    if (!n) return "";
    if (!n.querySelector(HIDDEN_TEXT)) return clean(n.textContent);
    const c = n.cloneNode(true) as Element;
    c.querySelectorAll(HIDDEN_TEXT).forEach((x) => x.remove());
    return clean(c.textContent);
  };
  const visible = (el: Element) => {
    const s = getComputedStyle(el as HTMLElement);
    const r = (el as HTMLElement).getBoundingClientRect();
    // parked far outside the page (a trap box a person never sees): not visible
    // (a list's own input is no trap: react-select parks the input of a list without search just off the left edge)
    const off = el.getAttribute("role") !== "combobox" && (r.right + window.scrollX < -50 || r.bottom + window.scrollY < -50);
    if (!(s.display !== "none" && s.visibility !== "hidden" && (r.width > 0 || r.height > 0) && !off)) return false;
    // a wrapper nobody can see (a trap for robots: opacity 0, or an absolute box of no size): its boxes are not asked
    // of a person. (A box that is itself see-through is often a drawn tick or file box and stays.)
    let a = el.parentElement;
    for (let i = 0; a && a !== document.body && i < 6; i++, a = a.parentElement) {
      const as = getComputedStyle(a);
      // (a wrapper that fades in is at 0 only for a moment and is read again; one that stays at 0 is a trap)
      if (parseFloat(as.opacity) === 0) return false;
      // clipped away: a "visually hidden" wrapper of one pixel, or one of no height that cuts off what is in it
      if (as.overflow !== "visible" || as.clipPath !== "none" || (as.clip && as.clip !== "auto")) { const ar = a.getBoundingClientRect(); if (ar.width <= 1 || ar.height <= 1) return false; }
      if ((as.position === "absolute" || as.position === "fixed") && as.overflow !== "visible") { const ar = a.getBoundingClientRect(); if (ar.width === 0 && ar.height === 0) return false; }
      if ((as.position === "absolute" || as.position === "fixed") && parseFloat(as.width) === 0 && parseFloat(as.height) === 0) return false;
    }
    return true;
  };
  const byIds = (ids: string | null) => clean((ids ?? "").split(/\s+/).map((id) => txt(document.getElementById(id))).join(" "));
  /** Text of a label that wraps its control, without the control, its options and its shown value. */
  const without = (label: HTMLElement, el: HTMLElement): string => {
    el.setAttribute("data-aa-self", "");
    const c = label.cloneNode(true) as HTMLElement;
    el.removeAttribute("data-aa-self");
    // the label's own child that holds the control goes as a whole, when other text remains (Lever, Paylocity)
    let top = c.querySelector("[data-aa-self]");
    while (top && top.parentElement !== c) top = top.parentElement;
    top?.remove();
    if (txt(c)) return txt(c);
    const d = label.cloneNode(true) as HTMLElement;
    d.querySelectorAll("input,select,textarea,option,ul,[role=listbox],.application-field,[class*=dropdown],[class*=single-value],[class*=placeholder]").forEach((x) => x.remove());
    return txt(d);
  };
  const labelOf = (el: HTMLElement): string => {
    const id = el.id;
    if (id) {
      const l = document.querySelector(`label[for="${CSS.escape(id)}"]`);
      if (l && l.contains(el) && without(l as HTMLElement, el)) return without(l as HTMLElement, el); // Paylocity: the label holds the box and its shown value
      if (l && !l.contains(el) && txt(l)) return txt(l);
    }
    // (what the control itself shows is its value, not its question: Rippling names a list by its own "Select..." text)
    const GENERIC = /^(select|search|choose|please select|select an option|select one)\W*( required)?$/i;
    const lb = byIds((el.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter((x) => { const t = x && document.getElementById(x); return !!t && !el.contains(t); }).join(" "));
    if (lb && !GENERIC.test(lb)) return lb;
    let al = clean(el.getAttribute("aria-label"));
    // a list button named "State –Select–" / "Country United States" (BambooHR): the question without the shown value
    if (al && el.matches('button[aria-haspopup="listbox"]')) {
      const shown = txt(el);
      if (shown && al.length > shown.length && al.endsWith(shown)) al = clean(al.slice(0, -shown.length));
    }
    // three small boxes for one date (Rippling): the question before them, plus which part this is
    if (al && /^(month|day|year|mm|dd|yyyy)$/i.test(al)) {
      const q = precedingText(el);
      return q ? `${q} - ${al.toLowerCase()}` : al;
    }
    // "Select" / "Search" say what the control is, not what is asked (Rippling dropdowns)
    // a Workday question in a fieldset: its legend is the question, however long
    if (el.matches('button[aria-haspopup="listbox"]')) {
      const lg = el.closest("fieldset")?.querySelector("legend");
      if (lg && txt(lg)) return txt(lg);
    }
    // Workday's list buttons say "Select One Required" (the question is in the label or legend)
    if (al && !GENERIC.test(al)) return al;
    const wrap = el.closest("label");
    if (wrap) {
      const t = without(wrap as HTMLElement, el);
      if (t) return t;
    }
    if ((el as HTMLInputElement).type === "checkbox" && el.parentElement && el.parentElement.querySelectorAll("input,select,textarea").length === 1) {
      const own = txt(el.parentElement); // "<div><input type=checkbox> I agree to the terms</div>"
      if (own && own.length < 300) return own;
    }
    const ph = clean(el.getAttribute("placeholder"));
    const genericPh = !ph || /^(type|enter|select|search|start typing|your (answer|response)|choose|\.\.\.)/i.test(ph);
    if (!genericPh && el.closest("fieldset, [class*=address], [class*=Address]")) return ph; // "City", "Zip" inside an address block
    const near = nearbyLabel(el) || (genericPh ? precedingText(el) : "");
    if (near) return near;
    return ph || clean(el.getAttribute("name"));
  };
  /** Question text in a nearby container (custom question cards without label[for]). */
  const nearbyLabel = (el: HTMLElement): string => {
    const LAB = 'label, legend, [class*="label"], [class*="question-title"], [class*="Label"], h3, h4';
    const BOX = "input:not([type=hidden]),select,textarea,[role=combobox]";
    const boxy = (c: HTMLElement) => !!(c.offsetParent || c.getClientRects().length);
    const plain = !/^(radio|checkbox)$/.test((el as HTMLInputElement).type || "");
    // a label that follows its box in a wrapper of their own (floating labels): that box's own label
    const par = el.parentElement;
    if (plain && par && par.querySelectorAll(BOX).length === 1) {
      const ls = Array.from(par.querySelectorAll<HTMLElement>(LAB)).filter((c) => !c.contains(el) && !c.querySelector(BOX) && txt(c));
      if (ls.length === 1 && !!(el.compareDocumentPosition(ls[0]!) & Node.DOCUMENT_POSITION_FOLLOWING) && !((ls[0] as HTMLLabelElement).htmlFor && (ls[0] as HTMLLabelElement).htmlFor !== el.id) && txt(ls[0]!).length < 200) return txt(ls[0]!);
    }
    // a row of labels above a row of boxes ("First name | Last name" over two boxes): paired by position. When the
    // two rows do not have the same count the pairing is not certain and the box gets no label at all.
    if (plain) {
      let q = el.parentElement;
      for (let i = 0; q && i < 4; i++, q = q.parentElement) {
        const labs = Array.from(q.querySelectorAll<HTMLElement>(LAB)).filter((c) => !c.querySelector(BOX) && !(c as HTMLLabelElement).htmlFor && !c.closest("label")?.querySelector(BOX) && txt(c) && boxy(c));
        if (!labs.length) continue;
        const boxes = Array.from(q.querySelectorAll<HTMLElement>(BOX)).filter(boxy);
        if (boxes.length > 8) break;
        // a box with a label of its own ends the row: it is not one of the row's boxes
        const ownLab = (c: HTMLElement) => !!(c.id && document.querySelector(`label[for="${CSS.escape(c.id)}"]`)) || !!c.closest("label") || !!c.getAttribute("aria-label") || !!c.getAttribute("aria-labelledby") || (c as HTMLInputElement).type === "file";
        const items = [...labs.map((n) => ({ n, l: true })), ...boxes.map((n) => ({ n, l: n !== el && ownLab(n) }))].sort((x, y) => (x.n.compareDocumentPosition(y.n) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
        const at = items.findIndex((x) => x.n === el);
        if (at < 0) break;
        let b0 = at; while (b0 > 0 && !items[b0 - 1]!.l) b0--;
        let b1 = at; while (b1 < items.length - 1 && !items[b1 + 1]!.l) b1++;
        let l0 = b0; while (l0 > 0 && items[l0 - 1]!.l) l0--;
        const nb = b1 - b0 + 1, nl = b0 - l0;
        // (only a real row of labels: the same kind of element each; a heading followed by one label is not a row)
        const row = items.slice(l0, b0).every((x) => x.n.tagName === items[l0]!.n.tagName);
        if (nb >= 2 && nl >= 2 && row) return nb === nl ? txt(items[l0 + (at - b0)]!.n) : "";
        break;
      }
    }
    let p = el.parentElement;
    for (let i = 0; p && i < 5; i++, p = p.parentElement) {
      // the closest question text before the field wins (Manatal: "I agree ..." box after "Full Name:")
      const cands = Array.from(p.querySelectorAll<HTMLElement>('label, legend, [class*="label"], [class*="question-title"], [class*="Label"], h3, h4')).reverse();
      for (const cand of cands) {
        if (cand.contains(el) || cand.querySelector("input,select,textarea")) continue;
        if (cand.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING) continue; // label must come before the field
        const t = txt(cand);
        if (t && t.length < 400) {
          // another question's box stands between that label and this box, and this box has plain text of its own
          // right before it: the label is the other question's ("Are you 18?" [list] <p>Felony?</p> [list])
          const mine = (c: HTMLElement) => c === el || ((c as HTMLInputElement).type === "radio" || (c as HTMLInputElement).type === "checkbox") && !!(c as HTMLInputElement).name && (c as HTMLInputElement).name === (el as HTMLInputElement).name;
          const shown = (c: HTMLElement) => !!(c.offsetParent || c.getClientRects().length);
          const between = Array.from(p.querySelectorAll<HTMLElement>("input:not([type=hidden]),select,textarea,[role=combobox]")).some((c) => !mine(c) && !el.contains(c) && !c.contains(el) && shown(c) &&
            !!(cand.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(c.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));
          // (the same when the label is tied to another box by its "for")
          const forId = cand.tagName === "LABEL" ? (cand as HTMLLabelElement).htmlFor : "";
          const others = !!forId && forId !== el.id && !!document.getElementById(forId);
          const i = el as HTMLInputElement;
          const first = !((i.type === "radio" || i.type === "checkbox") && i.name) || document.querySelector(`input[name="${CSS.escape(i.name)}"]`) === el;
          if ((between || others) && first) {
            const own = precedingText(el);
            if (own && own !== t) return own;
            // no words of its own: a follow-up box ("If no, please explain", "Other") is not the neighbour's question.
            // It is named by its own hint or name, never answered as that question.
            return "";
          }
          return t;
        }
      }
      if (p.querySelectorAll("input:not([type=hidden]),select,textarea").length > 6) break; // reached the whole form
    }
    return "";
  };
  /** No label element at all: the plain text right before the control's box (Rippling question cards). */
  const precedingText = (el: HTMLElement): string => {
    let q: HTMLElement | null = el;
    for (let i = 0; q && i < 7; i++, q = q.parentElement) {
      const prev = q.previousElementSibling;
      if (prev && !prev.querySelector("input,select,textarea,[role=combobox],button")) {
        const t = txt(prev);
        if (t && t.length > 2 && t.length < 400) return t;
      }
      if (q.parentElement && q.parentElement.querySelectorAll("input:not([type=hidden]),select,textarea,[role=combobox]").length > 3) break;
    }
    return "";
  };
  const groupLabel = (el: HTMLElement): string => {
    const fs = el.closest("fieldset");
    const lg = fs?.querySelector("legend");
    // the legend of a whole section ("3. Questions" around sixteen boxes, Pinpoint) is not this question's text: a label
    // nearer to the group is
    const i = el as HTMLInputElement;
    const others = fs ? Array.from(fs.querySelectorAll<HTMLInputElement>("input:not([type=hidden]),select,textarea")).filter((x) => x.type !== i.type || (i.type === "radio" && x.name !== i.name)) : [];
    if (lg && txt(lg) && others.length > 1) {
      // (a group inside the section that names this one question says it best: Cisco)
      const gr = el.closest('[role="radiogroup"],[role="group"]');
      if (gr && fs!.contains(gr) && gr !== fs && !others.some((x) => gr.contains(x))) {
        const t = byIds(gr.getAttribute("aria-labelledby")) || clean(gr.getAttribute("aria-label"));
        if (t) return t;
      }
      const own = nearbyLabel(el);
      if (own) return own;
    }
    if (lg && txt(lg)) return txt(lg);
    const g = el.closest('[role="radiogroup"],[role="group"]');
    if (g) {
      const t = byIds(g.getAttribute("aria-labelledby")) || clean(g.getAttribute("aria-label"));
      if (t) return t;
    }
    const near = nearbyLabel(el);
    if (near) return near;
    // nearest ancestor with a label-like child that is not one of the options
    let p = el.parentElement;
    for (let i = 0; p && i < 5; i++, p = p.parentElement) {
      const option = (c: Element) => c.tagName === "LABEL" && !!(c as HTMLLabelElement).htmlFor && !!document.getElementById((c as HTMLLabelElement).htmlFor)?.matches("input,select,textarea");
      const cand = Array.from(p.querySelectorAll(":scope > label, :scope > legend, :scope > p, :scope > span, :scope > div > label")).find((c) => !c.contains(el) && !c.querySelector("input") && !option(c) && txt(c));
      if (cand) return txt(cand);
    }
    return clean(el.getAttribute("name"));
  };
  const reqClass = (el: HTMLElement) => {
    const l = (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) || el.closest('[class*="fieldEntry"],[class*="field-entry"]')?.querySelector("label");
    return !!l && /(^|[\s_-])required/i.test(l.className || "");
  };
  // "required" marked beside the box instead of on it: a star next to the label, the question's wrapper, the group
  const reqNear = (el: HTMLElement) => {
    const star = (n: Element | null | undefined) => /^\s*[*✱]\s*$/.test(n?.textContent ?? "");
    // the label tied to the box, else the one label right before it in a wrapper that holds this one question
    let l: Element | null = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
    const one = el as HTMLInputElement;
    const choice = one.type === "radio" || one.type === "checkbox";
    if (!l || choice) {
      l = null;
      for (let a = el.parentElement, i = 0; a && i < 6 && a.tagName !== "FORM" && a !== document.body; i++, a = a.parentElement) {
        const qs = new Set(Array.from(a.querySelectorAll<HTMLInputElement>("input:not([type=hidden]):not([aria-hidden=true]),select,textarea")).map((x) => (choice && x.name && x.name === one.name ? el : x)));
        if (qs.size > 1) break;
        const prev = a.previousElementSibling;
        if (prev && prev.tagName === "LABEL" && !prev.querySelector("input,select,textarea")) { l = prev; break; }
      }
    }
    if (l && (star(l.nextElementSibling) || star(l.previousElementSibling))) return true;
    // (a group can sit inside another one that carries the mark: Cisco; the outer one counts when it holds this one question)
    const GROUP = '[role="radiogroup"],[role="group"]';
    const near = el.closest(GROUP);
    for (let gr = near; gr; gr = gr.parentElement?.closest(GROUP) ?? null) {
      if (gr.getAttribute("aria-required") !== "true") continue;
      if (gr === near || new Set(Array.from(gr.querySelectorAll<HTMLInputElement>("input:not([type=hidden]),select,textarea")).map((x) => (x.type === "radio" || x.type === "checkbox") && x.name ? "g:" + x.name : x)).size === 1) return true;
    }
    // a star drawn by the style sheet after or before the label
    // (or a part of the label: Pinpoint marks a span inside it)
    if (l) for (const n of [l, ...Array.from(l.children)]) for (const ps of ["::after", "::before"]) { try { if (/[*✱]/.test(getComputedStyle(n, ps).content || "")) return true; } catch { /* no styles */ } }
    // "required" said by a wrapper's class or data mark: the nearest wrapper that holds this one question
    let w: HTMLElement | null = null;
    let up = el.parentElement;
    for (let i = 0; up && up !== document.body && up.tagName !== "FORM" && i < 4; i++, up = up.parentElement) {
      if (/(^|[\s_-])(is-)?required($|[\s_-])/i.test(typeof up.className === "string" ? up.className : "") || up.hasAttribute("data-required") && up.getAttribute("data-required") !== "false") { w = up; break; }
    }
    if (!w) return false;
    const names = new Set(Array.from(w.querySelectorAll<HTMLInputElement>("input:not([type=hidden]),select,textarea")).map((x) => (x.type === "radio" || x.type === "checkbox") && x.name ? "g:" + x.name : x));
    return names.size <= 1;       // the wrapper of this one question, not of the whole form
  };
  const isReq = (el: HTMLElement, label: string) =>
    reqNear(el) || (el as HTMLInputElement).required || el.getAttribute("aria-required") === "true" || /\brequired$/i.test(el.getAttribute("aria-label") ?? "") || /[*✱]|\(required\)/i.test(label) || /[a-z)]\s+Required$/.test(label) || reqClass(el);
  // A key stays with its box for the life of the page: numbering from f0 on every read gave a later step of a
  // multi-step form the keys of the hidden first step, so its boxes were never filled and counted as filled
  // (audit 2026-12-24). New boxes get the next number of a page-wide counter.
  const tag = (el: Element) => {
    const had = el.getAttribute("data-aa-key");
    // a copied row ("Add another") carries its original's key: only the first holder keeps it
    if (had && document.querySelector(`[data-aa-key="${had}"]`) === el) return had;
    // the counter sits on the page itself, so every reader of this page continues the same numbering
    const root = document.documentElement;
    const next = Number(root.getAttribute("data-aa-n") ?? n) || 0;
    root.setAttribute("data-aa-n", String(next + 1));
    const k = `f${next}`;
    el.setAttribute("data-aa-key", k);
    return k;
  };
  // "First Name | Prénom" -> "First Name"; drop required markers
  const strip = (l: string) => l.split(" | ")[0]!.replace(/\s+(choose|select|upload|attach) (a )?file\b/i, "").replace(/[*✱]/g, " ").replace(/\(required\)/gi, " ").replace(/\s+/g, " ").trim().replace(/([a-z)])\s+Required$/, "$1").replace(/\s*:$/, "");

  // Checkbox lists where every box has its own name but all point at one question with aria-labelledby
  // (Workable: aria-labelledby="<question>_label checkbox_label_<box>"): one multi-choice question, not N boxes
  const sharedQuestion = (el: HTMLElement): string | undefined => {
    if ((el as HTMLInputElement).type !== "checkbox") return undefined;
    const holder = el.closest("[aria-labelledby]");
    const ids = (holder?.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean);
    return ids.length >= 2 && document.getElementById(ids[0]!) && !holder!.contains(document.getElementById(ids[0]!)) ? `lb:${ids[0]}` : undefined;
  };
  // Yes/No button pairs (Ashby: <button aria-pressed data-option="yes"> + a hidden checkbox): one radio-like question
  const yesNo = Array.from(document.querySelectorAll<HTMLElement>('[class*="yesno"], [class*="yes-no"], [class*="YesNo"]')).filter(
    (c) => c.querySelectorAll("button[aria-pressed]").length >= 2 && visible(c) && !c.parentElement?.closest('[class*="yesno"], [class*="yes-no"], [class*="YesNo"]'),
  );
  for (const c of yesNo) {
    c.setAttribute("data-aa-skip", "");
    const entry = c.closest('[class*="fieldEntry"],[class*="field-entry"]') ?? c.parentElement!;
    const lab = entry.querySelector("label") as HTMLElement | null;
    const label = txt(lab) || nearbyLabel(c);
    const optionKeys: Record<string, string> = {};
    for (const b of Array.from(c.querySelectorAll<HTMLElement>("button[aria-pressed]"))) optionKeys[txt(b)] = tag(b);
    const req = /[*✱]/.test(label) || (!!lab && /(^|[\s_-])required/i.test(lab.className || ""));
    out.push({ key: optionKeys[Object.keys(optionKeys)[0]!]!, label: strip(label), type: "radio", required: req, options: Object.keys(optionKeys), optionKeys });
  }
  // custom radio / checkbox groups drawn without inputs (<div role="radiogroup"><div role="radio">): one question
  for (const c of Array.from(document.querySelectorAll<HTMLElement>('[role="radiogroup"], [role="group"]'))) {
    // only the innermost group is a question: a section that holds other groups, lists or boxes is not one
    if (c.parentElement?.closest("[data-aa-skip]") || c.querySelector('select, textarea, [role="radiogroup"], [role="group"], [role="combobox"], [contenteditable]') || !visible(c)) continue;
    // (a hidden twin input inside each drawn choice is the site's own helper, not a box of its own: Rippling)
    if (Array.from(c.querySelectorAll("input")).some((x) => !(x.getAttribute("aria-hidden") === "true" && x.closest('[role="radio"], [role="checkbox"]')))) continue;
    const opts = Array.from(c.querySelectorAll<HTMLElement>('[role="radio"], [role="checkbox"]')).filter((o) => txt(o));
    if (opts.length < 2) continue;
    c.setAttribute("data-aa-skip", "");
    const label = byIds(c.getAttribute("aria-labelledby")) || clean(c.getAttribute("aria-label")) || nearbyLabel(c) || precedingText(c);
    const optionKeys: Record<string, string> = {};
    for (const o of opts) optionKeys[txt(o)] = tag(o);
    const radio = opts[0]!.getAttribute("role") === "radio";
    out.push({ key: optionKeys[Object.keys(optionKeys)[0]!]!, label: strip(label), type: radio ? "radio" : "multiselect", required: c.getAttribute("aria-required") === "true" || /[*✱]|\(required\)/i.test(label), options: Object.keys(optionKeys), optionKeys });
  }
  let solo = 0;
  const holders = new Map<Element, string>();
  const unnamed = (el: HTMLInputElement, t: string): string => {
    let p = el.parentElement;
    for (let i = 0; p && i < 5 && p.tagName !== "FORM" && p !== document.body; i++, p = p.parentElement) {
      const same = Array.from(p.querySelectorAll<HTMLInputElement>(`input[type="${t}"]`)).filter((x) => !x.name && !x.id);
      if (same.length < 2) continue;
      if (p.querySelector(`input:not([type="${t}"]):not([type=hidden]), select, textarea`)) break;
      if (!holders.has(p)) holders.set(p, `__grp${holders.size}`);
      return holders.get(p)!;
    }
    return `__solo${solo++}`;
  };
  const groups = new Map<string, HTMLInputElement[]>();
  // Workday: its lists are buttons that open a listbox, and "How did you hear about us?" is a search prompt
  const WD_LIST = 'button[aria-haspopup="listbox"]';
  const WD_PROMPT = '[data-uxi-widget-type="selectinput"]';
  const els = Array.from(document.querySelectorAll<HTMLElement>(`input, textarea, select, [role=combobox], ${WD_LIST}`));
  for (const el of els) {
    if (el.closest("[data-aa-skip]")) continue;
    // bot traps ("honeypot" fields a person never sees or fills): never touch them
    const ident = [el.getAttribute("name"), el.id, el.getAttribute("data-automation-id")].join(" ").toLowerCase();
    if (/honey|beecatcher|bot.?trap|hp_|_hp\b/.test(ident)) continue;
    const t = (el.getAttribute("type") ?? "").toLowerCase();
    if (el.tagName === "INPUT" && ["hidden", "submit", "button", "image", "reset", "search"].includes(t)) continue;
    if (el.tagName === "INPUT" && (t === "radio" || t === "checkbox")) {
      // boxes without name and id: those that sit together (a holder with two or more of them and no other field)
      // are one question; a lone checkbox stands alone
      const name = sharedQuestion(el) ?? (((el as HTMLInputElement).name || el.id) || unnamed(el as HTMLInputElement, t));
      const g = groups.get(name) ?? [];
      g.push(el as HTMLInputElement);
      groups.set(name, g);
      continue;
    }
    if (t !== "file" && !visible(el)) continue; // file inputs are often hidden behind a button
    // helper inputs of custom selects (react-select keeps a hidden required input for validation)
    if (el.getAttribute("aria-hidden") === "true" || (el.tabIndex === -1 && el.tagName === "INPUT" && t !== "file" && !el.getAttribute("role"))) continue;
    // the plain text box Workday keeps beside each list button is its helper, not a question
    if (el.tagName === "INPUT" && (el as HTMLInputElement).type === "text" && !el.id && !el.getAttribute("name") && el.previousElementSibling?.matches(WD_LIST)) continue;
    // <div role="combobox"><input></div> (ARIA 1.1, MUI, Downshift): the box inside is the one list, not two fields
    const inner = el.tagName !== "INPUT" && el.getAttribute("role") === "combobox" ? Array.from(el.querySelectorAll<HTMLInputElement>("input")).find((x) => visible(x) && ["", "text", "search"].includes((x.getAttribute("type") ?? "").toLowerCase()) && x.getAttribute("aria-hidden") !== "true" && !(x.tabIndex === -1 && !x.getAttribute("role")) && !x.readOnly) : undefined;
    if (inner && !el.closest("lyte-dropdown") && !el.querySelector("lyte-dropdown")) continue;
    const wrapped = el.tagName === "INPUT" && !!el.parentElement?.closest("[role=combobox]") && !el.closest("lyte-dropdown");
    let label = labelOf(el);
    // a file box with no words of its own ("Upload", "Attach", nothing) is named by what stands around it. One that
    // names another paper ("Unofficial transcript", "Portfolio") keeps its name: the form's word "Resume" further up
    // made every file box a resume box, and her resume went into all of them.
    const bare = /^[\s*:]*((upload|attach|attachment|choose|select|browse|add|drop|file|files|document|documents|input|doc|docx|pdf|rtf|txt|a|your|here|or|to|drag|and|no|chosen)[\s*:.,()/-]*)*$/i.test(label);
    if (t === "file" && !/r[eé]sum[eé]|cv|cover/i.test(label) && bare) {
      // the words between the file box before this one and this box name it ("Resume/CV * [Upload File] Cover Letter
      // [Upload File]": two boxes that say only "Upload File", CareerPlug, Rippling, BambooHR)
      let a = el.parentElement;
      for (let i = 0; a && a !== document.body && i < 10; i++, a = a.parentElement) {
        const r = document.createRange();
        const prev = Array.from(a.querySelectorAll('input[type="file"]')).filter((x) => x !== el && !!(x.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)).pop();
        if (prev) r.setStartAfter(prev); else r.setStart(a, 0);
        r.setEndBefore(el);
        const holder = document.createElement("div");
        holder.appendChild(r.cloneContents());
        const said = txt(holder).slice(-400);
        const hits = Array.from(said.matchAll(/(r[eé]sum[eé]\s*\/\s*cv|r[eé]sum[eé]|curriculum vitae|\bcv\b|cover letter|transcript|portfolio|certificat\w*|photo|other (document|file|attachment)s?)(\s*[*✱])?/gi));
        const h = hits[hits.length - 1];
        if (h) {
          if (/^(r|cv|curr|cover)/i.test(h[1]!)) label = h[1]!.normalize("NFD").replace(/[\u0300-\u036f]/g, "") + (h[3] ? " *" : "");
          else label = h[1]!;
          break;
        }
        if (prev || a.tagName === "FORM") break;
      }
    }
    if (t === "file" && !/r[eé]sum[eé]|cv|cover|transcript|portfolio|certificat|photo|other/i.test(label) && bare) {
      let p = el.parentElement;
      for (let i = 0; p && i < 5; i++, p = p.parentElement) {
        if (Array.from(p.querySelectorAll('input[type="file"]')).some((x) => x !== el)) break; // a block shared with another file box says nothing about this one
        const m = /(r[eé]sum[eé]\s*\/\s*cv|r[eé]sum[eé]|curriculum vitae|\bcv\b|cover letter)/i.exec(p.textContent ?? "");
        if (m) {
          label = m[1]!.normalize("NFD").replace(/[\u0300-\u036f]/g, "") + (/[*✱]/.test(p.textContent ?? "") && /\b(required)\b|[*✱]/.test(label + (p.querySelector("label")?.textContent ?? "")) ? " *" : "");
          break;
        }
      }
    }
    const type: Question["type"] =
      el.tagName === "TEXTAREA" ? "textarea"
      : el.tagName === "SELECT" ? ((el as HTMLSelectElement).multiple ? "multiselect" : "select")
      : el.getAttribute("role") === "combobox" || wrapped || el.matches(WD_LIST) || el.matches(WD_PROMPT) ? "select"
      : t === "file" ? "file" : t === "email" ? "email" : t === "tel" ? "phone" : t === "url" ? "url" : t === "number" ? "number" : t === "date" ? "date" : "text";
    const f: PageField = { key: tag(el), label: strip(label), type, required: isReq(el, label) };
    if (el.tagName === "SELECT") f.options = Array.from((el as HTMLSelectElement).options).map((o) => clean(o.textContent)).filter((o) => o && !/^(select|choose|please select|--)/i.test(o));
    if (el.getAttribute("role") === "combobox" || wrapped || el.matches(WD_LIST) || el.matches(WD_PROMPT)) f.combobox = true;
    out.push(f);
  }
  for (const g of groups.values()) {
    const first = g[0]!;
    // a box drawn by the site over a hidden input is still there when its label shows (wrapping it, or label[for]: Oracle)
    const shownLabel = (x: HTMLInputElement) => { const l = x.closest("label") ?? (x.id ? document.querySelector(`label[for="${CSS.escape(x.id)}"]`) : null); return !!l && visible(l); };
    if (!g.some(visible) && !g.some(shownLabel)) continue;
    const isRadio = first.type === "radio";
    if (!isRadio && g.length === 1) {
      const label = labelOf(first);
      out.push({ key: tag(first), label: strip(label), type: "checkbox", required: isReq(first, label) });
      continue;
    }
    const shared = sharedQuestion(first);
    const label = (shared && txt(document.getElementById(shared.slice(3)))) || groupLabel(first);
    const optionKeys: Record<string, string> = {};
    // choices written as plain text beside the buttons ("( ) Yes ( ) No" under one label): each button then reads as
    // the question itself, so take the text right after the button, else its value
    const after = (x: HTMLInputElement): string => {
      for (let n = x.nextSibling; n; n = n.nextSibling) {
        if (n.nodeType === 3) { const v = clean(n.textContent); if (v) return v; continue; }
        if (n.nodeType !== 1) continue;
        const e = n as HTMLElement;
        if (e.tagName === "BR") continue;
        if (e.matches("input,select,textarea") || e.querySelector("input,select,textarea")) return "";
        return clean(e.textContent);
      }
      return "";
    };
    // "Yes ( ) No ( )": the words stand before each button. Then the last button has nothing after it and the first
    // has a word before it; reading "after" would name every button by its neighbour's word.
    const before = (x: HTMLInputElement): string => {
      for (let n = x.previousSibling; n; n = n.previousSibling) {
        if (n.nodeType === 3) { const v = clean(n.textContent); if (v) return v; continue; }
        if (n.nodeType !== 1) continue;
        const e = n as HTMLElement;
        if (e.tagName === "BR") continue;
        if (e.matches("input,select,textarea") || e.querySelector("input,select,textarea")) return "";
        return clean(e.textContent);
      }
      return "";
    };
    const names = g.map((x) => strip(labelOf(x)));
    const same = new Set(names).size < g.length || names.some((n) => !!n && n === strip(label));
    const lead = same && g.length > 1 && !after(g[g.length - 1]!) && !!before(g[0]!);
    g.forEach((x, i) => { optionKeys[(same ? (lead ? before(x) : after(x)) || x.value : names[i] || x.value) || `option ${i + 1}`] = tag(x); });
    out.push({ key: optionKeys[Object.keys(optionKeys)[0]!]!, label: strip(label), type: isRadio ? "radio" : "multiselect", required: g.some((x) => x.required) || isReq(first, label), options: Object.keys(optionKeys), optionKeys });
  }
  // a country-code picker in front of the phone box, labelled only "Search" / "Select" (Rippling)
  out.forEach((f, i) => {
    const next = out[i + 1];
    // (the flag button's name ends in the country it shows, which is its value: Recruitee)
    if (/^select country calling code\s*:/i.test(f.label)) f.label = "Phone country code";
    else if (f.type === "select" && /^(search|select\W*|)$/i.test(f.label) && next && (next.type === "phone" || /phone/i.test(next.label))) f.label = "Phone country code";
    // the flag picker of a phone widget carries the phone box's own label (intl-tel-input): it is the country code
    else if (f.combobox && next && !next.combobox && f.label === next.label && (next.type === "phone" || /phone|mobile/i.test(next.label))) f.label = "Phone country code";
  });
  // one label "Name" over two boxes, the second named only by its hint ("Last"): two parts, never the whole name in the first
  out.forEach((f, i) => {
    const next = out[i + 1];
    if (next && !f.optionKeys && !next.optionKeys && f.type !== "file" && /^(full |your |legal )?name\W*$/i.test(f.label.trim()) && /^(last|family)( name)?\W*$|^surname\W*$/i.test(next.label.trim())) {
      f.label = "First name"; next.label = "Last name";
    }
  });
  // several boxes with the same question text (an address block: street, city, state, ZIP all labelled "Address"):
  // name each part from its placeholder or field name, so answers are kept apart
  const seen: Record<string, number> = {};
  for (const f of out) seen[f.label] = (seen[f.label] ?? 0) + 1;
  const PARTS: [RegExp, string][] = [[/street|address.?(1|line.?1)?$|addr1|line1/i, "Street"], [/address.?2|line.?2|addr2|apt|suite|unit/i, "Address line 2"], [/city|town|locality/i, "City"], [/state|province|region/i, "State"], [/zip|postal|post.?code/i, "ZIP"], [/country/i, "Country"]];
  for (const f of out) {
    if ((seen[f.label] ?? 0) < 2 || f.optionKeys) continue;
    // a label that already names its part ("State" whose box is called "town": Pinpoint) keeps it
    if (/^(state|city|town|country|county|province)$/i.test(f.label.trim())) continue;
    const e = document.querySelector(`[data-aa-key="${f.key}"]`) as HTMLElement | null;
    if (!e) continue;
    const ph = clean(e.getAttribute("placeholder"));
    const ident = [e.getAttribute("name"), e.id, e.getAttribute("autocomplete"), ph].join(" ");
    const part = PARTS.find(([re]) => re.test(ident))?.[1] ?? (ph && !/^(type|enter|select|search|start typing|your|choose)/i.test(ph) ? ph : "");
    if (part && part.toLowerCase() !== f.label.toLowerCase()) f.label = `${f.label} - ${part}`;
  }
  return out;
}

export async function readFields(page: Page): Promise<PageField[]> {
  // tsx/esbuild wrap named functions with __name(); that helper does not exist inside the page
  const fields = (await page.evaluate(`(() => { var __name = (f) => f; return (${readInPage.toString()})(); })()`)) as PageField[];
  for (const f of fields.filter((x) => x.combobox)) f.options = await comboOptions(page, f.key);
  return fields;
}

/** Options of custom dropdowns: ARIA role, or react-select's class/id names (Greenhouse, Ashby). */
export const OPTION = '[role="option"], [class*="select__option"], [id*="-option-"]';

/** Options that this box opened: not those of another list that stayed open (they were read, and clicked, as this question's). */
export const FRESH = OPTION.split(", ").map((x) => x + ":not([data-aa-stale])").join(", ");

/** Note whose list the options now on show are (the box that opened them). */
const ownOptions = (page: Page, key: string): Promise<void> =>
  page.evaluate(`(() => { for (const e of document.querySelectorAll(${JSON.stringify(FRESH)})) { const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && !e.hasAttribute("data-aa-of")) e.setAttribute("data-aa-of", ${JSON.stringify(key)}); } })()`).then(() => {}, () => {});

async function openCombo(page: Page, key: string): Promise<void> {
  // whatever option is on show before this box is opened belongs to another list (unless this box opened it
  // before: a list that never closes is still this box's own)
  await page.evaluate(`(() => { const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    for (const e of document.querySelectorAll("[data-aa-stale]")) e.removeAttribute("data-aa-stale");
    for (const e of document.querySelectorAll(${JSON.stringify(OPTION)})) if (vis(e) && e.getAttribute("data-aa-of") !== ${JSON.stringify(key)}) e.setAttribute("data-aa-stale", "1"); })()`).catch(() => {});
  const el = page.locator(`[data-aa-key="${key}"]`);
  // react-select inputs are tiny or covered: click the control around them, else focus and use the keyboard
  const control = el.locator('xpath=ancestor::*[contains(@class,"control")][1]');
  if (await control.count()) await control.first().click({ timeout: 1500 }).catch(() => {});
  else await el.click({ timeout: 1500 }).catch(() => {});
  await el.focus().catch(() => {});
  await page.keyboard.press("ArrowDown").catch(() => {});
}

/** Close the list this box opened: Escape, and where the site ignores Escape, the control once more, then a click beside it. */
async function closeCombo(page: Page, key: string): Promise<void> {
  await page.keyboard.press("Escape").catch(() => {});
  const open = async () => (await page.locator(FRESH).filter({ visible: true }).count().catch(() => 0)) > 0;
  if (!(await open())) return;
  const el = page.locator(`[data-aa-key="${key}"]`);
  const control = el.locator('xpath=ancestor::*[contains(@class,"control")][1]');
  await ((await control.count()) ? control.first() : el).click({ timeout: 1500 }).catch(() => {});
  if (await open()) await page.mouse.click(2, 2).catch(() => {});
}

async function comboOptions(page: Page, key: string): Promise<string[]> {
  try {
    await openCombo(page, key);
    const opts = page.locator(FRESH).filter({ visible: true });
    await opts.first().waitFor({ timeout: 2500 });
    await ownOptions(page, key);
    const texts = [...new Set((await opts.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean))];
    await closeCombo(page, key);
    return texts.length > 300 ? [] : texts; // huge lists (countries, cities) are searched by typing instead
  } catch {
    await closeCombo(page, key).catch(() => {});
    return [];
  }
}

export interface FillValue {
  field: PageField;
  value?: string | string[];
  file?: string;
}

/** Fill one field. Returns an error text instead of throwing, so one bad field does not stop the report. */
export async function fillField(page: Page, v: FillValue): Promise<string | null> {
  const f = v.field;
  const loc = (k: string) => page.locator(`[data-aa-key="${k}"]`);
  try {
    if (v.file) {
      await loc(f.key).setInputFiles(v.file);
      return null;
    }
    const val = v.value;
    if (val === undefined) return null;
    const vals = Array.isArray(val) ? val : [val];
    if (f.optionKeys) {
      for (const o of vals) {
        const k = f.optionKeys[o];
        if (!k) return `option "${o}" not on the form`;
        const isButton = await loc(k).evaluate((e) => e.tagName !== "INPUT");
        if (isButton) {
          if ((await loc(k).getAttribute("aria-pressed")) !== "true" && (await loc(k).getAttribute("aria-checked")) !== "true") await loc(k).click({ timeout: 5000 });
        } else await loc(k).check({ force: true });
      }
      return null;
    }
    if (f.type === "checkbox") {
      if (vals[0] === "true") await loc(f.key).check({ force: true });
      return null;
    }
    if (f.combobox) {
      const want = vals[0]!;
      const exact = f.options?.find((o) => o === want);
      // a place like "Raleigh, NC": search by the city, then take the option in the right state
      const city = !exact && want.includes(",") ? want.split(",")[0]!.trim() : want;
      await openCombo(page, f.key);
      await page.keyboard.type(city, { delay: 30 });
      const opts = page.locator(FRESH).filter({ visible: true });
      await opts.first().waitFor({ timeout: 6000 }); // location boxes search as you type
      await ownOptions(page, f.key);
      const texts = (await opts.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
      let i = texts.findIndex((t) => t === want);
      if (i < 0 && city !== want) i = texts.findIndex((t) => t.startsWith(city) && placeMatches(t, want));
      if (i < 0 && city === want) i = texts.findIndex((t) => t.toLowerCase().startsWith(want.toLowerCase()));
      if (i < 0) {
        await closeCombo(page, f.key);
        return `no option matches "${want}"`;
      }
      await opts.nth(i).click({ timeout: 3000 });
      return null;
    }
    if (f.type === "select" || f.type === "multiselect") {
      await loc(f.key).selectOption(vals.map((label) => ({ label })), { timeout: 5000 });
      return null;
    }
    await loc(f.key).fill(vals.join(", "), { timeout: 5000 });
    return null;
  } catch (e) {
    return (e as Error).message.split("\n")[0]!.slice(0, 160);
  }
}

/** The form as it is now, without opening the custom dropdowns again (their options are taken from `known`). */
async function reread(page: Page, known: PageField[]): Promise<PageField[]> {
  const fresh = (await page.evaluate(`(() => { var __name = (f) => f; return (${readInPage.toString()})(); })()`)) as PageField[];
  for (const f of fresh.filter((x) => x.combobox)) f.options = known.find((k) => k.combobox && k.label === f.label)?.options;
  return fresh;
}

/**
 * Fill a whole form and report what is still empty, the way a person would check it: fill, look at the page
 * again, fill once more what did not take (forms that redraw themselves drop a first answer or our marks), look
 * again. Returns the fields of the last look and the required ones that are still empty. Never submits.
 */
export async function fillAll(page: Page, fields: PageField[], valueFor: (f: PageField) => Omit<FillValue, "field"> | undefined): Promise<{ fields: PageField[]; empty: PageField[]; errors: number }> {
  let errors = 0;
  let now = fields;
  let emptyKeys = new Set<string>();
  for (let pass = 0; pass < 2; pass++) {
    const todo = pass === 0 ? now : now.filter((f) => emptyKeys.has(f.key));
    let did = 0;
    for (const f of todo) {
      const v = valueFor(f);
      if (!v || (v.file === undefined && v.value === undefined)) continue;
      did++;
      if ((await fillField(page, { field: f, ...v })) && pass === 1) errors++;
    }
    if (pass === 1 && !did) break;
    await page.waitForTimeout(600);
    now = await reread(page, now).catch(() => now);
    emptyKeys = new Set(await emptyFields(page, now).catch(() => [] as string[]));
  }
  return { fields: now, empty: now.filter((f) => f.required && emptyKeys.has(f.key)), errors };
}

const STATES: Record<string, string> = { NC: "north carolina", CA: "california", NY: "new york", TX: "texas", VA: "virginia", SC: "south carolina", GA: "georgia", FL: "florida" };

/** "Raleigh, North Carolina, United States" matches "Raleigh, NC". */
export function placeMatches(option: string, want: string): boolean {
  const o = option.toLowerCase();
  const st = want.split(",")[1]?.trim() ?? "";
  if (!st) return true;
  return new RegExp(`\\b${st.toLowerCase()}\\b`).test(o) || (STATES[st.toUpperCase()] ? o.includes(STATES[st.toUpperCase()]!) : false);
}

/**
 * After filling: which of these fields are still empty on the page (as a person would see it)? Used to never
 * call a form "ready" when a required box stayed blank (custom dropdowns, uploads that did not take...).
 */
export async function emptyFields(page: Page, fields: PageField[]): Promise<string[]> {
  const spec = fields.map((f) => ({ key: f.key, type: f.type, combobox: !!f.combobox, optionKeys: f.optionKeys ? Object.values(f.optionKeys) : [] }));
  return (await page.evaluate(`(() => {
    var spec = ${JSON.stringify(spec)};
    var el = function (k) { return document.querySelector('[data-aa-key="' + k + '"]'); };
    var out = [];
    spec.forEach(function (f) {
      var e = el(f.key);
      if (f.optionKeys.length) {
        if (!f.optionKeys.some(function (k) { var x = el(k); return x && (x.checked || x.getAttribute("aria-pressed") === "true" || x.getAttribute("aria-checked") === "true"); })) out.push(f.key);
        return;
      }
      if (!e) return;
      if (f.type === "file") { if (!(e.files && e.files.length)) out.push(f.key); return; }
      if (f.combobox) {
        var box = e.closest('[class*="control"]') || e.closest('[class*="container"]') || e.parentElement;
        var v = box && box.querySelector('[class*="singleValue"],[class*="single-value"],[class*="multiValue"],[class*="multi-value"]');
        var t = (box ? box.innerText : "").replace(/\\s+/g, " ").trim();
        if (!v && !(e.value || "").trim() && (!t || /^(select|choose|start typing|search|type)/i.test(t))) out.push(f.key);
        return;
      }
      if (e.tagName === "SELECT") { var o = e.options[e.selectedIndex]; if (!e.value || (o && /^(select|choose|please|--)/i.test(o.text.trim()))) out.push(f.key); return; }
      if (f.type === "checkbox") { if (!e.checked) out.push(f.key); return; }
      if (!(e.value || "").trim()) out.push(f.key);
    });
    return out;
  })()`)) as string[];
}
