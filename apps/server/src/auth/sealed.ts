// Small encrypted, expiring values for cookies (AES-256-GCM, key derived from SESSION_SECRET): the sign-in
// transaction (state, nonce, PKCE verifier) and the "no access" details. Tampered or expired values read as null.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const key = (secret: string): Buffer => createHash("sha256").update(`nido.sealed:${secret}`).digest();

export function seal(secret: string, value: unknown, ttlMs: number, now = Date.now()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify({ v: value, exp: now + ttlMs }), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function unseal<T>(secret: string, sealed: string | undefined, now = Date.now()): T | null {
  if (!sealed) return null;
  try {
    const raw = Buffer.from(sealed, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(secret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    const { v, exp } = JSON.parse(text) as { v: T; exp: number };
    return exp > now ? v : null;
  } catch {
    return null;
  }
}
