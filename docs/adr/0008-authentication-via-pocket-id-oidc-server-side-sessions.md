# ADR-008 Authentication via Pocket ID (OIDC); server-side sessions

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Context.** The homelab already runs Pocket ID with passkeys.

**Decision.** OIDC authorization code + PKCE (`openid-client`). A confidential client with verified email required, following the homelab's Pocket ID notes. Users are allowed by email allowlist, plus a Pocket ID group `nido` on the client if Pocket ID supports it. Sign-out ends the Pocket ID session only if its discovery document lists `end_session_endpoint` (checked in N0-14); otherwise it ends Nido's session and says so. Sessions are stored server-side (hashed token) with a `__Host-` cookie, 30-day rolling. Hashed, scoped **API tokens** (`api_token`) serve non-browser clients: the smoke-test user now, MCP clients in Phase 8 (ADR-018). One middleware turns a cookie or a bearer token into the same `Actor`.

**Consequences.** Nido stores no passwords and gets passkeys for free. If Pocket ID is down, nobody can sign in, but existing sessions keep working. Automated E2E tests use a mock OIDC server.
