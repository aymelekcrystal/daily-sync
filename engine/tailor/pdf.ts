/**
 * One page resume PDF, ported from the Resume tailor page (buildPdf / buildFittedPdf, section 3 and 4).
 * Bold and normal runs are placed with the standard Helvetica widths so ATS parsers read whole words.
 */
import { jsPDF } from "jspdf";
import type { FinalResume } from "./session.js";

export interface Header {
  name: string;
  title: string;
  location: string; // "Raleigh, NC. US Citizen"
  phone: string;
  email: string;
}

const NAVY: [number, number, number] = [31, 58, 107];
// Standard Helvetica widths (per 1000 units, ASCII 32..126).
const AFM = {
  n: [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584],
  b: [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584],
};

export function tw(str: string, isBold: boolean, size: number): number {
  const t = AFM[isBold ? "b" : "n"];
  let w = 0;
  for (const ch of String(str)) {
    const c = ch.charCodeAt(0);
    w += c >= 32 && c <= 126 ? t[c - 32]! : 556;
  }
  return (w * size) / 1000;
}

function boldTerms(R: FinalResume): string[] {
  const set = new Set<string>();
  [...R.skills.join(",").split(","), ...R.bold].forEach((t0) => {
    const t = String(t0).trim();
    if (t.length > 1 && t.split(" ").length <= 4) set.add(t);
  });
  return [...set].sort((a, b) => b.length - a.length);
}

interface Word {
  t: string;
  b: boolean;
  glue?: boolean;
}

export function richWords(text: string, terms: string[]): Word[] {
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const marks = new Array<boolean>(text.length).fill(false);
  terms.forEach((t) => {
    const re = new RegExp("(^|[^A-Za-z0-9])(" + esc(t) + ")(?=$|[^A-Za-z0-9])", "gi");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const st = m.index + m[1]!.length;
      for (let i = st; i < st + m[2]!.length; i++) marks[i] = true;
      re.lastIndex = st + m[2]!.length;
    }
  });
  const words: Word[] = [];
  let cur = "",
    curB: boolean | null = null;
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i];
    if (i === text.length || ch === " ") {
      if (cur) words.push({ t: cur, b: !!curB });
      cur = "";
      curB = null;
      continue;
    }
    if (cur && curB !== marks[i]) {
      words.push({ t: cur, b: !!curB, glue: true });
      cur = "";
    }
    cur += ch;
    curB = marks[i]!;
  }
  return words;
}

export function buildPdf(R: FinalResume, H: Header, k = 1): jsPDF {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const W = doc.internal.pageSize.getWidth(),
    PH = doc.internal.pageSize.getHeight();
  const M = k < 1 ? 36 : 42,
    CW = W - 2 * M,
    fs = 9.8 * k,
    lh = 1.22;
  const terms = boldTerms(R);
  let y = M;
  const need = (h: number) => {
    if (y + h > PH - M) {
      doc.addPage();
      y = M;
    }
  };
  const ink = () => doc.setTextColor(0, 0, 0),
    navy = () => doc.setTextColor(...NAVY);
  const rich = (text: string, x0: number, width: number, size: number) => {
    const words = richWords(text, terms);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(size);
    const sp = tw(" ", false, size);
    const w = (wd: Word) => tw(wd.t, wd.b, size);
    const lines: Word[][] = [[]];
    let lw = 0;
    words.forEach((wd, idx) => {
      const prevGlue = idx > 0 && words[idx - 1]!.glue;
      const last = lines[lines.length - 1]!;
      const add = w(wd) + (last.length && !prevGlue ? sp : 0);
      if (lw + add > width && last.length && !prevGlue) {
        lines.push([]);
        lw = 0;
      }
      const cur = lines[lines.length - 1]!;
      cur.push(wd);
      lw += cur.length === 1 ? w(wd) : add;
    });
    lines.forEach((line) => {
      need(size * lh);
      let x = x0;
      const runs: { t: string; b: boolean }[] = [];
      line.forEach((wd, idx) => {
        const sep = idx && !line[idx - 1]!.glue ? " " : "";
        const last = runs[runs.length - 1];
        if (last && last.b === wd.b) last.t += sep + wd.t;
        else {
          if (last) last.t += sep;
          runs.push({ t: (last ? "" : sep) + wd.t, b: wd.b });
        }
      });
      runs.forEach((r) => {
        doc.setFont("helvetica", r.b ? "bold" : "normal");
        doc.text(r.t, x, y + size);
        const trail = r.t.length - r.t.replace(/ +$/, "").length;
        x += tw(r.t.replace(/ +$/, ""), r.b, size) + trail * sp;
      });
      y += size * lh;
    });
  };
  const para = (txt: string, size: number) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(size);
    ink();
    for (const l of doc.splitTextToSize(txt, CW) as string[]) {
      need(size * lh);
      doc.text(l, M, y + size);
      y += size * lh;
    }
  };
  const heading = (t: string) => {
    need(30 * k);
    y += 7 * k;
    navy();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11.5 * k);
    doc.text(t, W / 2, y + 11.5 * k, { align: "center" });
    y += 14.5 * k;
    doc.setDrawColor(...NAVY);
    doc.setLineWidth(0.8);
    doc.line(M, y, W - M, y);
    y += 4 * k;
    ink();
  };
  navy();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(21 * k);
  doc.text(H.name, W / 2, y + 21 * k, { align: "center" });
  y += 27 * k;
  ink();
  if (H.title) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11 * k);
    doc.text(H.title, W / 2, y + 11 * k, { align: "center" });
    y += 15 * k;
  }
  const locParts = String(H.location || "").split(/\s*[.|]\s+|\s*\|\s*/).map((x) => x.trim()).filter(Boolean);
  const cit = locParts.filter((x) => /citizen/i.test(x)),
    loc = locParts.filter((x) => !/citizen/i.test(x)).join(", ").replace(/,\s*,/g, ",");
  const contact = [loc, H.phone, H.email, ...cit].filter(Boolean).join(" | "); // 3.3 no LinkedIn
  if (contact) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5 * k);
    doc.text(contact, W / 2, y + 9.5 * k, { align: "center" });
    y += 13 * k;
  }
  if (R.summary) {
    heading("SUMMARY");
    para(R.summary, fs);
  }
  if (R.skills.length) {
    heading("TECHNICAL SKILLS");
    R.skills.forEach((s) => para(s, fs));
  }
  if (R.jobs.length) {
    heading("PROFESSIONAL EXPERIENCE");
    R.jobs.forEach((j, i) => {
      need(30 * k);
      if (i) y += 3 * k;
      const hs = 10.8 * k;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(hs);
      ink();
      doc.text(j.company, M, y + hs);
      const cw = tw(j.company, true, hs);
      doc.setFont("helvetica", "normal");
      doc.text(" | " + j.title, M + cw, y + hs);
      navy();
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10 * k);
      doc.text(String(j.dates).replace(/\s+to\s+/i, " - "), W - M, y + hs, { align: "right" });
      ink();
      y += hs * 1.3;
      j.bullets.forEach((b) => {
        need(fs * lh);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(fs);
        doc.text("•", M + 3, y + fs);
        rich(b, M + 13, CW - 13, fs);
        y += 0.6 * k;
      });
    });
  }
  // 3.10 Education is never printed.
  return doc;
}

