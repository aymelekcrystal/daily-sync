import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { gitPersist } from "../engine/core/persist.js";

const sh = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, stdio: "pipe" }).toString();
const put = (dir: string, f: string, v: string) => {
  mkdirSync(join(dir, f, ".."), { recursive: true });
  writeFileSync(join(dir, f), v);
};

describe("state push with another workflow's change in between", () => {
  it("merges the state files instead of failing", async () => {
    const t = mkdtempSync(join(tmpdir(), "persist-"));
    const remote = join(t, "remote.git");
    execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]);
    const a = join(t, "a");
    sh(t, "clone", "-q", remote, "a");
    const job = (states: string[]) => JSON.stringify({ id: "x", state: states.at(-1), history: states.map((s) => ({ state: s, at: "t" })) }, null, 1) + "\n";
    put(a, "profile/state/queue.json", '{"n":0}\n');
    put(a, "profile/ledger.json", JSON.stringify([{ company: "A" }], null, 1) + "\n");
    put(a, "profile/answers.yaml", "salary: 1\nlearned:\n  zip: \"1\"\n");
    put(a, "profile/state/jobs/x.json", job(["picked", "posted"]));
    sh(a, "add", "-A");
    sh(a, "commit", "-qm", "init");
    sh(a, "push", "-q", "origin", "HEAD:main");
    const b = join(t, "b");
    sh(t, "clone", "-q", remote, "b");
    // workflow A: the job was sent, ledger + learned answer + queue
    put(a, "profile/state/queue.json", '{"n":1}\n');
    put(a, "profile/ledger.json", JSON.stringify([{ company: "A" }, { company: "B" }], null, 1) + "\n");
    put(a, "profile/answers.yaml", "salary: 1\nlearned:\n  zip: \"1\"\n  city: Raleigh\n");
    put(a, "profile/state/jobs/x.json", job(["picked", "posted", "manual", "submitted"]));
    sh(a, "commit", "-qam", "a");
    sh(a, "push", "-q");
    // workflow B (older checkout): its own ledger entry, learned answer, queue, and an older view of the job
    put(b, "profile/state/queue.json", '{"n":2}\n');
    put(b, "profile/ledger.json", JSON.stringify([{ company: "A" }, { company: "C" }], null, 1) + "\n");
    put(b, "profile/answers.yaml", "salary: 1\nlearned:\n  zip: \"1\"\n  state: NC\n");
    put(b, "profile/state/jobs/x.json", job(["picked", "posted", "skipped"]).replace('"skipped"', '"skipped"'));
    let regenerated = false;
    await gitPersist(b, () => {
      regenerated = true;
      writeFileSync(join(b, "profile/state/queue.json"), '{"n":3}\n');
    })("b");
    sh(t, "clone", "-q", remote, "c");
    const c = join(t, "c");
    expect(JSON.parse(readFileSync(join(c, "profile/ledger.json"), "utf8")).map((x: { company: string }) => x.company)).toEqual(["A", "B", "C"]);
    const ans = readFileSync(join(c, "profile/answers.yaml"), "utf8");
    expect(ans).toContain("city: Raleigh");
    expect(ans).toContain("state: NC");
    expect(JSON.parse(readFileSync(join(c, "profile/state/jobs/x.json"), "utf8")).state).toBe("submitted"); // moved further
    expect(regenerated).toBe(true);
    expect(readFileSync(join(c, "profile/state/queue.json"), "utf8")).toBe('{"n":3}\n');
  }, 30000);
});
