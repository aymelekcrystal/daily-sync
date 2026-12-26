// Daily Sync extension, background: the only part that talks to GitHub (private repo, her own token).
const DEF_REPO = "aymelekcrystal/daily-sync";
let cache = { at: 0, data: null };

async function cfg() {
  const c = await chrome.storage.local.get(["token", "repo"]);
  return { token: (c.token || "").trim(), repo: (c.repo || DEF_REPO).trim() };
}

async function gh(path, opts = {}, raw = false) {
  const { token, repo } = await cfg();
  if (!token) throw new Error("no token: open the extension options");
  const r = await fetch(`https://api.github.com/repos/${repo}/${path}`, {
    ...opts,
    headers: { Authorization: `Bearer ${token}`, Accept: raw ? "application/vnd.github.raw" : "application/vnd.github+json", ...(opts.headers || {}) },
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`GitHub ${r.status} for ${path.split("?")[0]}`);
  return raw ? r : r.json();
}

async function queue(force) {
  if (!force && cache.data && Date.now() - cache.at < 90_000) return cache.data;
  const r = await gh("contents/profile/state/queue.json?ref=main", {}, true);
  const data = await r.json();
  // her fact sheet kept only on her computer (facts.json beside these files, never in the repo): the page code's
  // answer rules read it from ctx.answers.facts like the cloud reads answers.yaml "facts"
  const facts = await localFacts();
  if (facts && data.ctx && data.ctx.answers && !data.ctx.answers.facts) data.ctx.answers = { ...data.ctx.answers, facts };
  cache = { at: Date.now(), data };
  return cache.data;
}

async function localFacts() {
  try {
    const r = await fetch(chrome.runtime.getURL("facts.json"), { cache: "no-store" });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

function b64(buf) {
  let s = "";
  const a = new Uint8Array(buf);
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
  return btoa(s);
}

async function file(path) {
  const r = await gh(`contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=main`, {}, true);
  return b64(await r.arrayBuffer());
}

// A confirmed send whose write to GitHub fails (network, conflict) is kept here and written at the next tick: the
// application went out, so its record must not depend on one request.
// One at a time, and what was written is taken out one by one: a send queued while a flush was running was
// overwritten by the flush's own list and lost (review 2026-12-25).
let outLock = Promise.resolve();
const outLocked = (fn) => (outLock = outLock.then(fn, fn));
const outKey = (m) => `${m.job}|${m.submittedAt}`;
async function outboxFlush() {
  const { outbox = [] } = await chrome.storage.local.get("outbox");
  for (const m of outbox) {
    let ok = false;
    try { await inbox(m); ok = true; } catch { /* stays for the next tick */ }
    if (ok) await outLocked(async () => { const cur = (await chrome.storage.local.get("outbox")).outbox || []; await chrome.storage.local.set({ outbox: cur.filter((x) => outKey(x) !== outKey(m)) }); });
  }
}
async function inboxSafe(msg) {
  try { return await inbox(msg); } catch (e) {
    if (!msg || !msg.sent) throw e;
    await outLocked(async () => { const { outbox = [] } = await chrome.storage.local.get("outbox"); outbox.push(msg); await chrome.storage.local.set({ outbox: outbox.slice(-200) }); });
    return "queued";
  }
}
// a send was confirmed (by the page, whoever pressed): Submit is never pressed for this posting again
async function markSent(id, tabId) {
  const k = "u:sent:" + id;
  const cur = await chrome.storage.local.get([k, "autoTried", "leftTabs"]);
  const autoTried = cur.autoTried || {};
  autoTried[id] = Date.now();
  const set = { autoTried };
  if (!cur[k]) set[k] = new Date().toISOString();
  const leftTabs = cur.leftTabs || {};
  // a window left open after "no confirmation seen" that confirmed later (she solved the check): close it now
  if (tabId != null && leftTabs[tabId] === id) { delete leftTabs[tabId]; set.leftTabs = leftTabs; await chrome.tabs.remove(tabId).catch(() => {}); }
  await chrome.storage.local.set(set);
  await needsSet(id, null).catch(() => {});
}
// test-and-set in one step (through the same queue as the ticks): of two pages of one posting only one may press
// (pk: the posting itself, its site + code: one posting stored under two ids, an Indeed copy beside the company's own,
// still gets one press)
const claim = (id, tabId, auto, pk) => locked(async () => {
  const k = "u:sent:" + id, kp = pk ? "u:sentp:" + String(pk).slice(0, 200) : "";
  const got = await chrome.storage.local.get(kp ? [k, kp] : [k]);
  if (got[k]) return { granted: false, at: got[k] };
  if (kp && got[kp]) return { granted: false, at: got[kp], twin: true };
  // an automatic tab that the clean-up has just given up (5-minute limit) gets no claim: a mark without a press would
  // keep the posting from ever being tried again. A tab that gets the claim is given fresh time for its press.
  if (auto && tabId != null) {
    const { autoTabs = {} } = await chrome.storage.local.get("autoTabs");
    if (!autoTabs[tabId]) return { granted: false, gone: true };
    autoTabs[tabId] = { ...autoTabs[tabId], at: Date.now() };
    await chrome.storage.local.set({ autoTabs });
  }
  const now = new Date().toISOString();
  await chrome.storage.local.set(kp ? { [k]: now, [kp]: now } : { [k]: now });
  return { granted: true };
});
async function pressNote(id) {
  const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${String(id).replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 60)}.json`;
  const content = btoa(unescape(encodeURIComponent(JSON.stringify({ at: new Date().toISOString(), job: id, text: "Submit pressed" }, null, 1) + "\n")));
  await gh(`contents/profile/state/autolog/${name}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: `extension: pressed ${id}`, content, branch: "main" }) });
}

