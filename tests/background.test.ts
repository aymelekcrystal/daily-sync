import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { root } from "./helpers.js";

// the extension's background file, run against a stand-in for Chrome
function load(jobs: object[], sweep = "") {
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
    tabs: { create: async () => ({ id: 99 }), remove: async (id: number) => { closed.push(id); }, onRemoved: ev(), onUpdated: ev() },
    runtime: { onInstalled: ev(), onStartup: ev(), onMessage: ev(), getManifest: () => ({ version: "0" }), getURL: (f: string) => "ext://" + f },
    alarms: { create() {}, onAlarm: ev() },
    action: { onClicked: ev(), setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
  };
  const fetch = async (u: string) => u.startsWith("ext://")
    ? { ok: u.endsWith("sweep.json") && !!sweep, json: async () => ({ id: sweep }) }
    : { ok: true, json: async () => (u.includes("queue.json") ? { autoOn: true, jobs } : {}) };
  const ctx = vm.createContext({ chrome, fetch, URL, Date, Promise, setTimeout, btoa, unescape, encodeURIComponent, console, structuredClone });
  vm.runInContext(readFileSync(join(root, "extension/background.js"), "utf8") + "\nglobalThis.t = { autoTick, autoReport };", ctx);
  return { t: (ctx as { t: { autoTick(): Promise<void>; autoReport(m: object, s: object): Promise<void> } }).t, opened, closed, mem };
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
    const tabs = mem.session.autoTabs as Record<string, { at: number }>;
    tabs["1"]!.at = Date.now() - 6 * 60 * 1000;
    await t.autoTick();
    expect(closed).toEqual([]);
    expect(mem.session.autoTabs).toEqual({});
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

  it("try every waiting one never presses Submit again where it was pressed before", async () => {
    const { t, opened, mem } = load([{ ...j("a1", "jobs.ashbyhq.com", false), full: true }], "round-1");
    mem.local["u:sent:a1"] = "2026-12-24T21:00:00Z";
    await t.autoTick();
    expect(opened).toHaveLength(0);
  });
});
