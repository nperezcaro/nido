// One auth middleware (ADR-008/ADR-018): a bearer token or the session cookie becomes the same Actor. Web sessions
// carry every scope; tokens carry theirs (effective rights = scopes ∩ workspace role, checked in use cases).
// CSRF: cookie-authenticated mutations need Origin = PUBLIC_URL and an `X-Nido: 1` header; bearer requests carry no
// ambient credentials, so they are exempt.
import { type Actor, type Clock, currentEvent, type Database, resolveApiToken, resolveSession } from "@nido/app";
import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";

export type AppEnv = { Variables: { actor: Actor | null } };
export const ALL_SCOPES = "*";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function authenticate(deps: { db: Database; clock: Clock; cookieName: string }): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    let actor: Actor | null = null;
    const header = c.req.header("authorization");
    if (header?.toLowerCase().startsWith("bearer ")) {
      const token = await resolveApiToken(deps.db, deps.clock, header.slice(7).trim());
      if (!token) return c.json({ error: "unauthorized" }, 401);
      actor = { userId: token.userId, client: token.client, scopes: token.scopes };
    } else {
      const cookie = getCookie(c, deps.cookieName);
      const session = cookie ? await resolveSession(deps.db, deps.clock, cookie) : null;
      if (session) actor = { userId: session.userId, client: "web", scopes: [ALL_SCOPES] };
    }
    if (actor) {
      currentEvent()?.set("user.id", actor.userId);
      currentEvent()?.set("client", actor.client);
    }
    c.set("actor", actor);
    return next();
  };
}

/** 401 without an actor; 403 when the actor's scopes don't include `scope`. */
export function requireScope(scope: string): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const actor = c.get("actor");
    if (!actor) return c.json({ error: "unauthorized" }, 401);
    if (!actor.scopes.includes(ALL_SCOPES) && !actor.scopes.includes(scope)) return c.json({ error: "forbidden" }, 403);
    return next();
  };
}

export function csrf(publicUrl: string): MiddlewareHandler<AppEnv> {
  const origin = new URL(publicUrl).origin;
  return async (c, next) => {
    if (SAFE_METHODS.has(c.req.method) || c.req.header("authorization")?.toLowerCase().startsWith("bearer ")) {
      return next();
    }
    if (c.req.header("origin") !== origin || c.req.header("x-nido") !== "1") return c.json({ error: "csrf" }, 403);
    return next();
  };
}