export interface Fitted {
  doc: jsPDF;
  pages: number;
  dropped: number;
  resume: FinalResume;
}

/** Section 4: shrink to fit; then drop the least relevant bullets of older jobs (never Teladoc, never a must have, 2 per job minimum). */
export function buildFittedPdf(R: FinalResume, H: Header): Fitted {
  const SCALES = [1, 0.96, 0.92, 0.88, 0.85, 0.82, 0.8, 0.78];
  const tryFit = (RR: FinalResume) => {
    let d = buildPdf(RR, H, 1);
    for (const k of SCALES) {
      d = buildPdf(RR, H, k);
      if (d.getNumberOfPages() === 1) return d;
    }
    return d;
  };
  let doc = tryFit(R);
  if (doc.getNumberOfPages() === 1) return { doc, pages: 1, dropped: 0, resume: R };
  const nrm = (s: string) => " " + String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " ";
  const must = R.must.map(nrm);
  const hasMust = (b: string) => must.some((m) => nrm(b).includes(m));
  const RR: FinalResume = { ...R, jobs: R.jobs.map((j) => ({ ...j, bullets: j.bullets.slice() })) };
  let dropped = 0;
  for (let guard = 0; guard < 40 && doc.getNumberOfPages() > 1; guard++) {
    let done = false;
    for (let ji = RR.jobs.length - 1; ji >= 1 && !done; ji--) {
      const bl = RR.jobs[ji]!.bullets;
      if (bl.length <= 2) continue;
      for (let i = bl.length - 1; i >= 0; i--) {
        if (!hasMust(bl[i]!)) {
          bl.splice(i, 1);
          done = true;
          break;
        }
      }
    }
    if (!done) break;
    dropped++;
    doc = tryFit(RR);
  }
  return { doc, pages: doc.getNumberOfPages(), dropped, resume: RR };
}

export function pdfBytes(doc: jsPDF, meta: { title: string; subject: string; author: string }): Uint8Array {
  doc.setProperties(meta);
  return new Uint8Array(doc.output("arraybuffer"));
}

/** Section 10 cover letter PDF. */
export function coverPdf(paragraphs: string[], H: Header, company: string, role: string, date: Date): jsPDF {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const W = doc.internal.pageSize.getWidth(),
    M = 60,
    CW = W - 2 * M;
  let y = M;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text(H.name, W / 2, y + 17, { align: "center" });
  y += 23;
  const lp = String(H.location || "").split(/\s*[.|]\s+|\s*\|\s*/).map((x) => x.trim()).filter(Boolean);
  const contact = [...lp.filter((x) => !/citizen/i.test(x)), H.phone, H.email, ...lp.filter((x) => /citizen/i.test(x))].filter(Boolean).join(" | ");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  if (contact) {
    doc.text(contact, W / 2, y + 9.5, { align: "center" });
    y += 14;
  }
  doc.setLineWidth(0.6);
  doc.line(M, y, W - M, y);
  y += 26;
  const line = (t: string, style = "normal") => {
    doc.setFont("helvetica", style);
    doc.setFontSize(10.5);
    for (const l of doc.splitTextToSize(t, CW) as string[]) {
      doc.text(l, M, y + 10.5);
      y += 15;
    }
  };
  line(date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "America/New_York" }));
  y += 10;
  if (company) line(`Hiring Team, ${company}`);
  if (role) line(`Re: ${role}`, "bold");
  y += 10;
  line("Dear Hiring Manager,");
  y += 8;
  paragraphs.forEach((p) => {
    line(p);
    y += 9;
  });
  y += 4;
  line("Sincerely,");
  line(H.name);
  return doc;
}
