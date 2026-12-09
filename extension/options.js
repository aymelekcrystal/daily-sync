const $ = (id) => document.getElementById(id);
chrome.storage.local.get(["token", "repo"]).then((c) => { $("token").value = c.token || ""; $("repo").value = c.repo || "aymelekcrystal/daily-sync"; });
$("save").onclick = async () => {
  await chrome.storage.local.set({ token: $("token").value.trim(), repo: $("repo").value.trim() || "aymelekcrystal/daily-sync" });
  $("msg").textContent = "Testing...";
  const r = await chrome.runtime.sendMessage({ type: "queue", force: true });
  $("msg").textContent = r.ok ? `Works: ${r.data.jobs.length} applications waiting.` : `Not working: ${r.error}`;
};
