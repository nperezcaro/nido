// N0-14 (app layer): sign-in provisioning, sessions and API tokens against Postgres, as the runtime role.
import { useTestDatabase } from "@nido/testkit/integration";
import { queryRows } from "@nido/testkit/tooling";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Clock, fixedClock } from "../clock.ts";
import { createDatabase, type Database } from "../database.ts";
import { createApiToken, resolveApiToken, revokeApiToken } from "./api-tokens.ts";
import { getMe } from "./me.ts";
import { createSession, endSession, resolveSession } from "./sessions.ts";
import { signIn } from "./sign-in.ts";

const ALLOWED = ["nicolas@example.com", "camila@example.com"];
const nico = {
  sub: "sub-nico",
  email: "Nicolas@Example.com",
  emailVerified: true,
  name: "Nicolás",
  locale: "es" as const,
};
const cami = {
  sub: "sub-cami",
  email: "camila@example.com",
  emailVerified: true,
  name: "Camila",
  locale: "en" as const,
};
const at = (iso: string): Clock => fixedClock(iso);

describe("auth", () => {
  const testDb = useTestDatabase();
  let db: Database;
  const ctx = (requestId = "req-auth") => ({ db, allowedEmails: ALLOWED, requestId });

  beforeAll(() => {
    db = createDatabase(testDb.appUrl);
  });
  afterAll(() => db?.destroy());

  describe("signIn", () => {
    it("denies an email that isn't allowlisted, and an unverified email", async () => {
      expect(await signIn(ctx(), { ...nico, sub: "x", email: "stranger@example.com" })).toEqual({
        kind: "denied",
        email: "stranger@example.com",
      });
      expect(await signIn(ctx(), { ...nico, sub: "y", emailVerified: false })).toEqual({ kind: "unverified" });
      expect(await queryRows(testDb.url, "select 1 from app.user_account")).toEqual([]);
    });

    it("provisions the first user with Home and Personal, both as owner", async () => {
      const result = await signIn(ctx("req-first"), nico);
      expect(result).toMatchObject({ kind: "ok", created: true });
      const me = await getMe(db, result.kind === "ok" ? result.userId : "");
      expect(me.user).toMatchObject({ displayName: "Nicolás", person: 1, locale: "es", theme: "system" });
      expect(me.workspaces.map((w) => [w.kind, w.members.map((m) => m.displayName)])).toEqual([
        ["shared", ["Nicolás"]],
        ["personal", ["Nicolás"]],
      ]);
      const audit = await queryRows<{ table_name: string }>(
        testDb.url,
        "select distinct table_name from audit.change where request_id = 'req-first' order by 1",
      );
      expect(audit.map((r) => r.table_name)).toEqual(["app.user_account", "app.workspace", "app.workspace_member"]);
    });

    it("lets the second user join the same Home, with their own Personal and colour", async () => {
      const result = await signIn(ctx(), cami);
      expect(result.kind).toBe("ok");
      const me = await getMe(db, result.kind === "ok" ? result.userId : "");
      expect(me.user).toMatchObject({ displayName: "Camila", person: 2, locale: "en" });
      const home = me.workspaces.find((w) => w.kind === "shared");
      expect(home?.members.map((m) => m.displayName)).toEqual(["Nicolás", "Camila"]);
      expect(await queryRows(testDb.url, "select 1 from app.workspace where kind = 'shared'")).toHaveLength(1);
    });

    it("on later sign-ins updates the email but never the display name, and provisions nothing new", async () => {
      await queryRows(testDb.url, "update app.user_account set display_name = 'Nico' where oidc_subject = 'sub-nico'");
      const again = await signIn(ctx(), { ...nico, email: "nicolas@example.com", name: "Nicolás Pérez" });
      expect(again).toMatchObject({ kind: "ok", created: false });
      const [row] = await queryRows<{ display_name: string; email: string }>(
        testDb.url,
        "select display_name, email from app.user_account where oidc_subject = 'sub-nico'",
      );
      expect(row).toEqual({ display_name: "Nico", email: "nicolas@example.com" });
      expect(await queryRows(testDb.url, "select 1 from app.workspace")).toHaveLength(3);
    });
  });

  describe("sessions", () => {
    let userId: string;
    beforeAll(async () => {
      const [row] = await queryRows<{ id: string }>(
        testDb.url,
        "select id from app.user_account where oidc_subject = 'sub-nico'",
      );
      userId = row?.id ?? "";
    });

    it("stores only a hash of the token, and resolves the token to its user", async () => {
      const token = await createSession(db, at("2031-01-01T00:00:00Z"), { userId, userAgent: "test", ip: "127.0.0.1" });
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(
        await queryRows(testDb.url, "select 1 from app.session where token_hash = convert_to($1, 'UTF8')", [token]),
      ).toEqual([]);
      expect(await resolveSession(db, at("2031-01-01T00:01:00Z"), token)).toEqual({ userId });
      expect(await resolveSession(db, at("2031-01-01T00:01:00Z"), "not-a-token")).toBeNull();
    });

    it("expires after 30 days without use, and each use (at most every 5 minutes) extends it", async () => {
      const token = await createSession(db, at("2031-02-01T00:00:00Z"), { userId });
      const lastSeen = async () =>
        (
          await queryRows<{ v: string }>(
            testDb.url,
            "select last_seen_at::text as v from app.session order by created_at desc limit 1",
          )
        )[0]?.v;

      expect(await resolveSession(db, at("2031-02-01T00:04:00Z"), token)).not.toBeNull();
      expect(await lastSeen()).toBe("2031-02-01 00:00:00+00"); // < 5 min: read-only
      expect(await resolveSession(db, at("2031-02-01T00:06:00Z"), token)).not.toBeNull();
      expect(await lastSeen()).toBe("2031-02-01 00:06:00+00"); // ≥ 5 min: written, expiry rolled forward

      expect(await resolveSession(db, at("2031-03-03T00:05:00Z"), token)).not.toBeNull(); // 29.9 days after last use
      expect(await resolveSession(db, at("2031-04-03T00:06:00Z"), token)).toBeNull(); // 31 days after
    });

    it("ends a session", async () => {
      const token = await createSession(db, at("2031-05-01T00:00:00Z"), { userId });
      await endSession(db, token);
      expect(await resolveSession(db, at("2031-05-01T00:00:01Z"), token)).toBeNull();
    });
  });

  describe("API tokens", () => {
    let userId: string;
    beforeAll(async () => {
      const [row] = await queryRows<{ id: string }>(
        testDb.url,
        "select id from app.user_account where oidc_subject = 'sub-nico'",
      );
      userId = row?.id ?? "";
    });

    it("resolves to the user, client and scopes; revoked or expired tokens don't", async () => {
      const clock = at("2031-06-01T00:00:00Z");
      const token = await createApiToken(db, clock, {
        userId,
        name: "smoke",
        client: "smoke",
        scopes: ["profile:read"],
        ttlDays: 30,
      });
      expect(token).toMatch(/^nido_[A-Za-z0-9_-]{43}$/);
      expect(await resolveApiToken(db, at("2031-06-02T00:00:00Z"), token)).toEqual({
        userId,
        client: "smoke",
        scopes: ["profile:read"],
      });
      expect(await resolveApiToken(db, at("2031-07-02T00:00:00Z"), token)).toBeNull(); // expired
      const other = await createApiToken(db, clock, {
        userId,
        name: "x",
        client: "automation",
        scopes: [],
        ttlDays: 30,
      });
      await revokeApiToken(db, clock, other);
      expect(await resolveApiToken(db, at("2031-06-01T00:00:01Z"), other)).toBeNull();
    });

    it("writes last_used_at at most every 5 minutes", async () => {
      const token = await createApiToken(db, at("2031-08-01T00:00:00Z"), {
        userId,
        name: "t",
        client: "smoke",
        scopes: [],
        ttlDays: 30,
      });
      const used = async () =>
        (
          await queryRows<{ v: string | null }>(
            testDb.url,
            "select last_used_at::text as v from app.api_token where name = 't'",
          )
        )[0]?.v;
      await resolveApiToken(db, at("2031-08-01T00:01:00Z"), token);
      expect(await used()).toBe("2031-08-01 00:01:00+00");
      await resolveApiToken(db, at("2031-08-01T00:03:00Z"), token);
      expect(await used()).toBe("2031-08-01 00:01:00+00");
      await resolveApiToken(db, at("2031-08-01T00:07:00Z"), token);
      expect(await used()).toBe("2031-08-01 00:07:00+00");
    });
  });
});