async function inbox(msg) {
  const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${(msg.job || "page").replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 80)}.json`;
  const content = btoa(unescape(encodeURIComponent(JSON.stringify(msg, null, 1))));
  // only a real send starts the helper at once; answers saved while typing wait for its next run (saves Actions minutes)
  // (automatic sends wait for the next run too: one run per send would use up the month's free minutes)
  await gh(`contents/profile/state/inbox/${msg.sent && !msg.auto ? "" : "answers/"}${name}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: `extension: ${msg.sent ? "sent" : "answers"} ${msg.job || ""}`.trim(), content, branch: "main" }) });
  // answers she typed are usable at once, before the next run merges them
  if (cache.data) for (const a of msg.answers || []) cache.data.bank[a.key] = a.value;
  return true;
}

// ---- self-update: the page code (read.js + content.js) comes from the repo, so fixes need nothing from her ----
// Chrome runs code strings only through the userScripts API ("Allow User Scripts" on the extension's details page).
// Without it the copy shipped in this folder runs instead.
const PAGE_FILES = ["extension/read.js", "extension/content.js"];

function userScriptsOn() {
  try { chrome.userScripts.getScripts(); return true; } catch { return false; }
}

async function bundled() {
  const parts = [];
  for (const f of ["read.js", "content.js"]) parts.push(await (await fetch(chrome.runtime.getURL(f))).text());
  return parts.join("\n;\n");
}

async function latest() {
  const parts = [];
  for (const f of PAGE_FILES) parts.push(await (await gh(`contents/${f}?ref=main`, {}, true)).text());
  return parts.join("\n;\n");
}

async function install() {
  if (userScriptsOn()) {
    let code = null;
    try { code = await latest(); } catch { code = (await chrome.storage.local.get("pageCode")).pageCode || null; }
    if (!code) code = await bundled();
    const have = (await chrome.storage.local.get("pageCode")).pageCode;
    const reg = await chrome.userScripts.getScripts({ ids: ["ds"] });
    if (code !== have || !reg.length) {
      await chrome.userScripts.configureWorld({ messaging: true });
      if (reg.length) await chrome.userScripts.unregister({ ids: ["ds"] });
      await chrome.userScripts.register([{ id: "ds", matches: ["<all_urls>"], js: [{ code }], allFrames: true, runAt: "document_idle", world: "USER_SCRIPT" }]);
      await chrome.storage.local.set({ pageCode: code, pageAt: new Date().toISOString() });
    }
    const local = await chrome.scripting.getRegisteredContentScripts({ ids: ["ds-local"] });
    if (local.length) await chrome.scripting.unregisterContentScripts({ ids: ["ds-local"] });
    return { mode: "auto", at: (await chrome.storage.local.get("pageAt")).pageAt };
  }
  const local = await chrome.scripting.getRegisteredContentScripts({ ids: ["ds-local"] });
  if (!local.length) await chrome.scripting.registerContentScripts([{ id: "ds-local", matches: ["<all_urls>"], js: ["read.js", "content.js"], allFrames: true, runAt: "document_idle" }]);
  return { mode: "local" };
}

// files on disk newer than what runs (written there for her): reload by itself, no click needed
async function diskNewer() {
  try {
    const disk = await (await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" })).json();
    if (!disk.version || disk.version === chrome.runtime.getManifest().version) return;
    // never in the middle of a send: a reload cuts the open windows off from this code (their result would be lost)
    // (nor while a press waits for its confirmation, a tab is left open for her, or she goes through them one by one)
    const { autoTabs = {}, leftTabs = {}, lineup = null } = await chrome.storage.local.get(["autoTabs", "leftTabs", "lineup"]);
    const ses = await chrome.storage.session.get(null).catch(() => ({}));
    const pending = Object.entries(ses).some(([k, v]) => k.startsWith("pend") && v && Date.now() - (v.at || 0) < 5 * 60 * 1000);
    const lining = !!lineup && Date.now() - (lineup.at || 0) < 30 * 60 * 1000;
    // (nor while a tab she sent with her own Gönder is filling, or a press was granted a moment ago)
    // (a note left by a tab that is gone does not count, and is taken away)
    let sending = false;
    for (const [k, v] of Object.entries(ses)) {
      if (!/^tab\d+$/.test(k) || String(v || "").split("\n")[1] !== "1") continue;
      const alive = await chrome.tabs.get(Number(k.slice(3))).then(() => true).catch(() => false);
      if (alive) sending = true; else await chrome.storage.session.remove(k).catch(() => {});
    }
    const { lastClaim = 0 } = await chrome.storage.local.get("lastClaim");
    const pressed = Date.now() - lastClaim < 5 * 60 * 1000;
    if (!Object.keys(autoTabs).length && !Object.keys(leftTabs).length && !pending && !lining && !sending && !pressed) chrome.runtime.reload();
  } catch { /* keep running */ }
}

// ---- automatic sending: off until she switches it on in the options ----
// Applications the helper marked as complete (queue.json "auto") open with send=1; the page code fills each one,
// presses Submit only when every required box is filled, and reports back. Each job is tried once in 3 days. Robot checks are never solved: such a tab is left open for her.
const AUTO_TAB_MS = 5 * 60 * 1000;
const AUTO_RETRY_MS = 3 * 24 * 3600 * 1000;

async function autoNote(id, text) {
  const { autoLog = [] } = await chrome.storage.local.get("autoLog");
  autoLog.unshift({ at: new Date().toISOString(), id, text });
  await chrome.storage.local.set({ autoLog: autoLog.slice(0, 30) });
  // an application that did not go is also written to the helper's files (no run starts for it), so the reason can
  // be read and fixed without asking her to open the options page
  if (text !== "sent") {
    const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${String(id).replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 60)}.json`;
    const content = btoa(unescape(encodeURIComponent(JSON.stringify({ at: new Date().toISOString(), job: id, text }, null, 1) + "\n")));
    await gh(`contents/profile/state/autolog/${name}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: `extension: not sent ${id}`, content, branch: "main" }) }).catch(() => {});
  }
}

