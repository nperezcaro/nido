// Browser sessions (ADR-008): a random token in the cookie, only its sha256 in app.session; 30-day rolling expiry.
import type { Clock } from "../clock.ts";
import type { Database } from "../database.ts";
import { DAY, hashToken, randomToken, TOUCH_INTERVAL_MS } from "./secrets.ts";

export const SESSION_TTL_MS = 30 * DAY;

export async function createSession(
  db: Database,
  clock: Clock,
  input: { userId: string; userAgent?: string; ip?: string },
): Promise<string> {
  const token = randomToken();
  const now = clock.now();
  await db
    .insertInto("session")
    .values({
      token_hash: hashToken(token),
      user_id: input.userId,
      created_at: now,
      last_seen_at: now,
      expires_at: new Date(now.getTime() + SESSION_TTL_MS),
      user_agent: input.userAgent?.slice(0, 300) ?? null,
      ip: input.ip ?? null,
    })
    .execute();
  return token;
}

/** The session's user, or null when unknown or expired. Records use (and rolls the expiry) at most every 5 minutes. */
export async function resolveSession(db: Database, clock: Clock, token: string): Promise<{ userId: string } | null> {
  const now = clock.now();
  const hash = hashToken(token);
  const row = await db
    .selectFrom("session")
    .select(["user_id", "last_seen_at"])
    .where("token_hash", "=", hash)
    .where("expires_at", ">", now)
    .executeTakeFirst();
  if (!row) return null;
  if (now.getTime() - new Date(row.last_seen_at).getTime() >= TOUCH_INTERVAL_MS) {
    await db
      .updateTable("session")
      .set({ last_seen_at: now, expires_at: new Date(now.getTime() + SESSION_TTL_MS) })
      .where("token_hash", "=", hash)
      .execute();
  }
  return { userId: row.user_id };
}

export async function endSession(db: Database, token: string): Promise<void> {
  await db.deleteFrom("session").where("token_hash", "=", hashToken(token)).execute();
}
