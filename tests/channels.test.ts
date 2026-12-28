import { describe, expect, it } from "vitest";
import { copyFileSync, mkdtempSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../engine/core/config.js";
import { JobStore } from "../engine/core/store.js";
import { actionStep, moveOldStep, postStep, regroupStep } from "../engine/steps/review.js";
import { channelFor, resolveChannels } from "../engine/slack/route.js";
import type { Slack } from "../engine/slack/client.js";
import { root } from "./helpers.js";

const ME = "U0ME";
type Ch = { applications: string; interviews: string; owner: string; ready?: string; relocation?: string; old?: string };
function setup(kind: string, ready: boolean, slack: Partial<Ch> = { ready: "C0READY", relocation: "C0MOVE" }) {
  const tmp = mkdtempSync(join(tmpdir(), "aa-"));
  mkdirSync(join(tmp, "profile"));
  copyFileSync(join(root, "profile/answers.yaml"), join(tmp, "profile/answers.yaml"));
  const real = loadConfig(root);
  const cfg = { ...real, root: tmp, profileDir: join(tmp, "profile"), profile: { ...real.profile, slack: { applications: "C0APP", interviews: "C0INT", owner: ME, ...slack } } };
  const store = new JobStore(join(tmp, "profile/state"));
  const job = { id: "g:a:1", ats: "greenhouse", board: "a", title: "QA", company: "Acme", location: "", url: "https://x.test/a", posted: "2026-12-08", first_seen: "", salary: "", kind, why: "", ai: false, via: "direct", direct_link: false, stale: false };
  const rec = store.create(job, "d");
  for (const st of ["tailored", "prepared"] as const) store.move(rec, st);
  rec.form = { ats: "greenhouse", url: "https://x.test/a", fieldsHash: "h", questions: [], items: [{ n: 1, label: "First Name", required: true, answer: "Crystal" }, ...(ready ? [] : [{ n: 2, label: "Which shift?", required: true, need: "new question" }])] };
  store.save(rec);
  return { cfg, store, rec };
}
function fakeSlack() {
  const calls: string[] = [];
  const s = {
    post: async (c: string) => (calls.push(`post ${c}`), "200.1"),
    update: async (c: string) => void calls.push(`update ${c}`),
    upload: async () => {},
    message: async () => ({ ts: "100.1" }),
    replies: async () => [],
    removeThread: async (c: string, ts: string) => void calls.push(`delete ${c} ${ts}`),
  } as unknown as Slack;
  return { s, calls };
}

describe("channels (her split 2026-12-28)", () => {
  it("relocation postings go to their channel, ready ones to theirs, the rest stay in #applications", () => {
    expect(channelFor(setup("move", true).cfg as never, setup("move", true).rec)).toBe("C0MOVE");
    const r = setup("ok", true);
    expect(channelFor(r.cfg as never, r.rec)).toBe("C0READY");
    const o = setup("ok", false);
    expect(channelFor(o.cfg as never, o.rec)).toBe("C0APP");
  });
  it("without the new channels (or with a name not found yet) everything stays in #applications", () => {
    const r = setup("move", true, { relocation: "relocation-ilanlari" });
    expect(channelFor(r.cfg as never, r.rec)).toBe("C0APP");
  });
  it("a do-it-yourself form is never 'ready'", () => {
    const r = setup("ok", true);
    r.rec.form!.manual = "this site needs an account first";
    expect(channelFor(r.cfg as never, r.rec)).toBe("C0APP");
  });
  it("posts each new review to its channel", async () => {
    const r = setup("move", true);
    const f = fakeSlack();
    await postStep(r.cfg as never, r.store, f.s);
    expect(f.calls).toEqual(["post C0MOVE"]);
    expect(r.store.inState("posted")[0]!.slack!.channel).toBe("C0MOVE");
  });
  it("names become ids; a channel the bot is not in is dropped for the run", async () => {
    const r = setup("ok", true, { ready: "#hazir-basvurular", relocation: "relocation-ilanlari" });
    const s = { channels: async () => [{ id: "C0R", name: "hazir-basvurular", is_member: true }, { id: "C0M", name: "relocation-ilanlari", is_member: false }] } as unknown as Slack;
    await resolveChannels(r.cfg as never, s);
    expect(r.cfg.profile.slack.ready).toBe("C0R");
    expect(r.cfg.profile.slack.relocation).toBeUndefined();
  });
});

describe("Sil (Atla) and regroup", () => {
  it("Sil deletes the review with its thread and skips the job", async () => {
    const r = setup("ok", false);
    r.store.move(r.rec, "posted");
    r.rec.slack = { channel: "C0APP", ts: "100.1" };
    r.store.save(r.rec);
    const f = fakeSlack();
    await actionStep(r.cfg as never, r.store, f.s, { job: "g:a:1", action: "ds_skip", user: ME });
    expect(f.calls).toEqual(["delete C0APP 100.1"]);
    const rec = r.store.inState("skipped")[0]!;
    expect(rec.slack!.removed).toBe(true);
  });
  it("a waiting review that belongs elsewhere moves there (posted again, old one deleted)", async () => {
    const r = setup("move", false);
    r.store.move(r.rec, "posted");
    r.rec.slack = { channel: "C0APP", ts: "100.1" };
    r.store.save(r.rec);
    const f = fakeSlack();
    expect(await regroupStep(r.cfg as never, r.store, f.s)).toBe(1);
    expect(f.calls).toEqual(["post C0MOVE", "delete C0APP 100.1"]);
    expect(await regroupStep(r.cfg as never, r.store, f.s)).toBe(0);
  });
  it("relocation postings never go to the old-reviews channel", async () => {
    const r = setup("move", false, { relocation: "C0MOVE", old: "C0OLD" });
    r.store.move(r.rec, "posted");
    r.rec.slack = { channel: "C0MOVE", ts: "100.1" };
    r.store.save(r.rec);
    expect(await moveOldStep(r.cfg as never, r.store, fakeSlack().s, new Date(Date.now() + 30 * 86_400_000))).toBe(0);
  });
});
