# ADR-008 Authentication via Pocket ID (OIDC); server-side sessions

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Context.** The homelab already runs Pocket ID with passkeys.

**Decision.** OIDC authorization code + PKCE (`openid-client`). A confidential client with verified email required, following the homelab's Pocket ID notes. Users are allowed by email allowlist, plus a Pocket ID group `nido` on the client if Pocket ID supports it. Sign-out ends the Pocket ID session only if its discovery document lists `end_session_endpoint` (checked in N0-14); otherwise it ends Nido's session and says so. Sessions are stored server-side (hashed token) with a `__Host-` cookie, 30-day rolling. Hashed, scoped **API tokens** (`api_token`) serve non-browser clients: the smoke-test user now, MCP clients in Phase 8 (ADR-018). One middleware turns a cookie or a bearer token into the same `Actor`.

**Consequences.** Nido stores no passwords and gets passkeys for free. If Pocket ID is down, nobody can sign in, but existing sessions keep working. Automated E2E tests use a mock OIDC server.

## Addendum 2026-11-26: Phase 0 findings (N0-14)

- **Group restriction: supported.** Pocket ID OIDC clients have *Allowed User Groups*; a new client allows nobody
  until groups are set. Nido's client gets the group `nido` (plus Nido's own email allowlist, `NIDO_ALLOWED_EMAILS`).
- **`end_session_endpoint`: to confirm on the homelab instance.** Pocket ID's documentation doesn't say; the mock
  OIDC server used locally lists one. Nido reads it from the discovery document at runtime: when present, sign-out and
  the no-access screen offer «Cambiar de cuenta» (RP-initiated logout); when absent, «Cerrar sesión en Nido» ends only
  Nido's session. No code change is needed either way; only the wording follows the instance.
- **As built:** authorization code + PKCE with `openid-client` 6 (lazy discovery, so Nido starts while Pocket ID is
  down); state, nonce and verifier travel in an AES-GCM-encrypted 10-minute cookie; sessions are `__Host-nido_session`
  on https (`nido_session` on plain-http local stacks, where `__Host-` cookies can't be set), 30-day rolling, touched at
  most every 5 minutes; API tokens (`nido_…`) are hashed, scoped, expiring and revocable; `GET /api/me` needs
  `profile:read` (browser sessions have every scope); cookie-authenticated mutations need `Origin` = `PUBLIC_URL` and
  `X-Nido: 1`.
