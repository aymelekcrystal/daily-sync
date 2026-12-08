import { createDecipheriv, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Fernet decrypt (https://github.com/fernet/spec), to read job-radar's encrypted applied list
 * (data/applied.enc, written by Python's cryptography.Fernet). Read-only: this engine never writes it.
 */
function b64url(s: string): Buffer {
  return Buffer.from(s.trim().replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

export function fernetDecrypt(token: string, key: string): Buffer {
  const k = b64url(key);
  if (k.length !== 32) throw new Error("Fernet key must be 32 bytes (url-safe base64)");
  const data = b64url(token);
  if (data.length < 57 || data[0] !== 0x80) throw new Error("not a Fernet token");
  const signed = data.subarray(0, data.length - 32);
  const mac = data.subarray(data.length - 32);
  const expect = createHmac("sha256", k.subarray(0, 16)).update(signed).digest();
  if (!timingSafeEqual(mac, expect)) throw new Error("Fernet token signature mismatch (wrong key or damaged file)");
  const iv = data.subarray(9, 25);
  const decipher = createDecipheriv("aes-128-cbc", k.subarray(16), iv);
  return Buffer.concat([decipher.update(data.subarray(25, data.length - 32)), decipher.final()]);
}
