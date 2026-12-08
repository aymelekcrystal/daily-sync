/** Her base resume as plain text (profile/base_resume.txt) -> structure. Ported from parseResume. */

export interface Job {
  company: string;
  title: string;
  dates: string;
  bullets: string[];
}
export interface Resume {
  summary: string;
  skills: string[];
  jobs: Job[];
  education: string[];
}

export function parseResume(text: string): Resume {
  const r: Resume = { summary: "", skills: [], jobs: [], education: [] };
  let sec: "summary" | "skills" | "education" | "exp" | null = null;
  let job: Job | null = null;
  const jobRe = /^(.+?),\s*(.+?),\s*([A-Z][a-z]{2,8}\.? \d{4}\s+to\s+(?:Present|[A-Z][a-z]{2,8}\.? \d{4}))\s*$/;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[•\-*]\s*/, "");
    if (!line) continue;
    if (line.toUpperCase() === line && /^(SUMMARY|PROFESSIONAL SUMMARY|TECHNICAL SKILLS|SKILLS|EXPERIENCE|PROFESSIONAL EXPERIENCE|EDUCATION)$/.test(line)) {
      sec = /SUMMARY/.test(line) ? "summary" : /SKILLS/.test(line) ? "skills" : /EDUCATION/.test(line) ? "education" : "exp";
      job = null;
      continue;
    }
    const m = line.match(jobRe);
    if (m && sec !== "education") {
      job = { company: m[1]!.trim(), title: m[2]!.trim(), dates: m[3]!.trim(), bullets: [] };
      r.jobs.push(job);
      sec = "exp";
      continue;
    }
    if (sec === "summary") r.summary += (r.summary ? " " : "") + line;
    else if (sec === "skills") r.skills.push(line);
    else if (sec === "education") r.education.push(line);
    else if (job) job.bullets.push(line);
  }
  return r;
}

export interface BankBullet {
  company: string;
  edited: boolean;
  savedAt: string;
  text: string;
}

/** profile/bullet_bank.tsv: company, edited (yes/no), saved date, text. All 896 rows are used (design 5). */
export function parseBank(tsv: string): BankBullet[] {
  return tsv
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.split("\t"))
    .filter((c) => c.length >= 4 && c[3]!.trim())
    .map(([company, edited, savedAt, ...text]) => ({ company: company!.trim(), edited: edited!.trim() === "yes", savedAt: savedAt!.trim(), text: text.join("\t").trim() }));
}
