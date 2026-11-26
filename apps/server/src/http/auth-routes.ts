// Sign-in with Pocket ID (architecture.md "Sign-in"), sign-out, and GET /api/me.
import {
  type Clock,
  createSession,
  currentEvent,
  type Database,
  endSession,
  getMe,
  homeMemberNames,
  signIn,
} from "@nido/app";
import { pickLocale } from "@nido/i18n";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { type AppEnv, authenticate, csrf, requireScope } from "../auth/middleware.ts";
import type { Oidc, Transaction } from "../auth/oidc.ts";
import { seal, unseal } from "../auth/sealed.ts";

export interface AuthDeps {
  db: Database;
  clock: Clock;
  oidc: Oidc;
  publicUrl: string;
  allowedEmails: string[];
  sessionSecret: string;
}

const TEN_MINUTES = 10 * 60_000;
const THIRTY_DAYS_S = 30 * 24 * 60 * 60;

/** `__Host-` cookies need HTTPS; local http (and WebKit on http://localhost) gets plain names. */
export function cookieNames(publicUrl: string) {
  const secure = publicUrl.startsWith("https://");
  const prefix = secure ? "__Host-" : "";
  return { secure, session: `${prefix}nido_session`, signIn: `${prefix}nido_signin`, denied: `${prefix}nido_denied` };
}

export function authRoutes(deps: AuthDeps): Hono<AppEnv> {
  const names = cookieNames(deps.publicUrl);
  const cookie = { httpOnly: true, secure: names.secure, sameSite: "Lax" as const, path: "/" };
  const redirectUri = `${deps.publicUrl}/api/auth/callback`;
  const app = new Hono<AppEnv>();

  app.use("/api/*", csrf(deps.publicUrl));
  app.use("/api/*", authenticate({ db: deps.db, clock: deps.clock, cookieName: names.session }));

  app.get("/api/auth/login", async (c) => {
    const { url, transaction } = await deps.oidc.start(redirectUri);
    setCookie(c, names.signIn, seal(deps.sessionSecret, transaction, TEN_MINUTES), { ...cookie, maxAge: 600 });
    return c.redirect(url, 302);
  });

  app.get("/api/auth/callback", async (c) => {
    const transaction = unseal<Transaction>(deps.sessionSecret, getCookie(c, names.signIn));
    deleteCookie(c, names.signIn, cookie);
    const failed = () => c.redirect("/sign-in?error=signin_failed", 303);
    if (!transaction || c.req.query("error")) return failed();

    let identity: Awaited<ReturnType<Oidc["finish"]>>;
    try {
      identity = await deps.oidc.finish(new URL(`${redirectUri}${new URL(c.req.url).search}`), transaction);
    } catch (error) {
      currentEvent()?.recordError(error);
      return failed();
    }
    const languages = (c.req.header("accept-language") ?? "").split(",").map((l) => l.split(";")[0]?.trim() ?? "");
    const result = await signIn(
      { db: deps.db, allowedEmails: deps.allowedEmails, requestId: currentEvent()?.requestId ?? "" },
      { ...identity, locale: pickLocale(languages) },
    );
    currentEvent()?.set("auth.outcome", result.kind);
    if (result.kind === "denied") {
      setCookie(c, names.denied, seal(deps.sessionSecret, { email: result.email }, TEN_MINUTES), {
        ...cookie,
        maxAge: 600,
      });
      return c.redirect("/sign-in?error=no_access", 303);
    }
    if (result.kind !== "ok") return failed();

    const token = await createSession(deps.db, deps.clock, {
      userId: result.userId,
      ...(c.req.header("user-agent") ? { userAgent: c.req.header("user-agent") } : {}),
    });
    setCookie(c, names.session, token, { ...cookie, maxAge: THIRTY_DAYS_S });
    return c.redirect("/", 303);
  });

  // The no-access screen (S1): who you signed in as, who Nido is for, and whether Pocket ID can sign you out.
  app.get("/api/auth/denied", async (c) => {
    const denied = unseal<{ email: string }>(deps.sessionSecret, getCookie(c, names.denied));
    if (!denied) return c.json({ error: "not_found" }, 404);
    const [owner = null, partner = null] = await homeMemberNames(deps.db);
    const endSessionUrl = await deps.oidc.endSessionUrl(`${deps.publicUrl}/sign-in`).catch(() => null);
    return c.json({ email: denied.email, owner, partner, endSessionUrl });
  });

  app.post("/api/auth/logout", async (c) => {
    const token = getCookie(c, names.session);
    if (token) await endSession(deps.db, token);
    deleteCookie(c, names.session, cookie);
    const endSessionUrl = await deps.oidc.endSessionUrl(`${deps.publicUrl}/sign-in`).catch(() => null);
    return c.json({ endSessionUrl });
  });

  app.get("/api/me", requireScope("profile:read"), async (c) => {
    const actor = c.get("actor");
    return c.json(await getMe(deps.db, actor?.userId ?? ""));
  });

  return app;
}
