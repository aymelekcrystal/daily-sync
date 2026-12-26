import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { root } from "./helpers.js";

// the extension's background file, run against a stand-in for Chrome
function load(jobs: object[], sweep: string | object = "", net = { putFails: false }, autoOn = true) {
  const mem = { local: {} as Record<string, unknown>, session: {} as Record<string, unknown> };
  const area = (s: Record<string, unknown>) => ({
    get: async (k: string | string[]) => Object.fromEntries((Array.isArray(k) ? k : [k]).filter((x) => x in s).map((x) => [x, structuredClone(s[x])])),
    set: async (o: Record<string, unknown>) => { Object.assign(s, structuredClone(o)); },
    remove: async (k: string) => { delete s[k]; },
  });
  mem.local.token = "t";
  const opened: { id: number; url: string }[] = [];
  const closed: number[] = [];
  const ev = () => ({ addListener() {} });
  const chrome = {
    storage: { local: area(mem.local), session: area(mem.session) },
    windows: { create: async ({ url }: { url: string }) => { const id = opened.length + 1; opened.push({ id, url }); return { tabs: [{ id }] }; } },
    tabs: { get: async (id: number) => ((globalThis as unknown as { __gone?: boolean }).__gone ? Promise.reject(new Error("no tab")) : { id }), create: async () => ({ id: 99 }), remove: async (id: number) => { closed.push(id); }, onRemoved: ev(), onUpdated: ev() },
    runtime: { onInstalled: ev(), onStartup: ev(), onMessage: ev(), getManifest: () => ({ version: "0" }), getURL: (f: string) => "ext://" + f },
    alarms: { create() {}, onAlarm: ev() },
    action: { onClicked: ev(), setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
  };
  const fetch = async (u: string, o?: { method?: string }) => u.startsWith("ext://")
    ? { ok: u.endsWith("sweep.json") && !!sweep, json: async () => (typeof sweep === "string" ? { id: sweep } : sweep) }
    : (o?.method === "PUT" && net.putFails) ? { ok: false, status: 409, json: async () => ({}), text: async () => "conflict" }
    : { ok: true, json: async () => (u.includes("queue.json") ? { autoOn, jobs } : {}) };
  const ctx = vm.createContext({ chrome, fetch, URL, Date, Promise, setTimeout, btoa, unescape, encodeURIComponent, console, structuredClone });
  vm.runInContext(readFileSync(join(root, "extension/background.js"), "utf8") + "\nglobalThis.t = { autoTick, autoReport, handle };", ctx);
  return { t: (ctx as { t: { autoTick(): Promise<void>; autoReport(m: object, s: object): Promise<void>; handle(m: object, s: object): Promise<{ ok: boolean; data?: unknown }> } }).t, opened, closed, mem, net };
}

const j = (id: string, host: string, auto = true) => ({ id, auto, go: `https://${host}/apply/${id}#ds=${id}` });

describe("automatic sending: several at once", () => {
  it("opens up to four, one per site, and never the same posting twice", async () => {
    const { t, opened } = load([j("a1", "jobs.ashbyhq.com"), j("a2", "jobs.ashbyhq.com"), j("w1", "apply.workable.com"), j("n", "x.com", false), j("g1", "boards.greenhouse.io"), j("g2", "job-boards.greenhouse.io"), j("l1", "jobs.lever.co"), j("b1", "acme.bamboohr.com")]);
    await t.autoTick();
    expect(opened.map((o) => /ds=(\w+)/.exec(o.url)![1])).toEqual(["a1", "w1", "g1", "l1"]);
    expect(opened[0]!.url).toMatch(/&send=1&auto=1$/);
    await t.autoTick();
    expect(opened).toHaveLength(4);
  });

  it("a finished one frees its place and its site for the next", async () => {
    const { t, opened, closed, mem } = load([j("a1", "jobs.ashbyhq.com"), j("a2", "jobs.ashbyhq.com"), j("w1", "apply.workable.com")]);
    await t.autoTick();
    expect(opened).toHaveLength(2);
    await t.autoReport({ type: "auto:done", sent: true }, { tab: { id: 1 } });
    expect(closed).toEqual([1]);
    await t.autoTick();
    expect(opened.map((o) => /ds=(\w+)/.exec(o.url)![1])).toEqual(["a1", "w1", "a2"]);
    expect((mem.local.autoLog as { id: string; text: string }[])[0]).toMatchObject({ id: "a1", text: "sent" });
  });

  it("Submit pressed without a confirmation: the tab stays open for her", async () => {
    const { t, closed, mem } = load([j("w1", "apply.workable.com")]);
    await t.autoTick();
    await t.autoReport({ type: "auto:clicked" }, { tab: { id: 1 } });
    const tabs = mem.local.autoTabs as Record<string, { at: number }>;
    tabs["1"]!.at = Date.now() - 6 * 60 * 1000;
    await t.autoTick();
    expect(closed).toEqual([]);
    expect(mem.local.autoTabs).toEqual({});
  });

  it("try every waiting one: each opens once, Submit only where the helper allows it, the rest is only read", async () => {
    const jobs = [{ ...j("a1", "jobs.ashbyhq.com", false), full: true }, { ...j("w1", "apply.workable.com", false), company: "Acme", title: "QA" }, j("g1", "boards.greenhouse.io")];
    const { t, opened, closed, mem } = load(jobs, "round-1");
    await t.autoTick();
    expect(opened.map((o) => o.url.replace(/^.*ds=/, ""))).toEqual(["a1&send=1&auto=1", "w1&auto=1&probe=1", "g1&send=1&auto=1"]);
    await t.autoReport({ type: "auto:done", sent: false, why: "this site needs an account first | 2 required box(es) empty: Degree; City" }, { tab: { id: 2 } });
    await t.autoReport({ type: "auto:done", sent: true }, { tab: { id: 1 } });
    expect(closed.sort()).toEqual([1, 2]);
    expect(mem.local.needs).toMatchObject({ w1: { company: "Acme", title: "QA", why: expect.stringContaining("Degree") } });
    await t.autoReport({ type: "auto:done", sent: true }, { tab: { id: 3 } });
    await t.autoTick();
    expect(opened).toHaveLength(3); // nothing opens twice in the same round
    expect(Object.keys((mem.local.sweep as { done: object }).done).sort()).toEqual(["a1", "g1", "w1"]);
  });

  it("a round in small steps: only the named postings, only so many sends, and nothing by itself while sending is held", async () => {
    const jobs = [j("a1", "jobs.ashbyhq.com"), j("w1", "apply.workable.com"), j("g1", "boards.greenhouse.io"), j("l1", "jobs.lever.co")];
    const held = load(jobs, "", { putFails: false }, false);
    await held.t.autoTick();
    expect(held.opened).toHaveLength(0);
    const look = load(jobs, { id: "s1", ids: ["a1", "g1"], probe: true }, { putFails: false }, false);
    await look.t.autoTick();
    expect(look.opened.map((o) => o.url.replace(/^.*ds=/, ""))).toEqual(["a1&auto=1&probe=1", "g1&auto=1&probe=1"]);
    const few = load(jobs, { id: "s2", limit: 2 }, { putFails: false }, false);
    await few.t.autoTick();
    await few.t.autoReport({ type: "auto:done", sent: true }, { tab: { id: 1 } });
    await few.t.autoTick();
    expect(few.opened.map((o) => o.url.replace(/^.*ds=/, ""))).toEqual(["a1&send=1&auto=1", "w1&send=1&auto=1"]);
  });

  it("the stop a page raised holds every send until a new round id is written", async () => {
    const jobs = [j("a1", "jobs.ashbyhq.com"), j("w1", "apply.workable.com")];
    const { t, opened, mem } = load(jobs, "s2");
    mem.local["u:halt"] = { id: "x1", why: "1 box(es) hold something else than her answer", at: "2026-12-25T23:00:00Z" };
    await t.autoTick();
    expect(opened).toHaveLength(0);
    expect((mem.local["u:halt"] as { sid: string }).sid).toBe("s2");
    const next = load(jobs, "s3");
    next.mem.local["u:halt"] = { id: "x1", why: "w", at: "t", sid: "s2" };
    await next.t.autoTick();
    expect(next.opened).toHaveLength(2);
    expect(next.mem.local["u:halt"]).toBeUndefined();
  });

  it("review 2026-12-25: a pressed posting is never opened, a round holds the standing sender, a lost sweep.json lifts no stop", async () => {
    const pressed = load([{ ...j("a1", "jobs.ashbyhq.com"), pressed: true }, j("w1", "apply.workable.com")]);
    await pressed.t.autoTick();
    expect(pressed.opened.map((o) => /ds=(\w+)/.exec(o.url)![1])).toEqual(["w1"]);
    const round = load([j("a1", "jobs.ashbyhq.com"), j("w1", "apply.workable.com")], { id: "s1", ids: ["a1"], probe: true });
    await round.t.autoTick();
    await round.t.autoReport({ type: "auto:done", sent: false, why: "x" }, { tab: { id: 1 } });
    await round.t.autoTick();
    expect(round.opened.map((o) => o.url.replace(/^.*ds=/, ""))).toEqual(["a1&auto=1&probe=1"]);
    const stop = load([j("a1", "jobs.ashbyhq.com")], "");
    stop.mem.local["u:halt"] = { id: "x", why: "w", at: "t", sid: "s1" };
    await stop.t.autoTick();
    expect(stop.opened).toHaveLength(0);
    expect(stop.mem.local["u:halt"]).toBeTruthy();
  });

  it("review 2026-12-25: after the press a 'not sent' from the following page is no result", async () => {
    const { t, closed, mem } = load([j("a1", "jobs.ashbyhq.com")]);
    await t.autoTick();
    await t.autoReport({ type: "auto:clicked" }, { tab: { id: 1 } });
    await t.autoReport({ type: "auto:done", sent: false, why: "the form did not open on this page" }, { tab: { id: 1 } });
    expect(closed).toEqual([]);
    expect(Object.keys(mem.local.autoTabs as object)).toEqual(["1"]);
  });

  it("try every waiting one never presses Submit again where it was pressed before", async () => {
    const { t, opened, mem } = load([{ ...j("a1", "jobs.ashbyhq.com", false), full: true }], "round-1");
    mem.local["u:sent:a1"] = "2026-12-24T21:00:00Z";
    await t.autoTick();
    expect(opened).toHaveLength(0);
  });

  it("a send she confirmed herself stops the automatic sender for that posting (2026-12-24 audit)", async () => {
    const { t, opened, mem } = load([j("a1", "jobs.ashbyhq.com")]);
    await t.handle({ type: "inbox", body: { job: "a1", sent: true, auto: false, answers: [] } }, { tab: { id: 7 } });
    expect(mem.local["u:sent:a1"]).toBeTruthy();
    await t.autoTick();
    expect(opened).toEqual([]);
  });

  it("only one of two pages of a posting may press Submit", async () => {
    const { t } = load([]);
    const [a, b] = await Promise.all([t.handle({ type: "claim", id: "x1" }, {}), t.handle({ type: "claim", id: "x1" }, {})]);
    expect([(a.data as { granted: boolean }).granted, (b.data as { granted: boolean }).granted].sort()).toEqual([false, true]);
  });

  it("a confirmed send whose write fails is kept and written at the next tick", async () => {
    const { t, mem, net } = load([], "", { putFails: true });
    const r = await t.handle({ type: "inbox", body: { job: "g9", sent: true, auto: true, answers: [] } }, { tab: { id: 3 } });
    expect(r).toMatchObject({ ok: true, data: "queued" });
    expect(mem.local.outbox).toHaveLength(1);
    net.putFails = false;
    await t.autoTick();
    expect(mem.local.outbox).toEqual([]);
  }, 40000);

  it("a window that is gone frees its place and is written down", async () => {
    const { t, mem } = load([j("a1", "jobs.ashbyhq.com")]);
    await t.autoTick();
    expect(Object.keys(mem.local.autoTabs as object)).toEqual(["1"]);
    (globalThis as unknown as { __gone?: boolean }).__gone = true;
    await t.autoTick();
    delete (globalThis as unknown as { __gone?: boolean }).__gone;
    expect(mem.local.autoTabs).toEqual({});
    expect((mem.local.autoLog as { text: string }[])[0]!.text).toBe("the window was closed before a result");
  });

  it("a new tab knows the posting of the tab that opened it, a tab with no such past knows none", async () => {
    const { t } = load([]);
    await t.handle({ type: "tabjob", id: "indeed:1\n\nf" }, { tab: { id: 5 } });
    await t.handle({ type: "tabjob", id: "" }, { tab: { id: 5 } });
    expect(await t.handle({ type: "from?" }, { tab: { id: 6, openerTabId: 5 } })).toMatchObject({ data: "indeed:1" });
    expect(await t.handle({ type: "from?" }, { tab: { id: 7, openerTabId: 1 } })).toMatchObject({ data: null });
  });
});
