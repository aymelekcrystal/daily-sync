// Toolbar popup: "Fill this page", and what is left for her ("needs you"), shortest reason first.
const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
document.getElementById("fill").onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) await chrome.runtime.sendMessage({ type: "fill-tab", tabId: tab.id });
  window.close();
};
document.getElementById("opts").onclick = () => chrome.runtime.openOptionsPage();
chrome.storage.local.get(["needs", "sweep"]).then(async ({ needs = {}, sweep }) => {
  const rows = Object.entries(needs).map(([id, n]) => ({ id, ...n })).sort((a, b) => String(a.why).length - String(b.why).length);
  document.getElementById("head").textContent = rows.length ? `Needs you: ${rows.length}` : "Nothing needs you right now.";
  document.getElementById("list").innerHTML = rows.map((r) => `<div class="i"><a href="${esc(r.go)}" target="_blank">${esc(r.company || r.id)}</a> · ${esc(r.title || "")}<div class="w">${esc(r.why)}</div></div>`).join("");
  if (sweep && sweep.id) {
    const q = await chrome.runtime.sendMessage({ type: "queue" }).catch(() => null);
    const total = q && q.ok ? q.data.jobs.length : 0;
    const done = q && q.ok ? q.data.jobs.filter((j) => sweep.done[j.id]).length : Object.keys(sweep.done).length;
    document.getElementById("sweep").textContent = `Trying every waiting application: ${done}${total ? " of " + total : ""} opened.`;
  }
});
