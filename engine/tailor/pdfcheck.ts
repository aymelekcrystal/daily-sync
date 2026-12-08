/**
 * Final gate on the PDF (rules 1.5, 3.7): read the file back with a real PDF parser, require exactly one page and
 * every summary, skill and bullet word sequence present as written (no merged or split words).
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const FONTS = join(dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")), "standard_fonts") + "/";
import type { FinalResume } from "./session.js";

export interface PdfCheck {
  pages: number;
  missing: string[];
  ok: boolean;
}

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#]+/g, " ").trim();

export async function extractText(bytes: Uint8Array): Promise<{ pages: number; text: string }> {
  const pdf = await getDocument({ data: bytes.slice(), useSystemFonts: false, isEvalSupported: false, disableFontFace: true, standardFontDataUrl: FONTS }).promise;
  const parts: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    let lastY: number | null = null;
    for (const it of tc.items as { str: string; transform: number[]; hasEOL?: boolean }[]) {
      const y = it.transform[5]!;
      if (lastY !== null && Math.abs(y - lastY) > 2) parts.push("\n");
      parts.push(it.str);
      lastY = y;
    }
    parts.push("\n");
  }
  return { pages: pdf.numPages, text: parts.join("") };
}

export async function checkPdf(bytes: Uint8Array, R: FinalResume): Promise<PdfCheck> {
  const { pages, text } = await extractText(bytes);
  // lines wrap: compare on one long word stream
  const hay = " " + words(text.replace(/\n/g, " ")) + " ";
  const expect = [R.summary, ...R.skills, ...R.jobs.flatMap((j) => j.bullets)];
  const missing = expect.filter((t) => !hay.includes(" " + words(t) + " "));
  return { pages, missing, ok: pages === 1 && missing.length === 0 };
}
