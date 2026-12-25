import { describe, expect, it } from "vitest";
import { readFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parseAppliedEnc, parseFeed } from "../engine/pick/feed.js";
import { fernetDecrypt } from "../engine/pick/fernet.js";
import { Ledger } from "../engine/pick/ledger.js";
import { normCompany, normTitle, reqIdOf } from "../engine/pick/normalize.js";
import { otherProfession, pick, rank } from "../engine/pick/pick.js";
import { loadConfig } from "../engine/core/config.js";
import { root } from "./helpers.js";
import type { FeedJob } from "../engine/core/types.js";

const fx = (f: string) => join(import.meta.dirname, "fixtures", f);
const NOW = new Date("2026-12-08T20:00:00Z");

function job(p: Partial<FeedJob>): FeedJob {
  return {
    id: "greenhouse:acme:1", ats: "greenhouse", board: "greenhouse/acme", title: "QA Engineer", company: "Acme",
    location: "Remote, US", url: "https://job-boards.greenhouse.io/acme/jobs/1", posted: "2026-12-08T10:00:00Z",
    first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false, ...p,
  };
}

describe("fernet", () => {
  it("decrypts a token written by Python cryptography", () => {
    const key = readFileSync(fx("applied.key"), "utf8");
    const out = JSON.parse(fernetDecrypt(readFileSync(fx("applied.enc"), "utf8"), key).toString());
    expect(out).toHaveLength(2);
  });
  it("refuses a wrong key", () => {
    expect(() => fernetDecrypt(readFileSync(fx("applied.enc"), "utf8"), "A".repeat(43) + "=")).toThrow(/signature/);
  });
  it("maps the applied list to ledger entries", () => {
    const e = parseAppliedEnc(readFileSync(fx("applied.enc"), "utf8"), readFileSync(fx("applied.key"), "utf8"));
    expect(e.map((x) => x.company)).toEqual(["Acme", "Beta Inc"]);
    expect(e[0]!.source).toBe("job-radar-telegram");
  });
});

describe("normalize", () => {
  it("titles", () => {
    expect(normTitle("Sr. QA Engineer - Remote")).toBe("senior qa engineer");
    expect(normTitle("Senior Quality Assurance Engineer (US)")).toBe("senior qa engineer");
    expect(normTitle("SDET II")).toBe("sdet 2");
  });
  it("companies", () => {
    expect(normCompany("Acme, Inc.")).toBe(normCompany("ACME"));
    expect(normCompany("AT&T")).toBe("atandt");
  });
  it("req ids", () => {
    expect(reqIdOf("greenhouse:acme:123")).toBe("greenhouse:123");
    expect(reqIdOf("https://boards.greenhouse.io/acme/jobs/123?gh_src=x")).toBe("greenhouse:123");
    expect(reqIdOf("https://acme.com/careers?gh_jid=123")).toBe("greenhouse:123");
  });
});

describe("ledger", () => {
  const l = new Ledger("/dev/null", [
    { company: "Acme Inc", title: "Sr. QA Engineer", appliedAt: "2026-11-01", source: "qa-job-finder" },
    { id: "lever:beta:abc", company: "Beta", title: "SDET", appliedAt: "2026-11-01", source: "autoapply" },
  ]);
  it("same company + same title is a duplicate", () => {
    expect(l.check(job({ id: "x:acme:9", url: "u9", title: "Senior QA Engineer" }))).toBe("duplicate");
  });
  it("same company, another level of the role is another role (her rule of 2026-12-23: several per company)", () => {
    expect(l.check(job({ id: "x:acme:9", url: "u9", title: "QA Engineer" }))).toBe("new");
  });
  it("same company, other role is allowed", () => {
    expect(l.check(job({ id: "x:acme:9", url: "u9", title: "SDET, Payments" }))).toBe("new");
  });
  it("same id is a duplicate even with another title", () => {
    expect(l.check(job({ id: "lever:beta:abc", company: "Other", title: "x" }))).toBe("duplicate");
  });
});

