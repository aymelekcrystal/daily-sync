import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { root } from "./helpers.js";

// "One by one" in the extension's background file, against a stand-in for Chrome (as in background.test.ts)
function load(jobs: object[], needs: Record<string, object> = {}) {
  const mem: Record<string, unknown> = { token: "t", needs };
  const area = (s: Record<string, unknown>) => ({
    get: async (k: string | string[]) => Object.fromEntries((Array.isArray(k) ? k : [k]).filter((x) => x in s).map((x) => [x, structuredClone(s[x])])),
    set: async (o: Record<string, unknown>) => { Object.assign(s, structuredClone(o)); },
    remove: async (k: string) => { delete s[k]; },
  });
  const tabs: { id: number; url: string }[] = [];
  const ev = () => ({ addListener() {} });
  const chrome = {
    storage: { local: area(mem), session: area({}) },
    windows: { create: async () => ({ tabs: [{ id: 50 }] }) },
    tabs: {
      create: async ({ url }: { url: string }) => { tabs.push({ id: 7, url }); return { id: 7 }; },
      update: async (id: number, { url }: { url: string }) => { tabs.push({ id, url }); return { id }; },
      remove: async () => {}, onRemoved: ev(), onUpdated: ev(),
    },
    runtime: { onInstalled: ev(), onStartup: ev(), onMessage: ev(), getManifest: () => ({ version: "0" }), getURL: (f: string) => "ext://" + f },
    alarms: { create() {}, onAlarm: ev() },
    action: { onClicked: ev(), setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
  };
  const fetch = async (u: string) => u.startsWith("ext://") ? { ok: false, json: async () => ({}) } : { ok: true, json: async () => (u.includes("queue.json") ? { autoOn: false, jobs } : {}) };
  const fast = (fn: () => void) => setTimeout(fn, 0);
  const ctx = vm.createContext({ chrome, fetch, URL, Date, Promise, setTimeout: fast, btoa, unescape, encodeURIComponent, console, structuredClone });
  vm.runInContext(readFileSync(join(root, "extension/background.js"), "utf8") + "\nglobalThis.t = { lineup, lineupSent };", ctx);
  return { t: (ctx as { t: { lineup(a: string): Promise<{ left: number; company?: string }>; lineupSent(tab: number, job: string): Promise<void> } }).t, tabs, mem };
}

const j = (id: string, o: object = {}) => ({ id, company: id.toUpperCase(), title: "QA", go: `https://x.com/${id}#ds=${id}`, ...o });

describe("one by one: what is left for her, in one visible tab", () => {
  it("opens the least work first, then the next after a confirmed send; Submit is always her own press", async () => {
    const jobs = [j("zoho", { manual: "the form asks for the code in a picture" }), j("wd", { manual: "this site needs an account first", chrome: true }), j("gh", { full: true }), j("ok", {})];
    const { t, tabs, mem } = load(jobs, { gh: { why: "1 required box(es) empty: Notice period" }, zoho: { why: "the form asks for the code in a picture | 1 required box(es) empty: CAPTCHA" } });
    const first = await t.lineup("start");
    expect(first).toMatchObject({ company: "GH", left: 2 }); // gh (shortest reason), zoho, then wd (never tried)
    expect(tabs[0]!.url).toBe("https://x.com/gh#ds=gh"); // filled; Submit is her own press (review 7)
    await t.lineupSent(7, "other"); // a report about another posting changes nothing
    expect(tabs).toHaveLength(1);
    await t.lineupSent(7, "gh");
    expect(tabs[1]).toEqual({ id: 7, url: "https://x.com/zoho#ds=zoho" }); // picture code: filled, she types it and sends
    await t.lineupSent(7, "gh"); // the thank-you page reporting the same send again does not skip one
    expect(tabs).toHaveLength(2);
    const next = await t.lineup("next");
    expect(next).toMatchObject({ company: "WD", left: 0 });
    expect(tabs[2]!.url).toBe("https://x.com/wd#ds=wd");
    expect((await t.lineup("next")).left).toBe(0);
    expect(mem.lineup).toBeNull();
  });

  it("never opens one whose Submit was already pressed", async () => {
    const { t, tabs, mem } = load([j("a", { manual: "this site needs an account first" }), j("b", { manual: "this site needs an account first" })]);
    mem["u:sent:a"] = "2026-12-24T22:00:00Z";
    expect(await t.lineup("start")).toMatchObject({ company: "B", left: 0 });
    expect(tabs.map((x) => x.url)).toEqual(["https://x.com/b#ds=b"]);
  });
});
