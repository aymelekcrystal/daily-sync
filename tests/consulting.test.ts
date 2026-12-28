import { describe, expect, it } from "vitest";
import { copyFileSync, mkdtempSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../engine/core/config.js";
import { JobStore } from "../engine/core/store.js";
import type { FeedJob } from "../engine/core/types.js";
import { Consulting, configUrlOf, consultingFrom } from "../engine/pick/consulting.js";
import { consultingStep } from "../engine/steps/review.js";
import type { Slack } from "../engine/slack/client.js";
import { root } from "./helpers.js";

const NOW = new Date("2026-12-28T12:00:00Z");
const job = (id: string, company: string): FeedJob => ({ id, ats: "greenhouse", board: "a", title: "QA Engineer", company, location: "Remote", url: "https://x/" + id, posted: "2026-12-27T00:00:00Z", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false });

describe("consulting / staffing firms (2026-12-28)", () => {
  const k = consultingFrom("consulting_companies: [wipro, ntt data, cgi]\nconsulting_keep: [acme consulting]\n");
  it("knows them by name, by the list and by the posting's words", () => {
    expect(k.why("Wipro Limited")).toBe("list");
    expect(k.why("NTT DATA, Inc.")).toBe("list");
    expect(k.why("Lucid Consulting Group")).toBe("name");
    expect(k.why("TRAC Recruiting")).toBe("name");
    expect(k.why("Bright", "Open to C2C and H1B transfer")).toBe("text");
    expect(k.why("X", "Join our client's QA team in Austin")).toBe("text");
  });
  it("leaves employers alone", () => {
    expect(k.why("Acme Consulting")).toBe("");
    expect(k.why("Magic Inc")).toBe("");
    expect(k.why("PlayStation Global", "join our Client QA team")).toBe("");
    expect(k.why("Code and Theory", "value to our clients and partners")).toBe("");
    expect(new Consulting({}).why("Wipro Limited")).toBe("");
  });
  it("finds job-radar's config next to its feed", () => {
    expect(configUrlOf("https://raw.githubusercontent.com/o/job-radar/main/docs/jobs.json")).toBe("https://raw.githubusercontent.com/o/job-radar/main/config.yaml");
  });

  function setup() {
    const tmp = mkdtempSync(join(tmpdir(), "cs-"));
    mkdirSync(join(tmp, "profile"));
    copyFileSync(join(root, "profile/answers.yaml"), join(tmp, "profile/answers.yaml"));
    const real = loadConfig(root);
    const cfg = { ...real, root: tmp, profileDir: join(tmp, "profile"), profile: { ...real.profile, slack: { applications: "C0APP", interviews: "C0INT", owner: "U0ME" } } };
    const store = new JobStore(join(tmp, "profile/state"));
    const add = (id: string, company: string) => {
      const r = store.create(job(id, company), "", NOW);
      for (const st of ["tailored", "prepared", "posted"] as const) store.move(r, st, undefined, NOW);
      r.slack = { channel: "C0APP", ts: id };
      store.save(r);
    };
    return { cfg, store, add };
  }
  it("closes waiting reviews and not-yet-prepared jobs of such firms, never one she is working on", async () => {
    const { cfg, store, add } = setup();
    add("w1", "Wipro Limited");
    add("w2", "Wipro Limited");
    add("a1", "Apple");
    store.create(job("p1", "Ace IT Careers"), "", NOW);
    const removed: string[] = [];
    const s = {
      message: async (_c: string, ts: string) => ({ ts, reactions: ts === "w2" ? [{ name: "eyes", users: ["U0ME"], count: 1 }] : [] }),
      replies: async () => [],
      removeThread: async (_c: string, ts: string) => { removed.push(ts); },
      update: async () => {},
    } as unknown as Slack;
    expect(await consultingStep(cfg, store, s, { now: NOW, rule: k })).toBe(2);
    expect(store.get("w1")!.state).toBe("skipped");
    expect(store.get("w2")!.state).toBe("posted");
    expect(store.get("a1")!.state).toBe("posted");
    expect(store.get("p1")!.state).toBe("skipped");
    expect(removed).toEqual(["w1"]);
  });
});