// several at once, each on a different site (one site never gets two forms at the same moment), so a waiting list
// empties in minutes instead of hours; a posting is never opened twice (autoTried, and "sent:<id>" in the page code)
const AUTO_MAX = 4;
const PROBE_TAB_MS = 90 * 1000;
const hostOf = (u) => { try { return new URL(u).host.split(".").slice(-2).join("."); } catch { return ""; } };
let autoLock = Promise.resolve();
const locked = (fn) => (autoLock = autoLock.then(fn, fn));

// "Try every waiting one" (her ask, 2026-12-24): a file sweep.json beside these files ({"id": "..."}; written to her
// disk for her, like facts.json) starts one round over the whole waiting list. Each posting opens once: where the
// helper allows a send ("full") Submit is pressed if her answers fill every required box; every other page is only
// filled and read ("probe"), and its tab is closed. What is left for her goes to the "needs you" list.
// The file may also say how far a round goes, so that sending can be widened in small checked steps:
//   ids   only these postings        limit  open at most this many for sending        probe  fill and read only
async function sweepFile() {
  try {
    const r = await fetch(chrome.runtime.getURL("sweep.json"), { cache: "no-store" });
    const j = r.ok ? await r.json() : {};
    return { id: String(j.id || ""), ids: Array.isArray(j.ids) ? j.ids.map(String) : null, limit: Number(j.limit) > 0 ? Number(j.limit) : 0, probe: !!j.probe };
  } catch { return { id: "", ids: null, limit: 0, probe: false }; }
}

// The stop: a page that found a box holding something else than her answer just before Submit, or a second press
// for one posting, writes "halt" (page code, store:set). Nothing more is opened or sent by itself while the round
// that was running is still the one in sweep.json; a new round id (written after the fault is fixed) lifts it.
async function halted(sid) {
  const { lastSid = "" } = await chrome.storage.local.get("lastSid");
  if (sid && sid !== lastSid) await chrome.storage.local.set({ lastSid: sid });
  const h = (await chrome.storage.local.get("u:halt"))["u:halt"];
  if (!h) return false;
  // bound to the round that was running: the id read now, or the last one seen when the file cannot be read this
  // moment (a stop bound to "" was lifted by the very same round at the next tick)
  if (h.sid === undefined) { h.sid = sid || lastSid; h.why = String(h.why || "").replace(/ = \u27e6[^\u27e7]*\u27e7/g, ""); await chrome.storage.local.set({ "u:halt": h }); await autoNote(h.id || "stop", "automatic sending stopped itself: " + String(h.why || "").slice(0, 300)).catch(() => {}); }
  // lifted only by a new round id that is really there: a missing or unreadable sweep.json lifts nothing
  if (sid && h.sid !== sid) { await chrome.storage.local.remove("u:halt"); return false; }
  try { await chrome.action.setBadgeBackgroundColor({ color: "#b00020" }); await chrome.action.setBadgeText({ text: "!" }); } catch { /* no badge */ }
  return true;
}

// ---- "needs you": what could not be finished, with the one thing left for her; a count on the toolbar icon ----
async function needsSet(id, entry) {
  const { needs = {} } = await chrome.storage.local.get("needs");
  if (entry) needs[id] = entry; else delete needs[id];
  await chrome.storage.local.set({ needs });
  const n = Object.keys(needs).length;
  try { await chrome.action.setBadgeBackgroundColor({ color: "#1f3a6b" }); await chrome.action.setBadgeText({ text: n ? String(n) : "" }); } catch { /* no badge */ }
}

