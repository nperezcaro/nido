// Who is acting (ADR-018). Built once per request by the auth middleware, from the session cookie or a bearer
// token, and passed to every use case. `client` ends up on every audit row and wide event.

export type Client = "web" | "mcp" | "job" | "sync" | "smoke" | "automation";

export interface Actor {
  userId: string;
  client: Client;
  /** Name of the agent or integration, e.g. "Claude" for an MCP client. */
  clientName?: string;
  /** Token scopes (`pages:read`, …); web sessions get all of them. Effective permission = scopes ∩ workspace role. */
  scopes: readonly string[];
}
