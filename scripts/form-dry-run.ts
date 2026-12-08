/**
 * Build step 4: dry run on real postings. Opens each form, reads every field, answers in code, fills it and takes
 * a screenshot. NEVER clicks submit. Report: per-ATS success rate and every question we would have to ask her.
 * Usage (GitHub Actions): tsx scripts/form-dry-run.ts [perAts=3]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { loadConfig } from "../engine/core/config.js";
import { loadFeed } from "../engine/pick/feed.js";
import { ADAPTERS, formTarget, openForm } from "../engine/forms/adapters.js";
import { answerFor } from "../engine/forms/answers.js";
import { fillField, readFields } from "../engine/forms/dom.js";
import { buildPdf } from "../engine/tailor/pdf.js";
import { parseResume } from "../engine/tailor/resume.js";
import { readFileSync } from "node:fs";

const perAts = Number(process.argv[2] ?? 3);
const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";

async function main(): Promise<void> {
  const cfg = loadConfig();
  const p = cfg.profile;
  const out = join(cfg.root, "form-dry-run");
  mkdirSync(out, { recursive: true });
  // a real-looking resume file for the upload field (her base resume, untailored)
  const base = parseResume(readFileSync(join(cfg.profileDir, "base_resume.txt"), "utf8"));
  const resumePath = join(out, `${p.pdf.fileStem}_Resume.pdf`);
  const doc = buildPdf({ summary: base.summary, skills: base.skills, jobs: base.jobs, bold: [], must: [] }, { name: `${p.person.firstName} ${p.person.lastName}`, title: "QA Automation Engineer", location: p.pdf.locationLine, phone: p.pdf.phone, email: p.person.email });
  writeFileSync(resumePath, Buffer.from(doc.output("arraybuffer")));

  const feed = await loadFeed(p.feed.jobsUrl, p.feed.descUrl);
  const byAts = new Map<string, { ats: string; url: string; id: string; job: (typeof feed.jobs)[number] }[]>();
  for (const j of feed.jobs.filter((x) => p.feed.kinds.includes(x.kind))) {
    const t = formTarget(j);
    if (!t || !ADAPTERS[t.ats]) continue;
    const list = byAts.get(t.ats) ?? [];
    if (list.length < perAts) list.push({ ...t, id: j.id, job: j });
    byAts.set(t.ats, list);
  }

  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
  const rows: string[] = ["| ATS | tried | form reached | fully answered | fill errors | captcha | account needed |", "|---|---|---|---|---|---|---|"];
  const detail: string[] = [];
  const asks = new Map<string, number>();
  for (const [ats, list] of byAts) {
    const a = ADAPTERS[ats]!;
    const s = { tried: 0, reached: 0, full: 0, errs: 0, captcha: 0, account: 0 };
    for (const [i, t] of list.entries()) {
      s.tried++;
      if (a.needsAccount) {
        s.account++;
        detail.push(`- ${ats} ${t.job.company}: account needed (account flow, later)`);
        continue;
      }
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 1800 } });
      const page = await ctx.newPage();
      try {
        const o = await openForm(page, a.applyUrl(t.url));
        if (o.captcha) s.captcha++;
        if (!o.reached) {
          const why = await page.evaluate(`(() => ({ title: document.title, url: location.href, inputs: document.querySelectorAll("input,textarea,select").length, files: document.querySelectorAll("input[type=file]").length, iframes: Array.from(document.querySelectorAll("iframe")).map((f) => f.src.slice(0, 60)).slice(0, 3), buttons: Array.from(document.querySelectorAll("button,a,[role=button]")).map((b) => (b.textContent || "").trim().replace(/\\s+/g, " ")).filter((t) => /apply|interest|submit|continue/i.test(t)).slice(0, 6) }))()`);
          detail.push(`- ${ats} ${t.job.company}: form not reached ${t.url} ${JSON.stringify(why)}`);
          await page.screenshot({ path: join(out, `${ats}-${i + 1}-noform.png`), fullPage: true });
          continue;
        }
        s.reached++;
        const fields = await readFields(page);
        let open = 0,
          errs = 0;
        const lines: string[] = [];
        for (const f of fields) {
          const ans = answerFor(f, { profile: p, answers: cfg.answers, job: t.job, now: new Date() });
          let err: string | null = null;
          if (ans.kind === "value") err = await fillField(page, { field: f, value: ans.value });
          else if (ans.kind === "file") err = ans.file === "resume" ? await fillField(page, { field: f, file: resumePath }) : null;
          if (ans.kind === "ask" || ans.kind === "manual" || (ans.kind === "file" && ans.file === "cover")) {
            open++;
            asks.set(f.label, (asks.get(f.label) ?? 0) + 1);
          }
          if (err) errs++;
          lines.push(`  - ${f.required ? "*" : " "} [${f.type}] ${f.label.slice(0, 90)} -> ${ans.kind === "value" ? JSON.stringify(ans.value).slice(0, 60) : ans.kind}${err ? ` ERROR ${err}` : ""}`);
        }
        if (!open && !errs) s.full++;
        s.errs += errs;
        detail.push(`- ${ats} ${t.job.company} (${fields.length} fields, ${open} to ask, ${errs} errors${o.captcha ? ", captcha" : ""}) ${t.url}`, ...lines);
        await page.screenshot({ path: join(out, `${ats}-${i + 1}.png`), fullPage: true });
      } catch (e) {
        detail.push(`- ${ats} ${t.job.company}: crashed ${(e as Error).message.split("\n")[0]!.slice(0, 120)}`);
      } finally {
        await ctx.close();
      }
    }
    rows.push(`| ${ats} | ${s.tried} | ${s.reached} | ${s.full} | ${s.errs} | ${s.captcha} | ${s.account} |`);
  }
  await browser.close();
  const top = [...asks].sort((x, y) => y[1] - x[1]).map(([l, c]) => `- (${c}) ${l}`);
  writeFileSync(join(out, "report.md"), ["# Form dry run (nothing submitted)", "", ...rows, "", "## Questions to ask her (most common first)", ...top, "", "## Detail", ...detail].join("\n"));
  console.log(readFileSync(join(out, "report.md"), "utf8"));
}

main().catch((e: unknown) => {
  console.error((e as Error).message.split("\n")[0]);
  process.exit(1);
});
