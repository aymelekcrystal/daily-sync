import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AccountRegistry, accountKey } from "../engine/forms/account.js";

describe("account registry", () => {
  it("keys accounts by site host and keeps no passwords", () => {
    const dir = mkdtempSync(join(tmpdir(), "acc-"));
    const r = new AccountRegistry(dir);
    const k = accountKey("https://Groundswell.wd12.myworkdayjobs.com/en-US/groundswell/job/x/apply");
    expect(k).toBe("groundswell.wd12.myworkdayjobs.com");
    expect(r.has(k)).toBe(false);
    r.add(k, "workday", true);
    const again = new AccountRegistry(dir);
    expect(again.has(k)).toBe(true);
    expect(JSON.stringify(again.hosts())).not.toMatch(/password/i);
  });
});
