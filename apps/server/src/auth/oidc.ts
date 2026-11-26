// OIDC authorization code + PKCE against Pocket ID (ADR-008) with openid-client. Discovery is lazy, so the server
// starts even if the identity provider is down (existing sessions keep working). Plain-http issuers are allowed only
// because the local mock OIDC server is http; production uses https.
import * as client from "openid-client";

export interface Transaction {
  state: string;
  nonce: string;
  verifier: string;
}

export interface VerifiedIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

export interface Oidc {
  start(redirectUri: string): Promise<{ url: string; transaction: Transaction }>;
  finish(callbackUrl: URL, transaction: Transaction): Promise<VerifiedIdentity>;
  /** Pocket ID's RP-initiated logout URL, when its discovery document lists `end_session_endpoint`. */
  endSessionUrl(postLogoutRedirectUri: string): Promise<string | null>;
}

export function createOidc(options: { issuer: string; clientId: string; clientSecret: string }): Oidc {
  let discovered: Promise<client.Configuration> | undefined;
  const config = () => {
    discovered ??= client
      .discovery(
        new URL(options.issuer),
        options.clientId,
        options.clientSecret,
        undefined,
        options.issuer.startsWith("http://") ? { execute: [client.allowInsecureRequests] } : undefined,
      )
      .catch((error: unknown) => {
        discovered = undefined; // retry on the next sign-in
        throw error;
      });
    return discovered;
  };

  return {
    async start(redirectUri) {
      const transaction = {
        state: client.randomState(),
        nonce: client.randomNonce(),
        verifier: client.randomPKCECodeVerifier(),
      };
      const url = client.buildAuthorizationUrl(await config(), {
        redirect_uri: redirectUri,
        scope: "openid email profile",
        code_challenge: await client.calculatePKCECodeChallenge(transaction.verifier),
        code_challenge_method: "S256",
        state: transaction.state,
        nonce: transaction.nonce,
      });
      return { url: url.href, transaction };
    },
    async finish(callbackUrl, transaction) {
      const tokens = await client.authorizationCodeGrant(await config(), callbackUrl, {
        pkceCodeVerifier: transaction.verifier,
        expectedState: transaction.state,
        expectedNonce: transaction.nonce,
      });
      const claims = tokens.claims();
      if (!claims?.sub || typeof claims.email !== "string") throw new Error("the ID token has no subject or email");
      const name = [claims.name, claims.preferred_username, claims.given_name].find((n) => typeof n === "string");
      return {
        sub: claims.sub,
        email: claims.email,
        emailVerified: claims.email_verified === true,
        ...(typeof name === "string" ? { name } : {}),
      };
    },
    async endSessionUrl(postLogoutRedirectUri) {
      const c = await config();
      if (!c.serverMetadata().end_session_endpoint) return null;
      return client.buildEndSessionUrl(c, { post_logout_redirect_uri: postLogoutRedirectUri }).href;
    },
  };
}
