/**
 * Measurement only (not part of the system): how many Workday job searches does a GitHub runner get before
 * "429 Too Many Requests", and how long does the refusal last? Reads public job lists, nothing else.
 */
const list = (await (await fetch("https://raw.githubusercontent.com/aymelekcrystal/job-radar/main/data/watch/workday.txt")).text()).split("\n").filter(Boolean);
const boards = list.sort(() => Math.random() - 0.5);
let i = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
async function one(ua?: string): Promise<number> {
  const [tenant, wd, site] = boards[i++ % boards.length]!.split("|");
  const url = `https://${tenant}.${wd}.myworkdayjobs.com/wday/cxs/${tenant}/${site}/jobs`;
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", ...(ua ? { "User-Agent": ua } : {}) }, body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText: "QA" }), signal: AbortSignal.timeout(20000) });
    const body = (await r.text()).slice(0, 160).replace(/\s+/g, " ");
    const h = ["retry-after", "server", "cf-ray", "cf-mitigated", "x-ratelimit-remaining", "ratelimit-remaining", "ratelimit-policy", "via"].map((k) => (r.headers.get(k) ? `${k}=${r.headers.get(k)}` : "")).filter(Boolean).join(" ");
    console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s #${i} ${wd} ${r.status} ${h}${r.status !== 200 ? " | " + body : ""}`);
    return r.status;
  } catch (e) {
    console.log(`#${i} error ${(e as Error).message.slice(0, 60)}`);
    return 0;
  }
}
async function phase(name: string, n: number, gapMs: number, ua?: string): Promise<number> {
  console.log(`\n=== ${name}: ${n} requests, ${gapMs} ms apart`);
  let ok = 0, first429 = 0;
  for (let k = 0; k < n; k++) {
    const s = await one(ua);
    if (s === 200) ok++;
    if (s === 429 && !first429) first429 = k + 1;
    await sleep(gapMs);
  }
  console.log(`--- ${name}: ok ${ok}/${n}, first 429 at request ${first429 || "-"}`);
  return ok;
}
await phase("A slow", 30, 3000);
await phase("B one per second", 40, 1000);
await phase("C browser user agent, one per second", 30, 1000, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
console.log("\n=== pause 90 s");
await sleep(90000);
await phase("D after pause, 4 per second", 60, 250);
console.log("\n=== pause 60 s");
await sleep(60000);
await phase("E after pause, slow again", 15, 3000);
