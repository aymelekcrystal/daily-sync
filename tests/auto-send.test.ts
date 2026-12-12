import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { JobStore } from "../engine/core/store.js";
import { autoOk } from "../engine/steps/queue.js";

const job = { id: "greenhouse:acme:1", ats: "greenhouse", board: "acme", title: "QA Engineer", company: "Acme", location: "Remote", url: "https://boards.greenhouse.io/acme/jobs/1", posted: "2026-12-08T00:00:00Z", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false };
const item = (o: object) => ({ n: 1, type: "text", label: "First Name", required: true, answer: "Crystal", ...o });

function rec(problems: string[], items: object[], extra: object = {}) {
  const store = new JobStore(join(mkdtempSync(join(tmpdir(), "aa-")), "state"));
  const r = store.create(job, "jd");
  r.state = "posted";
  r.tailor = { pdfPath: "x.pdf", fastPath: false, checksPassed: !problems.length, problems };
  r.form = { ats: "greenhouse", url: job.url, fieldsHash: "", questions: [], items: items as never, ...extra };
  return r;
}

describe("automatic sending: which applications qualify", () => {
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
});
