import { describe, expect, it } from "vitest";
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../engine/core/config.js";
import { JobStore } from "../engine/core/store.js";
import { expireStep, pollStep } from "../engine/steps/review.js";
import type { Slack, SlackMessage } from "../engine/slack/client.js";
import { root } from "./helpers.js";

const ME = "U0ME";
function setup() {
  const tmp = mkdtempSync(join(tmpdir(), "aa-"));
  mkdirSync(join(tmp, "profile"));
  copyFileSync(join(root, "profile/answers.yaml"), join(tmp, "profile/answers.yaml"));
  const real = loadConfig(root);
  const cfg = { ...real, root: tmp, profileDir: join(tmp, "profile"), profile: { ...real.profile, slack: { applications: "C0APP", interviews: "C0INT", owner: ME } } };
  const store = new JobStore(join(tmp, "profile/state"));
  const job = { id: "g:a:1", ats: "greenhouse", board: "a", title: "QA", company: "Acme", location: "", url: "u", posted: "2026-12-08", first_seen: "", salary: "", kind: "ok", why: "", ai: false, via: "direct", direct_link: false, stale: false };
  const rec = store.create(job, "d");
  for (const st of ["tailored", "prepared", "posted"] as const) store.move(rec, st);
  rec.form = { ats: "greenhouse", url: "u", fieldsHash: "h", questions: [], items: [{ n: 1, label: "First Name", required: true, answer: "Crystal" }, { n: 2, label: "How did you hear about us?", required: true, need: "new question" }] };
  rec.slack = { channel: "C0APP", ts: "100.1" };
  store.save(rec);
  return { cfg, store };
}
function fake(reactions: SlackMessage["reactions"], replies: SlackMessage[]) {
  const posts: string[] = [];
  const s = {
    message: async () => ({ ts: "100.1", reactions }),
    replies: async () => [{ ts: "100.1", user: "BOT", text: "root" }, ...replies],
    post: async (_c: string, t: string) => (posts.push(t), "200.1"),
  } as unknown as Slack;
  return { s, posts };
}

describe("review poll", () => {
  it("approved with an open question: asks once, does not approve", async () => {
    const { cfg, store } = setup();
    const f = fake([{ name: "white_check_mark", users: [ME], count: 1 }], []);
    expect((await pollStep(cfg, store, f.s)).approved).toBe(0);
    await pollStep(cfg, store, f.s);
    expect(f.posts).toHaveLength(1);
    expect(f.posts[0]).toContain("2");
  });
  it("her answer in the thread completes it, is approved and saved for next time", async () => {
    const { cfg, store } = setup();
    const f = fake([{ name: "white_check_mark", users: [ME], count: 1 }], [{ ts: "101", user: ME, text: "2: LinkedIn" }]);
    expect((await pollStep(cfg, store, f.s)).approved).toBe(1);
    expect(readFileSync(join(cfg.profileDir, "answers.yaml"), "utf8")).toContain("how did you hear about us: LinkedIn");
  });
  it("skip moves the job to skipped", async () => {
    const { cfg, store } = setup();
    const f = fake([{ name: "x", users: [ME], count: 1 }], []);
    expect((await pollStep(cfg, store, f.s)).skipped).toBe(1);
    expect(store.inState("skipped")).toHaveLength(1);
  });
});

describe("expire", () => {
  it("closes reviews left alone past expireDays, keeps fresh ones", async () => {
    const { cfg: c0, store } = setup();
    const cfg = { ...c0, profile: { ...c0.profile, limits: { ...c0.profile.limits, expireDays: 7 } } };
    const updates: string[] = [];
    const s = { update: async (_c: string, _t: string, _x: string, b: unknown[]) => { updates.push(JSON.stringify(b)); } } as unknown as Slack;
    const posted = Date.parse(store.get("g:a:1")!.history.at(-1)!.at);
    expect(await expireStep(cfg, store, s, new Date(posted + 6 * 86_400_000))).toBe(0);
    expect(await expireStep(cfg, store, s, new Date(posted + 8 * 86_400_000))).toBe(1);
    expect(store.get("g:a:1")!.state).toBe("skipped");
    expect(updates[0]).toContain("Closed: not sent or skipped within 7 days");
    expect(updates[0]).not.toContain("ds_skip");
  });
});
