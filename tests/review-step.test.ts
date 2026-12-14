import { describe, expect, it } from "vitest";
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../engine/core/config.js";
import { JobStore } from "../engine/core/store.js";
import { expireStep, fitReviewStep, moveOldStep, pollStep, postStep, recheckStep } from "../engine/steps/review.js";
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

describe("recheck", () => {
  const slackWith = (reactions: SlackMessage["reactions"] = [], replies: SlackMessage[] = []) => {
    const updates: string[] = [];
    const s = {
      message: async () => ({ ts: "100.1", reactions }),
      replies: async () => [{ ts: "100.1", user: "BOT", text: "root" }, ...replies],
      update: async (_c: string, _t: string, _x: string, b: unknown[]) => { updates.push(JSON.stringify(b)); },
      upload: async () => {},
    } as unknown as Slack;
    return { s, updates };
  };
  it("sends an unfinished review back to prepare, keeping its message", async () => {
    const { cfg, store } = setup();
    const { s } = slackWith();
    const r = await recheckStep(cfg, store, s, { max: 10, everyDays: 0, reread: true, isClosed: async () => false });
    expect(r.reread).toBe(1);
    const rec = store.get("g:a:1")!;
    expect(rec.state).toBe("tailored");
    expect(rec.slack?.ts).toBe("100.1");
  });
  it("a ready review is only checked: closed postings are skipped and the message says so", async () => {
    const { cfg, store } = setup();
    const rec = store.get("g:a:1")!;
    rec.form!.items[1]!.answer = "LinkedIn";
    store.save(rec);
    const { s, updates } = slackWith();
    const r = await recheckStep(cfg, store, s, { max: 10, everyDays: 0, reread: true, isClosed: async () => true });
    expect(r).toMatchObject({ reread: 0, closed: 1 });
    expect(store.get("g:a:1")!.state).toBe("skipped");
    expect(updates[0]).toContain("no longer takes applications");
    expect(updates[0]).not.toContain("ds_skip");
  });
  it("a review deleted from Slack does not stop the run: the job leaves her list (run of 2026-12-13 20:34Z)", async () => {
    const { cfg, store } = setup();
    const s = { message: async () => undefined, replies: async () => { throw new Error("slack conversations.replies: thread_not_found"); } } as unknown as Slack;
    const r = await recheckStep(cfg, store, s, { max: 10, everyDays: 0, reread: false, isClosed: async () => false });
    expect(r.dropped).toBe(1);
    expect(store.get("g:a:1")!.state).toBe("skipped");
    expect(store.get("g:a:1")!.slack?.removed).toBe(true);
  });
  it("leaves reviews she reacted to or answered alone, and checks each one at most every few days", async () => {
    const { cfg, store } = setup();
    expect((await recheckStep(cfg, store, slackWith([{ name: "eyes", users: [ME], count: 1 }]).s, { max: 10, everyDays: 0, reread: true, isClosed: async () => true })).closed).toBe(0);
    expect((await recheckStep(cfg, store, slackWith([], [{ ts: "101", user: ME, text: "2: LinkedIn" }]).s, { max: 10, everyDays: 0, reread: true, isClosed: async () => true })).closed).toBe(0);
    const n = Date.parse(store.get("g:a:1")!.history.at(-1)!.at);
    expect((await recheckStep(cfg, store, slackWith().s, { max: 10, everyDays: 2, reread: false, isClosed: async () => false, now: new Date(n + 86_400_000) })).checked).toBe(0);
    expect((await recheckStep(cfg, store, slackWith().s, { max: 10, everyDays: 2, reread: false, isClosed: async () => false, now: new Date(n + 3 * 86_400_000) })).checked).toBe(1);
    expect((await recheckStep(cfg, store, slackWith().s, { max: 10, everyDays: 2, reread: false, isClosed: async () => false, now: new Date(n + 4 * 86_400_000) })).checked).toBe(0);
  });
  it("a re-read review is updated in place, not posted again", async () => {
    const { cfg, store } = setup();
    const rec = store.get("g:a:1")!;
    store.move(rec, "tailored");
    store.move(rec, "prepared");
    const posts: string[] = [];
    const { s, updates } = slackWith();
    (s as unknown as { post: unknown }).post = async (_c: string, t: string) => (posts.push(t), "999.9");
    await postStep(cfg, store, s);
    expect(posts).toHaveLength(0);
    expect(updates).toHaveLength(1);
    expect(store.get("g:a:1")!.state).toBe("posted");
    expect(store.get("g:a:1")!.slack?.ts).toBe("100.1");
  });
});

