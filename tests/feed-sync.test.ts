import { describe, expect, it } from "vitest";
import { syncFernetKey } from "../engine/pick/feed.js";

describe("SYNC_KEY", () => {
  it("derives the same Fernet key as job-radar's jr/vault.py sync_fernet", () => {
    // value printed by Python: base64.urlsafe_b64encode(hashlib.scrypt(b"test passphrase 123", salt=b"daily-sync/applied/v1", n=2**15, r=8, p=1, dklen=32))
    expect(syncFernetKey("test passphrase 123")).toBe("UX2NwDCviWgmVy3Noqhj0ZePabXj3VJJ9tfw9rnTCIA=");
  });
});
