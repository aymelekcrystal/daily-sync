/**
 * Her questionnaire answers (the private fact-sheet page, saved as JSON) -> answers.yaml "facts".
 * Usage: npx tsx scripts/import-facts.ts <answers.json> [--dry-run]
 * Choices she left empty stay out (the question keeps going to her); "Sor" (ask me) never becomes a fact.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import type { Facts, YesNoAsk } from "../engine/forms/facts.js";

type Raw = Record<string, string | string[] | undefined>;

export function toFacts(r: Raw): Facts {
  const s = (k: string) => (typeof r[k] === "string" ? (r[k] as string).trim() : "");
  const arr = (k: string) => (Array.isArray(r[k]) ? (r[k] as string[]) : []);
  const yes = (k: string) => (s(k) === "Evet" ? true : s(k) === "Hayır" ? false : undefined);
  const num = (k: string) => { const v = s(k).replace(",", ".").match(/\d+(\.\d+)?/); return v ? Number(v[0]) : undefined; };
  const tri = (k: string, y: RegExp, no: RegExp): YesNoAsk | undefined => (y.test(s(k)) ? "yes" : no.test(s(k)) ? "no" : /^Sor|şirket bazında/i.test(s(k)) ? "ask" : undefined);
  const f: Facts = {};
  const higher = s("edu_higher");
  f.degree = {
    level: /Doktora/.test(higher) ? "Doctorate" : /Yüksek lisans/.test(higher) ? "Master's" : "Bachelor's",
    school: "Hacettepe University",
    ...(s("edu_field") ? { field: s("edu_field") } : {}),
    ...(s("edu_year") ? { year: s("edu_year") } : {}),
    ...(s("edu_city") === "Ankara, Türkiye" ? { city: "Ankara, Turkey" } : {}),
    ...(/^Evet/.test(s("edu_equiv")) ? { usEquivalent: true } : {}),
  };
  f.clearanceEligible = /^Evet/.test(s("clearance_elig")) ? "yes" : s("clearance_elig") === "Hayır" ? "no" : s("clearance_elig") ? "ask" : undefined;
  f.backgroundCheck = yes("bg_check");
  f.drugTest = yes("drug");
  if (/^Evet/.test(s("legal"))) f.legalAllNo = true;
  f.nonCompete = s("noncompete") === "Yok" ? false : s("noncompete") === "Var" ? true : undefined;
  f.resumeEmployers = ["Teladoc", "Allstate", "Pendo", "Affirm"];
  if (/^Hayır/.test(s("former"))) f.otherEmployers = [];
  else if (/^Evet/.test(s("former"))) f.otherEmployers = s("former_other").split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  f.relativesAtCompanies = /^Hayır/.test(s("relatives")) ? "no" : s("relatives") ? "ask" : undefined;
  f.referred = /^Hayır/.test(s("referred")) ? "no" : s("referred") ? "ask" : undefined;
  f.militaryOrGov5y = yes("military");
  if (/^Evet/.test(s("attest"))) f.attest = true;
  f.hybridElsewhere = tri("hybrid_other", /^Evet/, /^Hayır/);
  f.onsiteElsewhere = tri("onsite5", /^Evet/, /^Hayır/);
  f.relocationAssistance = /^Hayır/.test(s("reloc_help")) ? "no" : /^Evet/.test(s("reloc_help")) ? "yes" : s("reloc_help") ? "ask" : undefined;
  f.travelPercent = s("travel") ? (s("travel") === "Hayır" ? 0 : num("travel")) : undefined;
  const emp = arr("w2").map((x) => (/^Tam/.test(x) ? "fulltime" : /^Sözleşmeli/.test(x) ? "contract-w2" : /1099/.test(x) ? "1099" : /C2C/.test(x) ? "c2c" : "")).filter(Boolean) as Facts["employment"];
  if (emp?.length) f.employment = emp;
  f.hourlyRate = num("rate");
  if (/^Beklenen/.test(s("cur_salary"))) f.currentSalary = "105000";
  else if (/^Gerçek/.test(s("cur_salary")) && num("cur_salary_val")) f.currentSalary = String(num("cur_salary_val"));
  if (s("county") === "Wake County") f.county = "Wake County";
  f.sms = yes("sms");
  f.heardFrom = s("hear") === "LinkedIn" ? "LinkedIn" : /kariyer/.test(s("hear")) ? "Company website" : /İş sitesi/.test(s("hear")) ? "Job board" : undefined;
  f.interviewRecording = yes("record");
  if (s("pronouns") === "She/Her") f.pronouns = "She/Her";
  if (s("orient") === "Heterosexual") f.orientation = "Heterosexual";
  if (s("english")) f.english = s("english");
  if (arr("langs").length) f.languages = ["English", ...(arr("langs").some((x) => /Türkçe/.test(x)) ? ["Turkish"] : [])];
  if (s("ai_tools")) f.aiTools = s("ai_tools");
  const ind = arr("industry").map((x) => (/Fintech/.test(x) ? "fintech" : /Sigorta/.test(x) ? "insurance" : /Sağlık/.test(x) ? "healthcare" : /SaaS/.test(x) ? "saas" : /Startup/.test(x) ? "startup" : /SaMD/.test(x) ? "samd" : "")).filter(Boolean);
  if (r.industry !== undefined) f.industries = ind;
  f.ledTeams = /^Evet/.test(s("lead")) ? "lead" : /^Mentor/.test(s("lead")) ? "mentor" : s("lead") === "Hayır" ? "no" : undefined;
  f.accessibility = yes("wcag");
  f.mobile = /İkisi/.test(s("mobile")) ? "both" : /iOS/.test(s("mobile")) ? "ios" : /Android/.test(s("mobile")) ? "android" : s("mobile") === "Hayır" ? "none" : undefined;
  const years: Record<string, number> = {};
  for (const k of Object.keys(r).filter((k) => k.startsWith("y_"))) { const v = num(k); if (v !== undefined) years[k === "y_auto" ? "automation" : k.slice(2)] = v; }
  if (Object.keys(years).length) f.years = years;
  return JSON.parse(JSON.stringify(f)) as Facts; // drops undefined
}

if (process.argv[1]?.endsWith("import-facts.ts")) {
  const src = process.argv[2];
  if (!src) throw new Error("usage: tsx scripts/import-facts.ts <answers.json> [--dry-run]");
  const facts = toFacts(JSON.parse(readFileSync(src, "utf8")) as Raw);
  if (process.argv.includes("--dry-run")) console.log(JSON.stringify(facts, null, 1));
  else {
    const p = join(import.meta.dirname, "..", "profile", "answers.yaml");
    const doc = parseDocument(readFileSync(p, "utf8"));
    doc.set("facts", doc.createNode(facts));
    writeFileSync(p, doc.toString());
    console.log("facts written to", p);
  }
}