// one at a time through the lock: two ticks side by side would open the same posting twice
const autoTick = () => locked(autoTickNow);
async function fillsPrune() {
  const all = await chrome.storage.local.get(null);
  const rows = Object.entries(all).filter(([k]) => k.startsWith("u:fill:")).sort((a, b) => String(b[1] && b[1].at).localeCompare(String(a[1] && a[1].at)));
  const old = rows.slice(300).map(([k]) => k);
  for (const k of old) await chrome.storage.local.remove(k);
}
// "needs you" entries of postings that left the queue, were pressed or were sent: off the list and the icon's count
async function needsPrune(q) {
  const { needs = {} } = await chrome.storage.local.get("needs");
  const ids = Object.keys(needs);
  if (!ids.length || !q || !Array.isArray(q.jobs) || !q.jobs.length) return;
  const byId = Object.fromEntries(q.jobs.map((j) => [j.id, j]));
  const sent = await chrome.storage.local.get(ids.map((id) => "u:sent:" + id));
  for (const id of ids) if (!byId[id] || byId[id].pressed || sent["u:sent:" + id]) await needsSet(id, null);
}
async function autoTickNow() {
  await outboxFlush().catch(() => {});
  if (Math.random() < 0.02) await fillsPrune().catch(() => {});
  const { autoTabs = {} } = await chrome.storage.local.get("autoTabs");
  for (const [tabId, cur] of Object.entries(autoTabs)) {
    // the window is gone (she closed it, or Chrome was restarted): its place is free and the try is written down
    const gone = chrome.tabs.get ? !(await chrome.tabs.get(Number(tabId)).catch(() => null)) : false;
    if (!gone && Date.now() - cur.at < (cur.probe && !cur.clicked ? PROBE_TAB_MS : AUTO_TAB_MS)) continue;
    // Submit was pressed but no confirmation came (robot check or an error on the page): that tab stays for her
    if (!cur.clicked && !gone) await chrome.tabs.remove(Number(tabId)).catch(() => {});
    if (cur.clicked && !gone) { const { leftTabs = {} } = await chrome.storage.local.get("leftTabs"); leftTabs[tabId] = cur.id; await chrome.storage.local.set({ leftTabs }); }
    const text = gone ? (cur.clicked ? "Submit pressed, no confirmation seen: the window was closed" : "the window was closed before a result") : cur.clicked ? "Submit pressed, no confirmation seen: the tab was left open for you" : cur.probe ? "the page gave no form to fill (it may be inside a frame or behind a sign-in)" : "no result in 5 minutes";
    await autoNote(cur.id, text);
    await needsSet(cur.id, { company: cur.company, title: cur.title, go: cur.go, why: text, at: new Date().toISOString() });
    delete autoTabs[tabId];
  }
  await chrome.storage.local.set({ autoTabs });
  if (Object.keys(autoTabs).length >= AUTO_MAX) return;
  const { auto, autoTried = {} } = await chrome.storage.local.get(["auto", "autoTried"]);
  let q;
  try { q = await queue(true); } catch { return; }
  await needsPrune(q).catch(() => {});
  const sw = await sweepFile();
  const sid = sw.id;
  if (await halted(sid)) return;
  // her checkbox, or switched on from the helper's settings (queue.json autoOn); a round in sweep.json runs without
  // either, so that sending can be held off (autoOn false) and still be tried in small steps
  // while a round is named in sweep.json only that round sends: its ids, limit and probe would otherwise be undone by
  // the standing sender one tick later
  const standing = (!!auto || !!q.autoOn) && !sid && !q.held;   // held (profile/state/hold.json): nothing is sent, her own switch included
  if (!standing && !sid) return;
  for (const k of Object.keys(autoTried)) if (Date.now() - autoTried[k] > AUTO_RETRY_MS) delete autoTried[k];
  let { sweep = { id: "", done: {} } } = await chrome.storage.local.get("sweep");
  if (sid && sweep.id !== sid) sweep = { id: sid, done: {}, sends: 0 };
  const busy = new Set(Object.values(autoTabs).map((t) => t.host));
  for (const job of q.jobs || []) {
    if (Object.keys(autoTabs).length >= AUTO_MAX) break;
    if (!job.go || job.pressed) continue; // pressed: the records show a press for it, here or in another Chrome
    const inSweep = !!sid && !sweep.done[job.id] && (!sw.ids || sw.ids.includes(job.id));
    if (!(standing && job.auto && !autoTried[job.id]) && !inSweep) continue;
    const send = !q.held && !(inSweep && sw.probe) && (!!job.auto || !!job.full || !!job.chrome); // chrome: left to her only because the cloud could not get in
    if (inSweep && send && sw.limit && (sweep.sends || 0) >= sw.limit) continue; // this step's share is used up
    const host = hostOf(job.go);
    if (busy.has(host)) continue;
    // Submit is pressed at most once per posting: not again after an earlier try or her own Gönder
    const pressed = !!autoTried[job.id] || !!(await chrome.storage.local.get("u:sent:" + job.id))["u:sent:" + job.id];
    if (inSweep) { sweep.done[job.id] = 1; await chrome.storage.local.set({ sweep }); }
    if (pressed) continue;
    if (send) { autoTried[job.id] = Date.now(); if (inSweep) sweep.sends = (sweep.sends || 0) + 1; await chrome.storage.local.set({ autoTried, sweep }); }
    const tabId = await autoOpen(job.go + (job.go.includes("#") ? "&" : "#") + (send ? "send=1&auto=1" : "auto=1&probe=1"), Object.keys(autoTabs).length);
    if (tabId == null) { // nothing opened: not a try
      if (send) { delete autoTried[job.id]; await chrome.storage.local.set({ autoTried }); }
      if (inSweep) { delete sweep.done[job.id]; if (send) sweep.sends = Math.max(0, (sweep.sends || 0) - 1); await chrome.storage.local.set({ sweep }); }
      break;
    }
    autoTabs[tabId] = { id: job.id, host, at: Date.now(), probe: !send, company: job.company, title: job.title, go: job.go };
    busy.add(host);
    await chrome.storage.local.set({ autoTabs });
  }
}

// The application opens in a window of its own that does not take the keyboard. A page in a hidden background tab
// loads slowly and some sites reset their boxes there (2026-12-14: name and email came back empty, or the page never
// confirmed); in its own window the page is on screen and behaves as when she presses Gönder herself. It also works
// while no Chrome window is open (Chrome keeps running in the background: manifest permission "background").
async function autoOpen(url, n = 0) {
  try {
    const w = await chrome.windows.create({ url, focused: false, type: "normal", width: 1100, height: 850, left: 40 + 60 * n, top: 40 + 40 * n });
    if (w && w.tabs && w.tabs[0]) return w.tabs[0].id;
  } catch { /* fall back to a tab */ }
  try { return (await chrome.tabs.create({ url, active: false })).id; } catch { return null; }
}

const autoReport = (msg, sender) => locked(() => autoReportNow(msg, sender));
async function autoReportNow(msg, sender) {
  const { autoTabs = {} } = await chrome.storage.local.get("autoTabs");
  const cur = sender.tab && autoTabs[sender.tab.id];
  if (!cur) return;
  if (msg.type === "auto:clicked") { autoTabs[sender.tab.id] = { ...cur, clicked: true, at: Date.now() }; await chrome.storage.local.set({ autoTabs }); return; }
  // after the press only "sent" is a result: a page that follows it and shows no form says nothing about the send
  if (cur.clicked && !msg.sent) return;
  delete autoTabs[sender.tab.id];
  await chrome.storage.local.set({ autoTabs });
  const text = msg.sent ? "sent" : `not sent: ${String(msg.why || "").slice(0, 300)}`;
  await autoNote(cur.id, text);
  await needsSet(cur.id, msg.sent ? null : { company: cur.company, title: cur.title, go: cur.go, why: String(msg.why || "").slice(0, 300), at: new Date().toISOString() });
  await chrome.tabs.remove(sender.tab.id).catch(() => {});
  autoTick().catch(() => {}); // a place is free: open the next one now
}

