import { createHash, randomBytes } from "node:crypto";

/** 32 random bytes, base64url (43 characters). */
export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

/** What the database stores instead of a token: its sha256. */
export function hashToken(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}

export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
/** Sessions and tokens record use at most this often, so ordinary requests stay read-only on auth. */
export const TOUCH_INTERVAL_MS = 5 * MINUTE;
