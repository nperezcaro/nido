import { describe, expect, it } from "vitest";
import type { Database } from "../index.ts";
import { createWorkspace } from "./create-workspace.ts";

// Validation happens before any database access: this database fails the test if it is touched.
const untouchable = new Proxy({} as Database, {
  get: () => {
    throw new Error("the database must not be used");
  },
});
const ctx = { db: untouchable, actor: { userId: "u", client: "web" as const, scopes: [] }, requestId: "r" };

describe("createWorkspace input", () => {
  it.each([
    ["a missing id", { name: "Casa" }],
    ["an id that is not a UUIDv7", { id: "123e4567-e89b-42d3-a456-426614174000", name: "Casa" }],
    ["an empty name", { id: "01937b2e-0000-7000-8000-000000000a01", name: "   " }],
    ["a name over 80 characters", { id: "01937b2e-0000-7000-8000-000000000a01", name: "x".repeat(81) }],
  ])("rejects %s", async (_, input) => {
    await expect(createWorkspace(ctx, input)).rejects.toThrow();
    await expect(createWorkspace(ctx, input)).rejects.not.toThrow(/must not be used/);
  });
});