let installing = null;
const ensure = () => (installing ??= install().finally(() => { installing = null; }));
// after an update: what automatic sending did so far goes to the helper's files once (reasons of earlier tries)
async function autoLogUpload() {
  const { autoLog = [] } = await chrome.storage.local.get("autoLog");
  if (!autoLog.length) return;
  const content = btoa(unescape(encodeURIComponent(JSON.stringify(autoLog, null, 1) + "\n")));
  await gh(`contents/profile/state/autolog/${new Date().toISOString().replace(/[:.]/g, "-")}-log.json`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "extension: automatic sending log", content, branch: "main" }) });
}
chrome.runtime.onInstalled.addListener(() => { autoLogUpload().catch(() => {}); ensure().catch(() => {}); chrome.alarms.create("update", { periodInMinutes: 30 }); chrome.alarms.create("auto", { periodInMinutes: 1 }); });
async function startupClear() {
  const { autoTabs = {} } = await chrome.storage.local.get("autoTabs");
  for (const cur of Object.values(autoTabs)) {
    const text = cur.clicked ? "Submit pressed, no confirmation seen: Chrome was closed" : "Chrome was closed before a result";
    await autoNote(cur.id, text).catch(() => {});
    await needsSet(cur.id, { company: cur.company, title: cur.title, go: cur.go, why: text, at: new Date().toISOString() }).catch(() => {});
  }
  await chrome.storage.local.set({ autoTabs: {}, leftTabs: {} });
}
// after a restart Chrome numbers its tabs anew: an entry kept from before would point at one of her own tabs
chrome.runtime.onStartup.addListener(() => { locked(startupClear).catch(() => {}); ensure().catch(() => {}); chrome.alarms.create("auto", { periodInMinutes: 1 }); });
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "update") { diskNewer(); ensure().catch(() => {}); }
  if (a.name === "auto") autoTick().catch(() => {});
});

