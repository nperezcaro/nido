// N0-14 acceptance (server): the real OIDC code + PKCE flow against a mock-oauth2-server container (the image the
// dev stack uses), sessions, bearer tokens, scopes and CSRF.
import { createApiToken, createDatabase, createEventSink, type Database, revokeApiToken } from "@nido/app";
import { useTestDatabase } from "@nido/testkit/integration";
import { composeImage, queryRows } from "@nido/testkit/tooling";
import { GenericContainer, type StartedTestContainer, Wait } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOidc } from "../auth/oidc.ts";
import { createApp } from "./app.ts";
import type { AuthDeps } from "./auth-routes.ts";
import { createReadiness } from "./readiness.ts";

const PUBLIC_URL = "http://nido.test";
const SECRET = "a-session-secret-that-is-long-enough-123";
const NICO = { email: "nicolas@example.com", email_verified: true, name: "Nicolás" };
const CAMI = { email: "camila@example.com", email_verified: true, name: "Camila" };

describe("sign-in, sessions and tokens", () => {
  const testDb = useTestDatabase();
  let oidc: StartedTestContainer;
  let db: Database;
  let now = new Date("2031-01-01T00:00:00Z");
  let app: ReturnType<typeof createApp>;
  let authDeps: AuthDeps;

  const cookiesFrom = (res: Response) =>
    res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0] ?? "")
      .filter((c) => !c.endsWith("="));

  /** Login through the mock's form; returns the callback response. */
  async function login(
    username: string,
    claims: object,
    tamper: (search: URLSearchParams) => void = () => {},
  ): Promise<Response> {
    const start = await app.request("/api/auth/login");
    const signInCookie = cookiesFrom(start).join("; ");
    const authorize = start.headers.get("location") ?? "";
    const form = await fetch(authorize, {
      method: "POST",
      body: new URLSearchParams({ username, claims: JSON.stringify(claims) }),
      redirect: "manual",
    });
    const callback = new URL(form.headers.get("location") ?? "");
    expect(callback.origin + callback.pathname).toBe(`${PUBLIC_URL}/api/auth/callback`);
    tamper(callback.searchParams);
    return app.request(`${callback.pathname}${callback.search}`, {
      headers: { cookie: signInCookie, "accept-language": "es-CO,es;q=0.9" },
    });
  }
  const sessionOf = (res: Response) => cookiesFrom(res).find((c) => c.startsWith("nido_session=")) ?? "";

  beforeAll(async () => {
    oidc = await new GenericContainer(composeImage("oidc"))
      .withExposedPorts(8080)
      .withWaitStrategy(Wait.forHttp("/pocket-id/.well-known/openid-configuration", 8080))
      .start();
    db = createDatabase(testDb.appUrl);
    authDeps = {
      db,
      clock: { now: () => now },
      oidc: createOidc({
        issuer: `http://${oidc.getHost()}:${oidc.getMappedPort(8080)}/pocket-id`,
        clientId: "nido",
        clientSecret: "nido-secret",
      }),
      publicUrl: PUBLIC_URL,
      allowedEmails: [NICO.email, CAMI.email],
      sessionSecret: SECRET,
    };
    app = createApp({
      version: "test",
      readiness: createReadiness([]),
      sink: createEventSink({ stdout: () => {} }),
      auth: authDeps,
    });
  }, 60_000);
  afterAll(async () => {
    await db?.destroy();
    await oidc?.stop();
  });

  it("signs in through Pocket ID (code + PKCE) and GET /api/me works with the session cookie", async () => {
    const res = await login("sub-nico", NICO);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/");
    const me = await app.request("/api/me", { headers: { cookie: sessionOf(res) } });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ user: { displayName: "Nicolás", locale: "es" } });
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("nido_session=")) ?? "";
    expect(cookie).toMatch(/; HttpOnly/);
    expect(cookie).toMatch(/; SameSite=Lax/);
    expect(cookie).toMatch(/; Path=\//);
    expect(cookie).toMatch(/; Max-Age=2592000/);
  });

  it("refuses a callback whose state doesn't match the sign-in, or that has no sign-in cookie", async () => {
    const forged = await login("sub-nico", NICO, (search) => search.set("state", "forged-state"));
    expect(forged.headers.get("location")).toBe("/sign-in?error=signin_failed");
    expect(sessionOf(forged)).toBe("");
    const start = await app.request("/api/auth/login");
    const noCookie = await app.request(
      `/api/auth/callback?code=x&state=${new URL(start.headers.get("location") ?? "").searchParams.get("state")}`,
    );
    expect(noCookie.headers.get("location")).toBe("/sign-in?error=signin_failed");
  });

  it("on https uses __Host- cookies marked Secure", async () => {
    const httpsApp = createApp({
      version: "test",
      readiness: createReadiness([]),
      sink: createEventSink({ stdout: () => {} }),
      auth: { ...authDeps, publicUrl: "https://nido.example" },
    });
    const start = await httpsApp.request("/api/auth/login");
    const cookie = start.headers.getSetCookie().find((c) => c.startsWith("__Host-nido_signin=")) ?? "";
    expect(cookie).toMatch(/; Secure/);
    expect(cookie).toMatch(/; HttpOnly/);
    expect(cookie).toMatch(/; Path=\//);
  });

  it("puts the second user in the same Home", async () => {
    await login("sub-nico", NICO); // the first user (again, if an earlier test signed in already)
    const res = await login("sub-cami", CAMI);
    const me = (await (await app.request("/api/me", { headers: { cookie: sessionOf(res) } })).json()) as {
      workspaces: { kind: string; members: { displayName: string }[] }[];
    };
    expect(me.workspaces.find((w) => w.kind === "shared")?.members.map((m) => m.displayName)).toEqual([
      "Nicolás",
      "Camila",
    ]);
  });

  it("turns away an email that isn't allowlisted, with what the no-access screen needs", async () => {
    await login("sub-nico", NICO); // the screen names both household members
    await login("sub-cami", CAMI);
    const res = await login("sub-x", { email: "stranger@example.com", email_verified: true, name: "X" });
    expect(res.headers.get("location")).toBe("/sign-in?error=no_access");
    expect(sessionOf(res)).toBe("");
    const denied = await app.request("/api/auth/denied", { headers: { cookie: cookiesFrom(res).join("; ") } });
    expect(denied.status).toBe(200);
    expect(await denied.json()).toMatchObject({ email: "stranger@example.com", owner: "Nicolás", partner: "Camila" });
  });

  it("serves GET /api/me to a bearer token with the scope; 403 without it; 401 when revoked or expired", async () => {
    await login("sub-nico", NICO);
    const [user] = await queryRows<{ id: string }>(
      testDb.url,
      "select id from app.user_account where oidc_subject = 'sub-nico'",
    );
    const clock = { now: () => now };
    const make = (scopes: string[]) =>
      createApiToken(db, clock, { userId: user?.id ?? "", name: "smoke", client: "smoke", scopes, ttlDays: 30 });
    const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });

    const scoped = await make(["profile:read"]);
    expect((await app.request("/api/me", bearer(scoped))).status).toBe(200);
    expect((await app.request("/api/me", bearer(await make(["pages:read"])))).status).toBe(403);
    const revoked = await make(["profile:read"]);
    await revokeApiToken(db, clock, revoked);
    expect((await app.request("/api/me", bearer(revoked))).status).toBe(401);
    expect((await app.request("/api/me", bearer("nido_unknown"))).status).toBe(401);
    now = new Date("2031-02-15T00:00:00Z");
    expect((await app.request("/api/me", bearer(scoped))).status).toBe(401); // expired after 30 days
  });

  it("answers 401 without a session, and after 30 days without use", async () => {
    expect((await app.request("/api/me")).status).toBe(401);
    now = new Date("2031-03-01T00:00:00Z");
    const res = await login("sub-nico", NICO);
    now = new Date("2031-04-01T00:00:01Z");
    expect((await app.request("/api/me", { headers: { cookie: sessionOf(res) } })).status).toBe(401);
  });

  it("rejects cross-origin and header-less mutations; signs out a same-origin one", async () => {
    const session = sessionOf(await login("sub-nico", NICO));
    const post = (headers: Record<string, string>) =>
      app.request("/api/auth/logout", { method: "POST", headers: { cookie: session, ...headers } });
    expect((await post({ origin: "https://evil.example", "x-nido": "1" })).status).toBe(403);
    expect((await post({ origin: PUBLIC_URL })).status).toBe(403);
    const ok = await post({ origin: PUBLIC_URL, "x-nido": "1" });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ endSessionUrl: expect.stringContaining("/endsession") });
    expect((await app.request("/api/me", { headers: { cookie: session } })).status).toBe(401);
  });
});
