import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { JobStore } from "../engine/core/store.js";
import { AUTO_NOTE, autoOk, chromeOk, writeQueue } from "../engine/steps/queue.js";
import { loadConfig } from "../engine/core/config.js";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { root } from "./helpers.js";
import { POOL_RULES } from "../engine/tailor/pool.js";

const job = { id: "greenhouse:acme:1", ats: "greenhouse", board: "acme", title: "QA Engineer", company: "Acme", location: "Remote", url: "https://boards.greenhouse.io/acme/jobs/1", posted: "2026-12-08T00:00:00Z", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false };
const item = (o: object) => ({ n: 1, type: "text", label: "First Name", required: true, answer: "Crystal", ...o });

function rec(problems: string[], items: object[], extra: object = {}) {
  const store = new JobStore(join(mkdtempSync(join(tmpdir(), "aa-")), "state"));
  const r = store.create(job, "jd");
  r.state = "posted";
  r.tailor = { pdfPath: "x.pdf", fastPath: false, checksPassed: !problems.length, problems, mode: "pool", rules: POOL_RULES };
  r.form = { ats: "greenhouse", url: job.url, fieldsHash: "", questions: [], items: items as never, ...extra };
  r.fit = { ok: true, why: "software QA", at: "2026-12-14T00:00:00Z" };
  return r;
}

describe("automatic sending: which applications qualify", () => {
  it("Workable refuses automatic presses: never by itself there", () => {
    const r = rec([], [item({})]);
    r.job = { ...r.job, ats: "workable" };
    expect(autoOk(r, 0)).toBe(false);
  });

  it("a complete form with a checked resume qualifies", () => {
    expect(autoOk(rec([], [item({})]), 0)).toBe(true);
  });
  it("open resume notes, a required blank, drafted text or a manual form do not", () => {
    expect(autoOk(rec(["Pendo: repeats the phrase"], [item({})]), 0)).toBe(false);
    expect(autoOk(rec(["Pendo: repeats the phrase"], [item({})]), 1)).toBe(true);
    expect(autoOk(rec([], [item({ answer: undefined })]), 0)).toBe(false);
    expect(autoOk(rec([], [item({ drafted: true })]), 0)).toBe(false);
    expect(autoOk(rec([], [item({})], { manual: "this site needs an account first" }), 0)).toBe(false);
  });
  it("a sign-up page or a form without her name does not (2026-12-13)", () => {
    const contact = [item({ label: "Email", answer: "a@b.c" }), item({ n: 2, label: "Phone", answer: "1" })];
    expect(autoOk(rec([], contact), 0)).toBe(false);
    expect(autoOk(rec([], [item({})], { url: "https://www.ayahealthcare.com/register/" }), 0)).toBe(false);
    expect(autoOk(rec([], [item({})], { url: "https://join.com/companies/x/1/apply/authentication" }), 0)).toBe(false);
    expect(autoOk(rec([], [item({ label: "Full Name" })]), 0)).toBe(true);
  });
  it("never sends by itself without a fit verdict, or when the posting does not fit her background", () => {
    const none = rec([], [item({})]);
    delete none.fit;
    expect(autoOk(none, 0)).toBe(false);
    const no = rec([], [item({})]);
    no.fit = { ok: false, why: "self-driving vehicle testing, 5+ years required", at: "" };
    const thin = rec([], [item({ label: "Full Name" })]);
    thin.fit = { ok: true, why: "posting text too short to judge", at: "", thin: true };
    expect(autoOk(thin, 0)).toBe(false);
    const unsure = rec([], [item({ label: "Full Name" })]);
    unsure.fit = { ok: true, why: "borderline: needs Web3", at: "", unsure: true };
    expect(autoOk(unsure, 0)).toBe(false);
    expect(autoOk(no, 0)).toBe(false);
  });
});

describe("her Chrome may send what only the cloud could not open (2026-12-24)", () => {
  it("account sites, forms that did not open and bot checks seen by the cloud: yes; picture codes and the rest: no", () => {
    expect(chromeOk(rec([], [], { manual: "this site needs an account first" }), 0)).toBe(true);
    expect(chromeOk(rec([], [], { manual: "the form did not open by itself (it may want a sign-in or an extra click)" }), 0)).toBe(true);
    expect(chromeOk(rec([], [], { manual: "the site shows a bot check" }), 0)).toBe(true);
    expect(chromeOk(rec([], [], { manual: "the form asks for the code in a picture" }), 0)).toBe(false);
    expect(chromeOk(rec([], [], { manual: "required GitHub/portfolio link" }), 0)).toBe(false);
    expect(chromeOk(rec([], [], { manual: "form asks if the application is automated or AI-written: she applies herself (her choice, 2026-12-08)" }), 0)).toBe(false);
    expect(chromeOk(rec([], [item({})]), 0)).toBe(false); // not left to her: the usual rules decide
  });
  it("keeps every other rule: fit verdict, resume checks, Workable, sign-in pages", () => {
    const misfit = rec([], [], { manual: "this site needs an account first" });
    misfit.fit = { ok: false, why: "hardware testing", at: "" };
    expect(chromeOk(misfit, 0)).toBe(false);
    expect(chromeOk(rec(["Pendo: repeats the phrase"], [], { manual: "this site needs an account first" }), 0)).toBe(false);
    const wk = rec([], [], { manual: "the site shows a bot check" });
    wk.job = { ...wk.job, ats: "workable" };
    expect(chromeOk(wk, 0)).toBe(false);
    expect(chromeOk(rec([], [], { manual: "the form did not open by itself", url: "https://x.icims.com/jobs/1/login" }), 0)).toBe(false);
    // found on a job board, form on Workable: still never by itself
    expect(chromeOk(rec([], [], { manual: "the site shows a bot check", ats: "workable" }), 0)).toBe(false);
    expect(chromeOk(rec([], [], { manual: "the site shows a bot check", ats: "indeed", url: "https://apply.workable.com/acme/j/1/apply/" }), 0)).toBe(false);
    expect(autoOk(rec([], [item({})], { ats: "workable" }), 0)).toBe(false);
  });
});

