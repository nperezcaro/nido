// What happens when Pocket ID hands us a verified identity (architecture.md "Sign-in"): allowlist, upsert the user by
// `sub`, and on a first sign-in provision their Personal workspace and Home (created by the first ever user, joined
// by the second). One advisory lock serialises sign-ins so two simultaneous first logins can't create two Homes.
import { sql } from "kysely";
import type { Database } from "../database.ts";

export interface IdentityClaims {
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  /** From the browser at sign-in (PRD F1.9: first sign-in takes the browser's language). */
  locale: "es" | "en";
}

export type SignInResult =
  | { kind: "ok"; userId: string; created: boolean }
  | { kind: "denied"; email: string }
  | { kind: "unverified" };

export interface SignInContext {
  db: Database;
  allowedEmails: readonly string[];
  requestId: string;
}

export async function signIn(ctx: SignInContext, claims: IdentityClaims): Promise<SignInResult> {
  if (!claims.emailVerified) return { kind: "unverified" };
  const email = claims.email.trim().toLowerCase();
  if (!ctx.allowedEmails.some((allowed) => allowed.trim().toLowerCase() === email)) return { kind: "denied", email };

  return ctx.db.transaction().execute(async (trx) => {
    await sql`select pg_advisory_xact_lock(hashtext('nido.sign-in'))`.execute(trx);
    // Request and client from the start (the new user's own row is audited too); the actor once we know who it is.
    await sql`select set_config('nido.request_id', ${ctx.requestId}, true), set_config('nido.client', 'web', true)`.execute(
      trx,
    );
    const attribute = (userId: string) => sql`select set_config('nido.actor_id', ${userId}, true)`.execute(trx);

    const existing = await trx
      .selectFrom("user_account")
      .select(["id", "email"])
      .where("oidc_subject", "=", claims.sub)
      .executeTakeFirst();
    if (existing) {
      await attribute(existing.id);
      if (existing.email !== email)
        await trx.updateTable("user_account").set({ email }).where("id", "=", existing.id).execute();
      return { kind: "ok", userId: existing.id, created: false };
    }

    const { n } = await trx
      .selectFrom("user_account")
      .select((eb) => eb.fn.countAll<number>().as("n"))
      .executeTakeFirstOrThrow();
    const displayName = (claims.name?.trim() || email.split("@")[0] || email).slice(0, 80);
    const user = await trx
      .insertInto("user_account")
      .values({
        oidc_subject: claims.sub,
        email,
        display_name: displayName,
        locale: claims.locale,
        // Fixed member colours (design system person-1 / person-2), in sign-up order.
        avatar_color: Number(n) === 0 ? "person-1" : "person-2",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await attribute(user.id);

    const personal = await trx
      .insertInto("workspace")
      .values({ name: "Personal", kind: "personal", owner_id: user.id })
      .returning("id")
      .executeTakeFirstOrThrow();
    await trx
      .insertInto("workspace_member")
      .values({ workspace_id: personal.id, user_id: user.id, role: "owner" })
      .execute();

    const home =
      (await trx
        .selectFrom("workspace")
        .select("id")
        .where("kind", "=", "shared")
        .orderBy("created_at")
        .executeTakeFirst()) ??
      (await trx
        .insertInto("workspace")
        .values({ name: "Hogar", kind: "shared" })
        .returning("id")
        .executeTakeFirstOrThrow());
    await trx
      .insertInto("workspace_member")
      .values({ workspace_id: home.id, user_id: user.id, role: "owner" })
      .execute();

    return { kind: "ok", userId: user.id, created: true };
  });
}
