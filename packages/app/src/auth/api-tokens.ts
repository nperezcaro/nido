// Bearer tokens for non-browser clients (ADR-008, ADR-018): smoke tests now, MCP clients later. Hashed, scoped,
// expiring and revocable.
import type { Clock } from "../clock.ts";
import type { Database } from "../database.ts";
import { DAY, hashToken, randomToken, TOUCH_INTERVAL_MS } from "./secrets.ts";

export type TokenClient = "smoke" | "mcp" | "automation";

export interface ResolvedToken {
  userId: string;
  client: TokenClient;
  scopes: string[];
}

export async function createApiToken(
  db: Database,
  clock: Clock,
  input: { userId: string; name: string; client: TokenClient; scopes: string[]; ttlDays: number },
): Promise<string> {
  const token = `nido_${randomToken()}`;
  const now = clock.now();
  await db
    .insertInto("api_token")
    .values({
      token_hash: hashToken(token),
      user_id: input.userId,
      name: input.name,
      client: input.client,
      scopes: input.scopes,
      created_at: now,
      expires_at: new Date(now.getTime() + input.ttlDays * DAY),
    })
    .execute();
  return token;
}

export async function resolveApiToken(db: Database, clock: Clock, token: string): Promise<ResolvedToken | null> {
  const now = clock.now();
  const hash = hashToken(token);
  const row = await db
    .selectFrom("api_token")
    .select(["user_id", "client", "scopes", "last_used_at"])
    .where("token_hash", "=", hash)
    .where("revoked_at", "is", null)
    .where("expires_at", ">", now)
    .executeTakeFirst();
  if (!row) return null;
  if (!row.last_used_at || now.getTime() - new Date(row.last_used_at).getTime() >= TOUCH_INTERVAL_MS) {
    await db.updateTable("api_token").set({ last_used_at: now }).where("token_hash", "=", hash).execute();
  }
  return { userId: row.user_id, client: row.client as TokenClient, scopes: row.scopes };
}

export async function revokeApiToken(db: Database, clock: Clock, token: string): Promise<void> {
  await db
    .updateTable("api_token")
    .set({ revoked_at: clock.now() })
    .where("token_hash", "=", hashToken(token))
    .execute();
}