describe("automatic sending: switch and trial cap in queue.json", () => {
  it("marks at most autoTotal minus the automatic sends so far, and carries the switch", () => {
    const tmp = mkdtempSync(join(tmpdir(), "aa-"));
    mkdirSync(join(tmp, "profile/state"), { recursive: true });
    const real = loadConfig(root);
    const cfg = { ...real, root: tmp, profileDir: join(tmp, "profile"), profile: { ...real.profile, limits: { ...real.profile.limits, autoSend: true, autoMaxProblems: 0, autoTotal: 3 } } };
    const store = new JobStore(join(tmp, "profile/state"));
    for (let i = 0; i < 5; i++) {
      const r = store.create({ ...job, id: `greenhouse:acme:${i}`, url: `${job.url}${i}` }, "jd");
      for (const st of ["tailored", "prepared", "posted"] as const) store.move(r, st);
      r.tailor = { pdfPath: "x.pdf", fastPath: false, checksPassed: true, problems: [], mode: "pool", rules: POOL_RULES };
      r.form = { ats: "greenhouse", url: `${job.url}${i}`, fieldsHash: "", questions: [], items: [item({})] as never };
      r.fit = { ok: true, why: "software QA", at: "" };
      store.save(r);
    }
    const read = () => JSON.parse(readFileSync(join(tmp, "profile/state/queue.json"), "utf8"));
    writeQueue(cfg, store);
    expect(read().autoOn).toBe(true);
    expect(read().jobs.filter((j: { auto: boolean }) => j.auto)).toHaveLength(3);
    const first = store.get("greenhouse:acme:0")!;
    store.move(first, "manual");
    store.move(first, "submitted", AUTO_NOTE);
    store.save(first);
    writeQueue(cfg, store);
    expect(read().jobs.filter((j: { auto: boolean }) => j.auto)).toHaveLength(2);
    // held: no job is offered for a send by itself, whatever switch or round asks (review 8)
    expect(read().jobs.some((j: { full: boolean }) => j.full)).toBe(true);
    mkdirSync(join(tmp, "profile/state"), { recursive: true });
    writeFileSync(join(tmp, "profile/state/hold.json"), JSON.stringify({ hold: true }));
    writeQueue(cfg, store);
    expect(read().held).toBe(true);
    expect(read().autoOn).toBe(false);
    expect(read().jobs.filter((j: { auto: boolean; full: boolean; chrome: boolean }) => j.auto || j.full || j.chrome)).toHaveLength(0);
  });
});

describe("automatic sending: order", () => {
  it("lists the freshest posting first, and offices in other states after remote ones (2026-12-23)", () => {
    const tmp = mkdtempSync(join(tmpdir(), "aa-"));
    mkdirSync(join(tmp, "profile/state"), { recursive: true });
    const real = loadConfig(root);
    const cfg = { ...real, root: tmp, profileDir: join(tmp, "profile") };
    const store = new JobStore(join(tmp, "profile/state"));
    const add = (id: string, posted: string, kind: string) => {
      const r = store.create({ ...job, id, url: `${job.url}${id}`, posted, kind }, "jd");
      for (const st of ["tailored", "prepared", "posted"] as const) store.move(r, st);
      store.save(r);
    };
    add("greenhouse:acme:old", "2026-11-20T00:00:00Z", "ok");
    add("greenhouse:acme:move", "2026-12-22T00:00:00Z", "move");
    add("greenhouse:acme:new", "2026-12-21T00:00:00Z", "ok");
    writeQueue(cfg, store);
    const ids = JSON.parse(readFileSync(join(tmp, "profile/state/queue.json"), "utf8")).jobs.map((j: { id: string }) => j.id);
    expect(ids).toEqual(["greenhouse:acme:new", "greenhouse:acme:old", "greenhouse:acme:move"]);
  });
});
