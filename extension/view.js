// shows one prepared PDF (the path after "#"), read through the background with her own key
const path = decodeURIComponent(location.hash.slice(1));
chrome.runtime.sendMessage({ type: "file", path }, (r) => {
  const msg = document.getElementById("msg");
  if (!r || !r.ok) { msg.textContent = "The file could not be read: " + ((r && r.error) || "no answer"); return; }
  const bytes = Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0));
  const frame = document.createElement("iframe");
  frame.src = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  document.title = path.split("/").pop();
  msg.replaceWith(frame);
});
