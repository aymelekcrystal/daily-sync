/**
 * Her questionnaire answers (the private fact-sheet page, saved as JSON) -> answers.yaml "facts".
 * Usage: npx tsx scripts/import-facts.ts <answers.json> [--dry-run]
 * Choices she left empty stay out (the question keeps going to her); "Sor" (ask me) never becomes a fact.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import { questionKey } from "../engine/forms/answers.js";
import type { Facts, YesNoAsk } from "../engine/forms/facts.js";

type Raw = Record<string, string | string[] | undefined>;

/** The ticks of the "Yaptıkların" list on the questionnaire, in the order of DID_KEYS. */
const DID_LABELS = ["Test otomasyon framework'ü tasarladım / kurdum", "Test stratejisi hazırladım", "API ve UI otomasyonu", "Testleri CI/CD hattına bağladım", "Performans / yük testi", "Kalite metrikleri ve hata verisiyle iyileştirmeleri önceliklendirdim", "Ekipler arası kalite çalışmalarını yönettim, riskleri yöneticilere raporladım", "Kurumsal (enterprise) uygulamalarda QA", "Bulut platformu (AWS, Azure, GCP)", "Yapay zekâyı test sürecinin tamamında kullandım (test yazma, otomasyon, hata ayıklama)", "Eski (legacy) koda test yazdım", "Go veya Rust", "HL7 / FHIR", "Kripto cüzdanı / borsa kullandım", "Çocuk veya eğitim ürünlerinde QA"];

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
  if (/^Tercih/.test(s("reloc_help"))) f.prefersRelocationHelp = true;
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
  // second part (2026-12-24 evening)
  if (s("p2_address")) f.address = s("p2_address");
  if (s("p2_tools")) f.tools = s("p2_tools");
  if (s("p2_testlangs")) f.testLanguages = s("p2_testlangs");
  if (s("p2_mainlang")) f.mainLanguage = s("p2_mainlang").replace(" / ", " or ");
  if (s("p2_skills")) f.topSkills = s("p2_skills");
  if (s("p2_reason")) f.reasonLeaving = s("p2_reason");
  if (s("p2_degree_rel") === "Evet" && f.degree) f.degree.relevant = true;
  f.basicQuals = /^Evet/.test(s("p2_basicq")) ? "yes" : /Emin/.test(s("p2_basicq")) ? "unsure" : s("p2_basicq") ? "ask" : undefined;
  if (s("p2_interviewed") === "Yok") f.interviewedCompanies = [];
  else if (s("p2_interviewed") === "Var") f.interviewedCompanies = s("p2_interviewed_list").split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  if (s("p2_from")) f.countryFrom = s("p2_from") === "Türkiye" ? "Turkey" : "USA";
  const DID_KEYS = ["frameworks", "strategy", "apiUi", "cicd", "performance", "metrics", "leadQuality", "enterprise", "cloud", "aiLifecycle", "legacy", "goRust", "fhir", "crypto", "eduProducts"];
  if (Array.isArray(r.p2_did)) f.did = DID_KEYS.filter((_, i) => (r.p2_did as string[]).some((x) => x === DID_LABELS[i]));
  const by: Record<string, string> = {};
  const yn = (k: string) => (s(k) === "Evet" ? "Yes" : s(k) === "Hayır" ? "No" : "");
  const put = (label: string, v: string) => { if (v) by[questionKey(label)] = v; };
  put("Have you used Khan Academy before?", yn("p2_khan"));
  put("Are you a collector?", yn("p2_fanatics"));
  put("Testing our product means regular hands-on time with physical units in our lab, especially during onboarding and firmware releases. This means on average, you will work from the warehouse 3 days a week. Are you comfortable with that?", yn("p2_throne"));
  put("Are you comfortable providing client/user end reference contact information for each applicable project meeting the requirements upon request in the qualification form? In addition, you must be able to submit completed reference forms when requested. Each reference form must be signed by the referenced individual. The reference contact must be a representative of the company for which the project was developed and must have served in a management or supervisory role.", yn("p2_capio"));
  put("Birthdate [MM/DD]", s("p2_lucid_bday"));
  put("Interview Availability", s("p2_lucid_avail"));
  put("Current Job/Project End Date: [MM/DD/YYYY]", s("p2_lucid_end"));
  put("Interviews in the Pipeline: [Yes/No]", yn("p2_lucid_pipe"));
  put("Expected Time Off in the Next 3 Months: [Yes/No, specify dates if any]", s("p2_lucid_off"));
  if (s("p2_lucid_msft") === "Hayır") {
    put("MSFT Experience (FTE/Contractor)", "None");
    put("Previous MSFT Alias", "N/A");
    put("Have you previously worked at Microsoft Corporation as a full-time employee (FTE) or contractor? Please specify your role, employment type (FTE/Contractor), and the duration of your tenure.", "No");
  }
  // a "worked for us before?" asked with the company's short name (LVT = LiveView Technologies): her four employers only
  if (f.otherEmployers?.length === 0) put("Are you a previous LVT employee?", "No");
  if (Object.keys(by).length) f.byQuestion = by;
  return JSON.parse(JSON.stringify(f)) as Facts; // drops undefined
}

if (process.argv[1]?.endsWith("import-facts.ts")) {
  const src = process.argv[2];
  if (!src) throw new Error("usage: tsx scripts/import-facts.ts <answers.json> [--dry-run]");
  const facts = toFacts(JSON.parse(readFileSync(src, "utf8")) as Raw);
  if (process.argv.includes("--dry-run")) console.log(JSON.stringify(facts, null, 1));
  else {
    // her private answers stay out of the repository: the default target is the git-ignored file her extension reads.
    // Into profile/answers.yaml (and with it into every state push and queue.json) only when asked for by name.
    if (process.argv.includes("--into-profile")) {
      const p = join(import.meta.dirname, "..", "profile", "answers.yaml");
      const doc = parseDocument(readFileSync(p, "utf8"));
      doc.set("facts", doc.createNode(facts));
      writeFileSync(p, doc.toString());
      console.log("facts written to", p);
    } else {
      const p = join(import.meta.dirname, "..", "extension", "facts.json");
      writeFileSync(p, JSON.stringify(facts, null, 1) + "\n");
      console.log("facts written to", p);
    }
  }
}