// ---- a code a site mailed to her (page code: codeAsk) ----
// Gmail's own feed of unread mail (sender, subject, first ~200 characters), read with the sign-in this Chrome already
// has: no password, nothing opened, changed or sent, and no mail text leaves this file. A page gets one thing only:
// the code, when the page is the site of the posting its tab is on, and the mail is from that site's system or that
// company. The code is never stored or logged.
const siteOf = (h) => { const p = String(h || "").toLowerCase().split("."); return p.slice(p.length > 2 && p.at(-1).length === 2 && p.at(-2).length <= 3 ? -3 : -2).join("."); };
// the application systems many companies share, and the names their mail comes from besides their own
const CODE_SYSTEMS = {
  "oraclecloud.com": ["oracle.com"], "adp.com": [], "icims.com": [], "smartrecruiters.com": [], "myworkdayjobs.com": ["myworkday.com", "workday.com"], "myworkdaysite.com": ["myworkday.com", "workday.com"],
  "taleo.net": ["oracle.com"], "successfactors.com": ["sap.com", "sapsf.com"], "ultipro.com": ["ukg.com"], "ukg.net": ["ukg.com", "ultipro.com"], "paylocity.com": [], "paycomonline.net": ["paycom.com"], "dayforcehcm.com": ["dayforce.com", "ceridian.com"],
  "avature.net": [], "phenompeople.com": ["phenom.com"], "eightfold.ai": [], "clearcompany.com": [], "ashbyhq.com": [], "lever.co": [], "workable.com": [], "jobvite.com": [], "bamboohr.com": [], "rippling.com": [], "csod.com": ["cornerstoneondemand.com"], "breezy.hr": [], "zohorecruit.com": ["zoho.com"],
};
const PLAIN = new Set("inc llc ltd corp corporation company group the and for of technologies technology solutions services systems international global holdings health healthcare careers career jobs job talent team university bank software data digital labs consulting financial american national united first general resources human recruiting recruitment partners network security insurance management".split(" "));
const companyWords = (c) => [...new Set(String(c || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !PLAIN.has(w)))];
const unxml = (t) => String(t || "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&");
function feedMails(xml) {
  const tag = (e, k) => unxml((new RegExp(`<${k}>([^<]*)</${k}>`).exec(e) || [])[1]);
  return xml.split("<entry>").slice(1).map((e) => ({ id: tag(e, "id"), subject: tag(e, "title"), text: tag(e, "summary"), at: Date.parse(tag(e, "issued")) || 0, name: tag(e, "name"), from: tag(e, "email").toLowerCase() }));
}
// the number that follows the word "code" (a job number stands in many of these subjects)
function codeIn(m, length) {
  const size = length ? `{${length}}` : "{5,8}";
  for (const t of [m.text, m.subject]) {
    const near = new RegExp(`\\b(?:pass ?)?code\\b[^0-9]{0,90}?(?<![\\w-])(\\d${size})(?![\\w-])`, "i").exec(t) || new RegExp(`(?<![\\w-])(\\d${size}) is your [a-z -]{0,40}code\\b`, "i").exec(t);
    if (near) return near[1];
  }
  return "";
}
const CODE_MAIL = /\b(pass ?code|(verification|confirmation|one[- ]time|identity|access) (pass ?)?code|confirm your identity|verify your identity|using (this|the) code|this code)\b/i;
// her application Gmail among the accounts signed in here (/mail/u/0, /mail/u/1 ...); null: not signed in
async function mailFeed(email) {
  const { gmailAt = null } = await chrome.storage.session.get("gmailAt");
  for (const n of [...new Set([gmailAt ?? 0, 0, 1, 2, 3, 4])]) {
    let xml = "";
    try { const r = await fetch(`https://mail.google.com/mail/u/${n}/feed/atom`, { credentials: "include", cache: "no-store" }); xml = r.ok ? await r.text() : ""; } catch { /* no such account */ }
    const head = unxml((/<title>([^<]*)<\/title>/.exec(xml) || [])[1]).toLowerCase();
    if (!xml.includes("<feed") || !head.split(/\s+/).includes(email)) continue;
    if (gmailAt !== n) await chrome.storage.session.set({ gmailAt: n });
    return feedMails(xml);
  }
  return null;
}
let codeQ = Promise.resolve();
const mailCode = (msg, sender) => { const run = codeQ.then(() => mailCodeNow(msg, sender)); codeQ = run.catch(() => null); return run; }; // one after another: two tabs never get the same mail
async function mailCodeNow(msg, sender) {
  if (!sender.tab) return null;
  const id = String((await chrome.storage.session.get("tab" + sender.tab.id))["tab" + sender.tab.id] || "").split("\n")[0];
  const q = await queue(false);
  const job = id && (q.jobs || []).find((j) => j.id === id);
  let page, home;
  try { page = new URL(sender.url || ""); home = new URL(job.url); } catch { return null; }
  const site = siteOf(page.hostname), system = site in CODE_SYSTEMS;
  // the posting's own host; or its site, where that is one company's; or an application system's frame in / page after it
  const own = page.hostname === home.hostname || (!system && site === siteOf(home.hostname)) || (system && !(siteOf(home.hostname) in CODE_SYSTEMS));
  if (page.protocol !== "https:" || !own) return null;
  const email = String((((q.ctx || {}).profile || {}).person || {}).email || "").trim().toLowerCase();
  if (!email) return null;
  const mails = await mailFeed(email);
  if (!mails) return { why: "Your application Gmail is not signed in in this Chrome." };
  const { codeUsed = [] } = await chrome.storage.session.get("codeUsed");
  const from = Math.max(Number(msg.since) || 0, Date.now() - 10 * 60 * 1000) - 45 * 1000; // (this computer's clock may be a little ahead)
  const words = companyWords(job.company);
  const domains = [site, ...(CODE_SYSTEMS[site] || [])];
  const near = mails.filter((m) => m.at >= from && !codeUsed.includes(m.id) && CODE_MAIL.test(`${m.subject} ${m.text}`)).map((m) => {
    const host = m.from.split("@")[1] || "";
    const parts = siteOf(host).split(".")[0];
    const said = `${m.name} ${m.subject}`.toLowerCase().split(/[^a-z0-9]+/);
    return { ...m, system: domains.some((d) => host === d || host.endsWith("." + d)), named: words.some((w) => said.includes(w) || host.split(".").includes(w) || (w.length >= 4 && parts.includes(w))) };
  }).filter((m) => m.system || m.named).sort((a, b) => b.at - a.at);
  // the mail that names the company; else the only one from the site's system (two of them: no telling whose is whose)
  const mail = near.find((m) => m.named) || (new Set(near.map((m) => m.from + m.name)).size === 1 ? near[0] : null);
  if (!mail) return { code: "" };
  const code = codeIn(mail, Number(msg.length) || 0);
  if (!code) return { why: "The mail is there, but its code does not show in the preview." };
  await chrome.storage.session.set({ codeUsed: [mail.id, ...codeUsed].slice(0, 50) });
  // a tab of the automatic sender waited for the mail: fresh time for the rest of the form
  await locked(async () => { const { autoTabs = {} } = await chrome.storage.local.get("autoTabs"); if (autoTabs[sender.tab.id]) { autoTabs[sender.tab.id].at = Date.now(); await chrome.storage.local.set({ autoTabs }); } });
  return { code };
}

