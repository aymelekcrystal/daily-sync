import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanCover, coverPdf, rulesSection10 } from "../engine/tailor/cover.js";
import { extractText } from "../engine/tailor/pdfcheck.js";

const para = (w: number) => Array.from({ length: w }, (_, i) => `word${String.fromCharCode(97 + (i % 26))}`).join(" ");

describe("cover letter", () => {
  it("takes section 10 of her rules", () => {
    const r = rulesSection10(readFileSync("profile/rules.md", "utf8"));
    expect(r).toMatch(/^## 10\. Cover letter/);
    expect(r).toContain("200-260");
    expect(r).not.toMatch(/## 11\./);
  });
  it("cleans to ASCII, strips greeting and sign-off, checks shape", () => {
    const raw = `Dear Hiring Manager,\n\n${para(70)} — café “quality”\n\n${para(70)}\n\n${para(70)}\n\nSincerely,\nCrystal`;
    const c = cleanCover(raw)!;
    expect(c.split("\n\n")).toHaveLength(3);
    expect(c).not.toMatch(/Dear|Sincerely|[^\x20-\x7E\n]/);
    expect(cleanCover(`${para(20)}\n\n${para(20)}`)).toBeNull();
  });
  it("makes a one-page PDF with greeting, body and sign-off", async () => {
    const body = [para(70), para(70), para(70)].join("\n\n");
    const doc = coverPdf(body, { name: "Crystal Aymelek", location: "Raleigh, NC", phone: "(919) 635-5077", email: "a@b.c" }, new Date("2026-12-09T12:00:00Z"));
    const t = await extractText(new Uint8Array(doc.output("arraybuffer")));
    expect(t.pages).toBe(1);
    expect(t.text).toContain("Dear Hiring Team,");
    expect(t.text).toContain("Raleigh, NC | (919) 635-5077 | a@b.c | US Citizen");
    expect(t.text).toContain("Sincerely,");
  });
});
