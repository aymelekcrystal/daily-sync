const $ = (id) => document.getElementById(id);
const showUpdate = async () => {
  const r = await chrome.runtime.sendMessage({ type: "install" });
  $("upd").textContent = !r.ok ? `Auto-update: could not check (${r.error})`
    : r.data.mode === "auto" ? `Auto-update: ON${r.data.at ? " (last update " + new Date(r.data.at).toLocaleString() + ")" : ""}`
    : "Auto-update: OFF. Turn on \"Allow User Scripts\" on this extension's Details page, then reopen this page.";
  $("upd").style.color = r.ok && r.data.mode === "auto" ? "#1b6b2f" : "#a33";
};
chrome.storage.local.get(["token", "repo"]).then((c) => { $("token").value = c.token || ""; $("repo").value = c.repo || "aymelekcrystal/daily-sync"; });
showUpdate();
$("save").onclick = async () => {
  await chrome.storage.local.set({ token: $("token").value.trim(), repo: $("repo").value.trim() || "aymelekcrystal/daily-sync" });
  $("msg").textContent = "Testing...";
  const r = await chrome.runtime.sendMessage({ type: "queue", force: true });
  $("msg").textContent = r.ok ? `Works: ${r.data.jobs.length} applications waiting.` : `Not working: ${r.error}`;
  showUpdate();
};
// automatic sending: her switch, and what it did lately
const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
chrome.storage.local.get(["auto", "autoLog"]).then((c) => {
  $("auto").checked = !!c.auto;
  $("autolog").innerHTML = (c.autoLog || []).slice(0, 10).map((x) => `${esc(new Date(x.at).toLocaleString())} · ${esc(x.id)} · ${esc(x.text)}`).join("<br>");
});
$("auto").onchange = () => chrome.storage.local.set({ auto: $("auto").checked });