// the queue that serialises Workday account locks (see "account:lock")
let acctLockQ = Promise.resolve();
async function handle(msg, sender) {
  // which job a tab is on (kept in session storage: the worker sleeps between messages)
  if (msg.type === "tabjob") {
    if (sender.tab) {
      const id = String(msg.id || "").split("\n")[0];
      await chrome.storage.session.set({ ["tab" + sender.tab.id]: msg.id, ...(id ? { ["from" + sender.tab.id]: { id, at: Date.now() } } : {}) });
    }
    return { ok: true };
  }
  // the posting this tab, or the tab that opened it, was on in the last half hour (Apply that opens a new tab)
  if (msg.type === "from?") {
    if (!sender.tab) return { ok: true, data: null };
    const ks = [sender.tab.id, sender.tab.openerTabId].filter((x) => x != null).map((x) => "from" + x);
    const got = await chrome.storage.session.get(ks);
    const f = ks.map((k) => got[k]).find((x) => x && Date.now() - x.at < 30 * 60 * 1000);
    return { ok: true, data: f ? f.id : null };
  }
  if (msg.type === "tabjob?") { const k = sender.tab ? "tab" + sender.tab.id : ""; const v = k ? (await chrome.storage.session.get(k))[k] : null; return { ok: true, data: v || null }; }
  if (msg.type === "queue") {
    // "Allow User Scripts" was just turned on (or the page code is missing): switch to the self-updating copy
    // and look for a newer page code at most every 10 minutes (it applies from the next page she opens)
    if (userScriptsOn()) {
      const { checkedAt = 0 } = await chrome.storage.local.get("checkedAt");
      if (Date.now() - checkedAt > 600_000) diskNewer();
      const missing = !(await chrome.userScripts.getScripts({ ids: ["ds"] })).length;
      if (missing || Date.now() - checkedAt > 600_000) {
        await chrome.storage.local.set({ checkedAt: Date.now() });
        ensure().catch(() => {});
      }
    }
    return { ok: true, data: await queue(msg.force) };
  }
  if (msg.type === "auto:clicked" || msg.type === "auto:done") { await autoReport(msg, sender); return { ok: true }; }
  if (msg.type === "mail:code") return { ok: true, data: await mailCode(msg, sender) };
  // the prepared resume or cover letter in a tab of the extension's own (view.html reads the path after "#")
  if (msg.type === "view") {
    if (!/^profile\/state\/pdf\/[^#?]+\.pdf$/.test(String(msg.path || ""))) return { ok: false, error: "not a prepared file" };
    await chrome.tabs.create({ url: chrome.runtime.getURL("view.html") + "#" + encodeURIComponent(msg.path), ...(sender.tab ? { openerTabId: sender.tab.id, index: sender.tab.index + 1 } : {}) });
    return { ok: true };
  }
  if (msg.type === "file") return { ok: true, data: await file(msg.path) };
  if (msg.type === "inbox") { const r = await inboxSafe(msg.body); if (msg.body && msg.body.sent && msg.body.job) await markSent(msg.body.job, sender.tab ? sender.tab.id : null).catch(() => {}); if (msg.body && msg.body.sent) lineupSent(sender.tab && sender.tab.id, msg.body.job).catch(() => {}); return { ok: true, data: r }; }
  if (msg.type === "lineup") return { ok: true, data: await lineup(msg.act) };
  if (msg.type === "claim") {
const r = await claim(msg.id, sender.tab ? sender.tab.id : null, !!msg.auto, typeof msg.pk === "string" ? msg.pk : ""); if (r.granted) { await chrome.storage.local.set({ lastClaim: Date.now() }); pressNote(msg.id).catch(() => {}); } return { ok: true, data: r }; }
  // is this tab one the automatic sender opened? (the page asks: its own note does not survive a move to another site or frame)
  if (msg.type === "vouch?") {
    // a tab this extension opened at the posting's own address (automatic sender or One by one)
    const { autoTabs = {}, lineup: lu = null } = await chrome.storage.local.get(["autoTabs", "lineup"]);
    const t = sender.tab && autoTabs[sender.tab.id];
    return { ok: true, data: t ? t.id : lu && sender.tab && lu.tab === sender.tab.id ? lu.id : "" };
  }
  if (msg.type === "auto?") { const { autoTabs = {} } = await chrome.storage.local.get("autoTabs"); const t = sender.tab && autoTabs[sender.tab.id]; return { ok: true, data: t ? { probe: !!t.probe, clicked: !!t.clicked } : null }; }
  // Submit was pressed in this tab: the next page of the tab (also on another site) may show the confirmation
  if (msg.type === "pending:set") { if (sender.tab) await chrome.storage.session.set({ ["pend" + sender.tab.id]: { ...msg.body, hops: 0 } }); return { ok: true }; }
  if (msg.type === "pending:clear") { if (sender.tab) await chrome.storage.session.remove("pend" + sender.tab.id); return { ok: true }; }
  if (msg.type === "pending?") {
    const k = sender.tab ? "pend" + sender.tab.id : "";
    const p = k ? (await chrome.storage.session.get(k))[k] : null;
    if (!p) return { ok: true, data: null };
    // only the first two pages after the press, within 5 minutes: a later page that lists old applications is not it
    if (Date.now() - p.at > 5 * 60 * 1000 || p.hops >= 2) { await chrome.storage.session.remove(k); return { ok: true, data: null }; }
    if (!sender.frameId) await chrome.storage.session.set({ [k]: { ...p, hops: p.hops + 1 } }); // frames of one page are one page
    return { ok: true, data: p };
  }
  if (msg.type === "fill-tab") { await fillTab(msg.tabId); return { ok: true }; }
  if (msg.type === "install") return { ok: true, data: await install() };
  // generic helpers so new page code (auto-updated) rarely needs a new background
  // the shared account password she typed in the settings: only for the account sites' own pages, never stored elsewhere
  // one Workday account step per company at a time: test and take in one step (messages from two tabs interleave)
  if (msg.type === "account:lock") {
    const k = "u:acct-busy:" + String(msg.key || "");
    const run = acctLockQ.then(async () => {
      if (msg.release) { await chrome.storage.local.set({ [k]: "" }); return { granted: true }; }
      const cur = (await chrome.storage.local.get(k))[k];
      if (cur && Date.now() - Date.parse(cur) < 3 * 60 * 1000) return { granted: false };
      await chrome.storage.local.set({ [k]: new Date().toISOString() });
      return { granted: true };
    });
    acctLockQ = run.catch(() => null);
    return { ok: true, data: await run };
  }
  if (msg.type === "account:creds") {
    let host = "", secure = false;
    // the asking frame's own address, top frame only, https only: a frame of another site inside a Workday page,
    // or a plain http page, gets nothing
    try { const u = new URL(sender.url || sender.origin || ""); host = u.hostname; secure = u.protocol === "https:"; } catch { /* no page */ }
    if (sender.frameId !== 0 || !secure || !/(^|\.)(myworkdayjobs\.com|myworkdaysite\.com)$/.test(host)) return { ok: true, data: null };
    const { acctPass = "", acctPassAt = 0 } = await chrome.storage.local.get(["acctPass", "acctPassAt"]);
    // "account:saved": only whether and when she saved one (the page code checks its marks before it asks for it)
    if (msg.which === "saved") return { ok: true, data: acctPass ? { at: acctPassAt } : null };
    // "at": when she saved it, so a company's failure from an older password no longer counts
    return { ok: true, data: acctPass ? { pw: acctPass, at: acctPassAt } : null };
  }
  if (msg.type === "store:get") return { ok: true, data: (await chrome.storage.local.get("u:" + msg.key))["u:" + msg.key] ?? null };
  if (msg.type === "store:set") { await chrome.storage.local.set({ ["u:" + msg.key]: msg.value }); return { ok: true }; }
  if (msg.type === "gh") { const r = await gh(msg.path, msg.opts || {}, !!msg.raw); return { ok: true, data: msg.raw ? await r.text() : r }; }
  return { ok: false, error: "unknown" };
}

function listener(msg, sender, reply) {
  handle(msg, sender).then(reply, (e) => reply({ ok: false, error: String(e.message || e) }));
  return true;
}
chrome.runtime.onMessage.addListener(listener);
if (chrome.runtime.onUserScriptMessage) chrome.runtime.onUserScriptMessage.addListener(listener);

// "Fill this page" in the toolbar popup: fill the current page even if it is not in the queue (answer bank only)
async function fillTab(tabId) {
  if (!tabId) return;
  if (userScriptsOn() && chrome.userScripts.execute) {
    await chrome.userScripts.execute({ target: { tabId }, js: [{ code: "window.__dsFillNow && window.__dsFillNow()" }], world: "USER_SCRIPT" }).catch(() => {});
  } else await chrome.tabs.sendMessage(tabId, { type: "fill-now" }).catch(() => {});
}

// ---- "One by one" (popup): the applications left to her open one after another in one visible tab, each already
// filled, so only her part is left (a picture code, a robot check, a sign-in, a box nobody knows, her Submit press).
// After a confirmed send the next one opens by itself; "Next" in the popup skips one.
async function lineupList() {
  const { needs = {}, lineupDone = {} } = await chrome.storage.local.get(["needs", "lineupDone"]);
  let q = { jobs: [] };
  try { q = await queue(false); } catch { /* list from "needs" only */ }
  const byId = Object.fromEntries((q.jobs || []).map((j) => [j.id, j]));
  // what was tried and needs her, least work first; then what was never tried and is left to her
  const tried = Object.entries(needs).sort((a, b) => String(a[1].why).length - String(b[1].why).length).map(([id]) => id);
  const rest = (q.jobs || []).filter((j) => j.manual && !needs[j.id]).map((j) => j.id);
  // never one whose Submit was already pressed (by her or by this code): she could otherwise send it twice
  const ids = [...tried, ...rest].filter((id) => !lineupDone[id] && byId[id] && byId[id].go && !byId[id].pressed);
  const pressed = await chrome.storage.local.get(ids.map((id) => "u:sent:" + id));
  return ids.filter((id) => !pressed["u:sent:" + id]).map((id) => byId[id]);
}
async function lineupOpen(lu) {
  const list = await lineupList();
  const job = list[0];
  if (!job) { await chrome.storage.local.set({ lineup: null }); return { left: 0 }; }
  const { lineupDone = {} } = await chrome.storage.local.get("lineupDone");
  lineupDone[job.id] = Date.now();
  await chrome.storage.local.set({ lineupDone });
  // Submit is pressed by the page code only where her answers fill every required box and it may send by itself
  // One by one never presses Submit by itself: automatic sending has its own switches, and with those off a posting
  // goes out only on her own press. The page opens filled and she presses.
  const url = job.go;
  let tab = null;
  if (lu && lu.tab) {
    const before = await Promise.resolve().then(() => chrome.tabs.get(lu.tab)).catch(() => null);
    tab = await chrome.tabs.update(lu.tab, { url: url.replace(/[#&]$/, ""), active: true }).catch(() => null);
    // only the part after # differs: the page would not load again and would keep the last job
    if (tab && before && before.url && before.url.split("#")[0] === url.split("#")[0]) { await new Promise((r) => setTimeout(r, 500)); await Promise.resolve().then(() => chrome.tabs.reload(lu.tab)).catch(() => {}); }
  }
  if (!tab) tab = await chrome.tabs.create({ url: url.replace(/[#&]$/, ""), active: true });
  await chrome.storage.local.set({ lineup: { tab: tab.id, id: job.id, at: Date.now() } });
  return { left: list.length - 1, company: job.company, title: job.title };
}
async function lineup(act) {
  const { lineup: lu } = await chrome.storage.local.get("lineup");
  if (act === "stop") { await chrome.storage.local.set({ lineup: null }); return { left: 0 }; }
  if (act === "start" && !lu) await chrome.storage.local.set({ lineupDone: {} });
  // a second "One by one" while one runs goes on in the same tab
  if (act === "start" || act === "next") return lineupOpen(lu || null);
  return { on: !!lu, left: (await lineupList()).length, id: lu && lu.id };
}
async function lineupSent(tabId, job) {
  const { lineup: lu } = await chrome.storage.local.get("lineup");
  // only the one this tab is on, once (the thank-you page can report the same send again)
  if (!lu || !tabId || lu.tab !== tabId || !job || lu.id !== job) return;
  await chrome.storage.local.set({ lineup: { ...lu, id: "" } });
  await new Promise((r) => setTimeout(r, 4000)); // let her see "Sent"
  // she pressed Next in the meantime: that one is open now, leave it
  const { lineup: now } = await chrome.storage.local.get("lineup");
  if (!now || now.tab !== lu.tab || now.id) return;
  await lineupOpen(lu);
}
chrome.tabs.onRemoved.addListener((tabId) => { chrome.storage.session.remove("tab" + tabId).catch(() => {}); chrome.storage.local.get("lineup").then(({ lineup: lu }) => { if (lu && lu.tab === tabId) chrome.storage.local.set({ lineup: null }); }); });