describe("pick", () => {
  const ledger = new Ledger(join(mkdtempSync(join(tmpdir(), "aa-")), "ledger.json"), []);
  const base = { kinds: ["ok", "ece"], maxAgeDays: 45, room: 30, known: new Set<string>(), ledger, extraApplied: [], now: NOW };

  it("ranks fresh remote, fresh Raleigh, old remote, old Raleigh; newest first", () => {
    const r = rank(
      [
        job({ id: "a", posted: "2026-11-01T00:00:00Z" }),
        job({ id: "b", posted: "2026-12-07T00:00:00Z", why: "Raleigh area" }),
        job({ id: "c", posted: "2026-12-06T00:00:00Z" }),
        job({ id: "d", posted: "2026-12-08T00:00:00Z" }),
        job({ id: "e", posted: "2026-10-30T00:00:00Z", why: "Raleigh area" }),
      ],
      NOW,
    );
    expect(r.map((j) => j.id)).toEqual(["d", "c", "b", "a", "e"]);
  });

  it("ranks an office in another state after every remote and Raleigh posting", () => {
    const r = rank(
      [
        job({ id: "m", kind: "move", posted: "2026-12-09T00:00:00Z", why: "Relocation: office in Austin, TX" }),
        job({ id: "old", posted: "2026-11-01T00:00:00Z" }),
        job({ id: "ral", posted: "2026-12-01T00:00:00Z", why: "Raleigh area" }),
      ],
      NOW,
    );
    expect(r.map((j) => j.id)).toEqual(["ral", "old", "m"]);
  });

  it("ranks a posting whose remote status is not certain after sure remote and Raleigh ones, before relocation (2026-12-23)", () => {
    const r = rank(
      [
        job({ id: "m", kind: "move", posted: "2026-12-09T00:00:00Z", why: "Relocation: office in Austin, TX" }),
        job({ id: "chk", kind: "check", posted: "2026-12-09T00:00:00Z", why: "Remote, but country not stated" }),
        job({ id: "old", posted: "2026-11-01T00:00:00Z" }),
        job({ id: "new", posted: "2026-12-05T00:00:00Z" }),
      ],
      NOW,
    );
    expect(r.map((j) => j.id)).toEqual(["new", "old", "chk", "m"]);
  });

  it("filters kinds, age, stale, platforms without a company link, and respects the cap", () => {
    const jobs = [
      job({ id: "1" }),
      job({ id: "2", kind: "check", company: "B" }),
      job({ id: "3", posted: "2026-10-01T00:00:00Z", company: "C" }),
      job({ id: "4", stale: true, company: "D" }),
      job({ id: "5", kind: "platform", company: "E" }),
      job({ id: "6", kind: "platform", direct_link: true, link_ats: "lever", loc: "ok", company: "F", url: "https://jobs.lever.co/f/x" }),
      job({ id: "6b", kind: "platform", direct_link: true, link_ats: "lever", loc: "check", company: "F2", url: "https://jobs.lever.co/f2/x" }),
      job({ id: "7", company: "G", url: "https://job-boards.greenhouse.io/g/jobs/7" }),
    ];
    const r = pick(jobs, { ...base, room: 2 });
    expect(r.picked.map((j) => j.id)).toEqual(["1", "6"]);
    expect(r.reasons).toMatchObject({ "kind check": 1, "too old": 1, "unknown age": 1, "platform without company link": 1, "platform location unsure": 1, "daily cap": 1 });
  });

  it("never picks the same role twice from one feed", () => {
    const r = pick([job({ id: "a1", url: "u1" }), job({ id: "a2", url: "u2" })], base);
    expect(r.picked).toHaveLength(1);
  });

  it("works on a real job-radar feed (2026-12-08)", () => {
    const feed = parseFeed(readFileSync(fx("jobs-2026-12-08.json"), "utf8"), "{}");
    expect(feed.skipped).toBe(0);
    const r = pick(feed.jobs, base);
    expect(r.picked.length).toBeGreaterThan(0);
    expect(r.picked.length).toBeLessThanOrEqual(30);
    expect(r.picked.every((j) => j.kind === "ok" || j.kind === "ece")).toBe(true); // feed from before link_ats existed
  });
});

describe("pick: other professions and per-company limit", () => {
  const ledger = new Ledger(join(mkdtempSync(join(tmpdir(), "l-")), "ledger.json"));
  const base = { kinds: ["ok"], maxAgeDays: 45, room: 10, known: new Set<string>(), ledger, extraApplied: [], now: NOW };
  it("skips titles of another profession", () => {
    const r = pick([job({ id: "a", title: "Mainland China Tax, Accounting & Auditing Specialist (SME) - AI Evaluator" }), job({ id: "b", title: "QA Engineer", company: "B", url: "u2" })], { ...base, titleExclude: [/\b(tax|accounting)\b/i] });
    expect(r.picked.map((j) => j.id)).toEqual(["b"]);
    expect(r.reasons["other profession"]).toBe(1);
  });
  it("her titleExclude drops chip design verification, keeps software verification and QA (2026-12-13)", () => {
    const ex = loadConfig(root).profile.feed.titleExclude.map((p) => new RegExp(p, "i"));
    expect(otherProfession("Senior Digital Verification Engineer", ex)).toBe(true);
    expect(otherProfession("Mixed-Signal Verification Engineer", ex)).toBe(true);
    expect(otherProfession("Verification Engineer - ASIC", ex)).toBe(true);
    expect(otherProfession("Software Verification Engineer", ex)).toBe(false);
    expect(otherProfession("Verification & Validation Test Engineer", ex)).toBe(false);
  });
  it("takes at most perCompany jobs from one company, counting earlier ones", () => {
    const jobs = ["Database Test Engineer", "ETL Test Lead", "Mobile Test Architect"].map((t, i) => job({ id: `bv${i}`, title: t, url: `u${i}`, company: "Bright Vision Technologies" }));
    expect(pick(jobs, { ...base, perCompany: 2 }).picked).toHaveLength(2);
    expect(pick(jobs, { ...base, perCompany: 2, companyCounts: new Map([[normCompany("Bright Vision Technologies"), 1]]) }).picked).toHaveLength(1);
    expect(pick(jobs, { ...base, perCompany: 0 }).picked).toHaveLength(3);
  });
});
