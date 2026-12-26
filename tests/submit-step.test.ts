import { describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../engine/core/config.js";
import { JobStore } from "../engine/core/store.js";
import { submitStep } from "../engine/steps/submit.js";
import { fieldsHash } from "../engine/forms/hash.js";
import { root } from "./helpers.js";

const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const run = existsSync(CHROME) ? describe : describe.skip;
const url = "file://" + join(import.meta.dirname, "fixtures", "form-submit.html");
const QS = [
  { key: "f0", label: "First Name", type: "text" as const, required: true, options: undefined },
  { key: "f1", label: "Email", type: "email" as const, required: true, options: undefined },
  { key: "f2", label: "Resume/CV", type: "file" as const, required: true, options: undefined },
];

function setup(hash: string) {
  const tmp = mkdtempSync(join(tmpdir(), "aa-"));
  mkdirSync(join(tmp, "profile/state/pdf/x"), { recursive: true });
  writeFileSync(join(tmp, "profile/state/pdf/x/r.pdf"), "%PDF-1.4");
  writeFileSync(join(tmp, "profile/ledger.json"), "[]");
  const cfg = { ...loadConfig(root), root: tmp, profileDir: join(tmp, "profile") };
  const store = new JobStore(join(tmp, "profile/state"));
  const job = { id: "greenhouse:a:1", ats: "greenhouse", board: "a", title: "QA", company: "Acme", location: "", url, posted: "2026-12-08", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false };
  const rec = store.create(job, "d");
  for (const st of ["tailored", "prepared", "posted", "approved"] as const) store.move(rec, st);
  rec.tailor = { pdfPath: "profile/state/pdf/x/r.pdf", fastPath: false, checksPassed: true, problems: [] };
  rec.form = { ats: "greenhouse", url, fieldsHash: hash, questions: QS, items: [
    { n: 1, label: "First Name", type: "text", required: true, answer: "Crystal" },
    { n: 2, label: "Email", type: "email", required: true, answer: "a@b.co" },
    { n: 3, label: "Resume/CV", type: "file", required: true, answer: "tailored resume" },
  ] };
  store.save(rec);
  return { cfg, store, tmp };
}

run("submit step", () => {
  it("sends nothing while the hold file is there", async () => {
    const { cfg, store, tmp } = setup(fieldsHash(QS));
    writeFileSync(join(tmp, "profile/state/hold.json"), JSON.stringify({ hold: true }));
    const r = await submitStep(cfg, store, { persist: async () => { throw new Error("must not be called"); } });
    expect(r).toEqual({ submitted: 0, unsure: 0 });
    expect(store.all()[0]!.state).toBe("approved");
  });
  it("pushes 'submitting' before clicking, confirms, writes the ledger", async () => {
    const { cfg, store, tmp } = setup(fieldsHash(QS));
    const order: string[] = [];
    const r = await submitStep(cfg, store, { persist: async () => { order.push(store.all()[0]!.state); } });
    expect(order).toEqual(["submitting"]);
    expect(r.submitted).toBe(1);
    expect(store.inState("submitted")).toHaveLength(1);
    expect(JSON.parse(readFileSync(join(tmp, "profile/ledger.json"), "utf8"))[0].source).toBe("autoapply");
  }, 60000);
  it("a failed push means nothing is clicked", async () => {
    const { cfg, store } = setup(fieldsHash(QS));
    await expect(submitStep(cfg, store, { persist: async () => { throw new Error("push failed"); } })).rejects.toThrow(/push failed/);
    // nothing was clicked, so it is not "maybe sent": it goes to her as a posting to send herself, and is never retried
    const r = await submitStep(cfg, store, { persist: async () => {} });
    expect(r.unsure).toBe(0);
    expect(r.submitted).toBe(0);
    expect(store.inState("manual")).toHaveLength(1);
  }, 60000);
  it("a changed form goes back to her, nothing sent", async () => {
    const { cfg, store } = setup("different");
    const r = await submitStep(cfg, store, { persist: async () => { throw new Error("must not be called"); } });
    expect(r.submitted).toBe(0);
    // back for preparing: the new questions are read and shown to her again (it used to stay "posted" with an empty
    // form mark, so every later approval ended here again)
    expect(store.inState("tailored")).toHaveLength(1);
  }, 60000);
  it("a required box it cannot fill stops it and names the box; nothing is clicked", async () => {
    const { cfg, store } = setup(fieldsHash(QS));
    const rec = store.all()[0]!;
    rec.form!.items[0] = { n: 1, label: "First Name", type: "text", required: true };
    store.save(rec);
    const r = await submitStep(cfg, store, { persist: async () => { throw new Error("must not be called"); } });
    expect(r.submitted).toBe(0);
    const out = store.inState("manual")[0]!;
    expect(out.result?.note).toContain("First Name");
  }, 60000);
});
