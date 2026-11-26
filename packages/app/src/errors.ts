// Errors use cases throw on purpose; adapters map them (HTTP status, MCP error, job outcome).

/** The caller-chosen id already belongs to something the actor can't reuse. */
export class ConflictError extends Error {
  readonly code = "conflict";
}