describe("move old reviews", () => {
  const withOld = (c: ReturnType<typeof setup>["cfg"]) => ({ ...c, profile: { ...c.profile, slack: { ...c.profile.slack!, old: "C0OLD" }, limits: { ...c.profile.limits, moveOldDays: 14 } } });
  const slackWith = (reactions: SlackMessage["reactions"] = []) => {
    const posts: string[] = [];
    const removed: string[] = [];
    const s = {
      message: async () => ({ ts: "100.1", reactions }),
      replies: async () => [{ ts: "100.1", user: "BOT", text: "root" }],
      post: async (c: string) => (posts.push(c), "300.1"),
      upload: async () => {},
      remove: async (c: string, ts: string) => { removed.push(`${c}/${ts}`); },
      removeThread: async (c: string, ts: string) => { removed.push(`${c}/${ts}`); },
    } as unknown as Slack;
    return { s, posts, removed };
  };
  it("moves a review older than moveOldDays to the old channel, keeps fresh ones", async () => {
    const { cfg: c0, store } = setup();
    const cfg = withOld(c0);
    const f = slackWith();
    const posted = Date.parse(store.get("g:a:1")!.history.find((h) => h.state === "posted")!.at);
    expect(await moveOldStep(cfg, store, f.s, new Date(posted + 13 * 86_400_000))).toBe(0);
    expect(await moveOldStep(cfg, store, f.s, new Date(posted + 15 * 86_400_000))).toBe(1);
    expect(f.posts).toEqual(["C0OLD"]);
    expect(f.removed).toEqual(["C0APP/100.1"]);
    expect(store.get("g:a:1")!.slack).toEqual({ channel: "C0OLD", ts: "300.1" });
    expect(store.get("g:a:1")!.state).toBe("posted");
    expect(await moveOldStep(cfg, store, f.s, new Date(posted + 30 * 86_400_000))).toBe(0); // already there
  });
  it("leaves a review she reacted to, and does nothing without the old channel", async () => {
    const { cfg: c0, store } = setup();
    const posted = Date.parse(store.get("g:a:1")!.history.find((h) => h.state === "posted")!.at);
    const later = new Date(posted + 20 * 86_400_000);
    expect(await moveOldStep(withOld(c0), store, slackWith([{ name: "eyes", users: [ME], count: 1 }]).s, later)).toBe(0);
    expect(await moveOldStep(c0, store, slackWith().s, later)).toBe(0);
  });
});

describe("fit check of waiting reviews", () => {
  const llm = (answer: string) => ({ name: "fake", usage: { calls: 0, inputTokens: 0, outputTokens: 0 }, prompts: [] as string[], async text(p: string) { this.prompts.push(p); return answer; } });
  const slackWith = (reactions: SlackMessage["reactions"] = []) => {
    const removed: string[] = [];
    const s = {
      message: async () => ({ ts: "100.1", reactions }),
      replies: async () => [{ ts: "100.1", user: "BOT", text: "root" }],
      removeThread: async (c: string, ts: string) => { removed.push(`${c}/${ts}`); },
    } as unknown as Slack;
    return { s, removed };
  };
  const withResume = (c: ReturnType<typeof setup>["cfg"]) => (copyFileSync(join(root, "profile/base_resume.txt"), join(c.profileDir, "base_resume.txt")), c);
  // the posting needs real text: one with almost none is not judged (kept, marked thin)
  const setupLong = () => {
    const x = setup();
    const r = x.store.get("g:a:1")!;
    r.description = "We test self-driving vehicles on public roads and need a hands-on systems test engineer. ".repeat(5);
    x.store.save(r);
    return x;
  };
  it("deletes a waiting review that does not fit, once, and keeps the verdict", async () => {
    const { cfg, store } = setupLong();
    const f = slackWith();
    const m = llm('{"verdicts":[{"id":"g:a:1","fit":false,"why":"self-driving vehicle testing"}]}');
    expect(await fitReviewStep(withResume(cfg), store, f.s, m)).toEqual({ judged: 1, closed: 1 });
    expect(f.removed).toEqual(["C0APP/100.1"]);
    const r = store.get("g:a:1")!;
    expect(r.state).toBe("skipped");
    expect(r.fit?.ok).toBe(false);
    expect(r.history.at(-1)?.note).toMatch(/does not fit your background/);
    expect(await fitReviewStep(cfg, store, f.s, m)).toEqual({ judged: 0, closed: 0 });
    expect(m.prompts).toHaveLength(2); // read twice, then never asked again
  });
  it("keeps a review that fits, one she reacted to, and everything when the call fails", async () => {
    const a = setupLong();
    expect(await fitReviewStep(withResume(a.cfg), a.store, slackWith().s, llm('{"verdicts":[{"id":"g:a:1","fit":true,"why":"web QA"}]}'))).toEqual({ judged: 1, closed: 0 });
    expect(a.store.get("g:a:1")!.state).toBe("posted");
    const b = setupLong();
    const f = slackWith([{ name: "eyes", users: [ME], count: 1 }]);
    expect(await fitReviewStep(withResume(b.cfg), b.store, f.s, llm('{"verdicts":[{"id":"g:a:1","fit":false,"why":"x"}]}'))).toEqual({ judged: 1, closed: 0 });
    expect(f.removed).toEqual([]);
    const c = setupLong();
    expect(await fitReviewStep(withResume(c.cfg), c.store, slackWith().s, llm("no json"))).toEqual({ judged: 0, closed: 0 });
    expect(c.store.get("g:a:1")!.fit).toBeUndefined();
  });
});
