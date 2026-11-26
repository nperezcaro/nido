// The post-deploy smoke test signs in with a token, not a passkey (ADR-008, N0-17). Its user can't sign in through
// Pocket ID (no allowlisted email) and only has its own Personal workspace, so it never touches Hogar.
import type { Clock } from "../clock.ts";
import type { Database } from "../database.ts";
import { createApiToken } from "./api-tokens.ts";

const SMOKE_SUBJECT = "nido-smoke";

export async function createSmokeToken(db: Database, clock: Clock, ttlDays = 90): Promise<string> {
  const userId = await db.transaction().execute(async (trx) => {
    const existing = await trx
      .selectFrom("user_account")
      .select("id")
      .where("oidc_subject", "=", SMOKE_SUBJECT)
      .executeTakeFirst();
    if (existing) return existing.id;
    const user = await trx
      .insertInto("user_account")
      .values({ oidc_subject: SMOKE_SUBJECT, email: "smoke@nido.invalid", display_name: "Smoke test", locale: "en" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const ws = await trx
      .insertInto("workspace")
      .values({ name: "Personal", kind: "personal", owner_id: user.id })
      .returning("id")
      .executeTakeFirstOrThrow();
    await trx.insertInto("workspace_member").values({ workspace_id: ws.id, user_id: user.id, role: "owner" }).execute();
    return user.id;
  });
  return createApiToken(db, clock, { userId, name: "smoke", client: "smoke", scopes: ["profile:read"], ttlDays });
}
