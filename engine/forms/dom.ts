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
function readInPage(): PageField[] {
  const out: PageField[] = [];
  let n = 0;
  const clean = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
  const visible = (el: Element) => {
    const s = getComputedStyle(el as HTMLElement);
    const r = (el as HTMLElement).getBoundingClientRect();
    return s.display !== "none" && s.visibility !== "hidden" && (r.width > 0 || r.height > 0);
  };
  const byIds = (ids: string | null) => clean((ids ?? "").split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" "));
  const labelOf = (el: HTMLElement): string => {
    const id = el.id;
    if (id) {
      const l = document.querySelector(`label[for="${CSS.escape(id)}"]`);
      if (l && clean(l.textContent)) return clean(l.textContent);
    }
    const lb = byIds(el.getAttribute("aria-labelledby"));
    if (lb) return lb;
    const al = clean(el.getAttribute("aria-label"));
    if (al) return al;
    const wrap = el.closest("label");
    if (wrap && clean(wrap.textContent)) return clean(wrap.textContent);
    return clean(el.getAttribute("placeholder")) || clean(el.getAttribute("name"));
  };
  const groupLabel = (el: HTMLElement): string => {
    const fs = el.closest("fieldset");
    const lg = fs?.querySelector("legend");
    if (lg && clean(lg.textContent)) return clean(lg.textContent);
    const g = el.closest('[role="radiogroup"],[role="group"]');
    if (g) {
      const t = byIds(g.getAttribute("aria-labelledby")) || clean(g.getAttribute("aria-label"));
      if (t) return t;
    }
    // nearest ancestor with a label-like child that is not one of the options
    let p = el.parentElement;
    for (let i = 0; p && i < 5; i++, p = p.parentElement) {
      const cand = p.querySelector(":scope > label, :scope > legend, :scope > p, :scope > span, :scope > div > label");
      if (cand && !cand.contains(el) && !cand.querySelector("input") && clean(cand.textContent)) return clean(cand.textContent);
    }
    return clean(el.getAttribute("name"));
  };
  const isReq = (el: HTMLElement, label: string) =>
    (el as HTMLInputElement).required || el.getAttribute("aria-required") === "true" || /\*|\(required\)/i.test(label);
  const tag = (el: Element) => {
    const k = `f${n++}`;
    el.setAttribute("data-aa-key", k);
    return k;
  };
  const strip = (l: string) => l.replace(/\s*\*\s*$/, "").replace(/\s*\(required\)\s*$/i, "").trim();

  const groups = new Map<string, HTMLInputElement[]>();
  const els = Array.from(document.querySelectorAll<HTMLElement>("input, textarea, select, [role=combobox]"));
  for (const el of els) {
    if (el.closest("[data-aa-skip]")) continue;
    const t = (el.getAttribute("type") ?? "").toLowerCase();
    if (el.tagName === "INPUT" && ["hidden", "submit", "button", "image", "reset", "search"].includes(t)) continue;
    if (el.tagName === "INPUT" && (t === "radio" || t === "checkbox")) {
      const name = (el as HTMLInputElement).name || el.id;
      const g = groups.get(name) ?? [];
      g.push(el as HTMLInputElement);
      groups.set(name, g);
      continue;
    }
    if (t !== "file" && !visible(el)) continue; // file inputs are often hidden behind a button
    if (el.getAttribute("role") === "combobox" && el.tagName === "INPUT" && el.closest("[role=combobox]") !== el) continue;
    const label = labelOf(el);
    const type: Question["type"] =
      el.tagName === "TEXTAREA" ? "textarea"
      : el.tagName === "SELECT" ? ((el as HTMLSelectElement).multiple ? "multiselect" : "select")
      : el.getAttribute("role") === "combobox" ? "select"
      : t === "file" ? "file" : t === "email" ? "email" : t === "tel" ? "phone" : t === "url" ? "url" : t === "number" ? "number" : t === "date" ? "date" : "text";
    const f: PageField = { key: tag(el), label: strip(label), type, required: isReq(el, label) };
    if (el.tagName === "SELECT") f.options = Array.from((el as HTMLSelectElement).options).map((o) => clean(o.textContent)).filter((o) => o && !/^(select|choose|please select|--)/i.test(o));
    if (el.getAttribute("role") === "combobox") f.combobox = true;
    out.push(f);
  }
  for (const g of groups.values()) {
    const first = g[0]!;
    if (!g.some(visible) && !g.some((x) => x.closest("label") && visible(x.closest("label")!))) continue;
    const isRadio = first.type === "radio";
    if (!isRadio && g.length === 1) {
      const label = labelOf(first);
      out.push({ key: tag(first), label: strip(label), type: "checkbox", required: isReq(first, label) });
      continue;
    }
    const label = groupLabel(first);
    const optionKeys: Record<string, string> = {};
    for (const x of g) optionKeys[labelOf(x) || x.value] = tag(x);
    out.push({ key: optionKeys[Object.keys(optionKeys)[0]!]!, label: strip(label), type: isRadio ? "radio" : "multiselect", required: g.some((x) => x.required) || isReq(first, label), options: Object.keys(optionKeys), optionKeys });
  }
  return out;
}

export async function readFields(page: Page): Promise<PageField[]> {
  // tsx/esbuild wrap named functions with __name(); that helper does not exist inside the page
  const fields = (await page.evaluate(`(() => { var __name = (f) => f; return (${readInPage.toString()})(); })()`)) as PageField[];
  for (const f of fields.filter((x) => x.combobox)) f.options = await comboOptions(page, f.key);
  return fields;
}

async function comboOptions(page: Page, key: string): Promise<string[]> {
  const el = page.locator(`[data-aa-key="${key}"]`);
  try {
    await el.click({ timeout: 3000 });
    const opts = page.locator('[role="option"]');
    await opts.first().waitFor({ timeout: 2000 });
    const texts = (await opts.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
    await page.keyboard.press("Escape");
    return texts;
  } catch {
    await page.keyboard.press("Escape").catch(() => {});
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
        await loc(k).check({ force: true });
      }
      return null;
    }
    if (f.type === "checkbox") {
      if (vals[0] === "true") await loc(f.key).check({ force: true });
      return null;
    }
    if (f.combobox) {
      await loc(f.key).click();
      await page.keyboard.type(vals[0]!, { delay: 20 });
      await page.locator('[role="option"]', { hasText: vals[0]! }).first().click({ timeout: 3000 });
      return null;
    }
    if (f.type === "select" || f.type === "multiselect") {
      await loc(f.key).selectOption(vals.map((label) => ({ label })));
      return null;
    }
    await loc(f.key).fill(vals.join(", "));
    return null;
  } catch (e) {
    return (e as Error).message.split("\n")[0]!.slice(0, 160);
  }
}
