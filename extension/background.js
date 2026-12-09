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
  cache = { at: Date.now(), data: await r.json() };
  return cache.data;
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

async function inbox(msg) {
  const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${(msg.job || "page").replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 80)}.json`;
  const content = btoa(unescape(encodeURIComponent(JSON.stringify(msg, null, 1))));
  // only a real send starts the helper at once; answers saved while typing wait for its next run (saves Actions minutes)
  await gh(`contents/profile/state/inbox/${msg.sent ? "" : "answers/"}${name}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: `extension: ${msg.sent ? "sent" : "answers"} ${msg.job || ""}`.trim(), content, branch: "main" }) });
  // answers she typed are usable at once, before the next run merges them
  if (cache.data) for (const a of msg.answers || []) cache.data.bank[a.key] = a.value;
  return true;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    try {
      // which job a tab is on (kept in session storage: the worker sleeps between messages)
      if (msg.type === "tabjob") { if (sender.tab) await chrome.storage.session.set({ ["tab" + sender.tab.id]: msg.id }); return reply({ ok: true }); }
      if (msg.type === "tabjob?") { const k = sender.tab ? "tab" + sender.tab.id : ""; const v = k ? (await chrome.storage.session.get(k))[k] : null; return reply({ ok: true, data: v || null }); }
      if (msg.type === "queue") return reply({ ok: true, data: await queue(msg.force) });
      if (msg.type === "file") return reply({ ok: true, data: await file(msg.path) });
      if (msg.type === "inbox") return reply({ ok: true, data: await inbox(msg.body) });
      reply({ ok: false, error: "unknown" });
    } catch (e) {
      reply({ ok: false, error: String(e.message || e) });
    }
  })();
  return true;
});

// toolbar button: fill the current page even if it is not in the queue (answer bank only)
chrome.action.onClicked.addListener((tab) => {
  if (tab.id) chrome.tabs.sendMessage(tab.id, { type: "fill-now" }).catch(() => {});
});
