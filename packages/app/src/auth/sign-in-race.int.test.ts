import { createTestDatabase } from "@nido/testkit/integration";
import { queryRows } from "@nido/testkit/tooling";
import { describe, expect, inject, it } from "vitest";
import { createDatabase } from "../database.ts";
import { signIn } from "./sign-in.ts";

describe("signIn race", () => {
  it("two simultaneous first sign-ins create exactly one Home, shared by both", async () => {
    const fresh = await createTestDatabase(inject("integration"));
    const db = createDatabase(fresh.appUrl);
    try {
      const ctx = { db, allowedEmails: ["a@example.com", "b@example.com"], requestId: "race" };
      const results = await Promise.all([
        signIn(ctx, { sub: "a", email: "a@example.com", emailVerified: true, name: "A", locale: "es" }),
        signIn(ctx, { sub: "b", email: "b@example.com", emailVerified: true, name: "B", locale: "es" }),
      ]);
      expect(results.map((r) => r.kind)).toEqual(["ok", "ok"]);
      const homes = await queryRows<{ members: number }>(
        fresh.url,
        "select count(m.*)::int as members from app.workspace w join app.workspace_member m on m.workspace_id = w.id where w.kind = 'shared' group by w.id",
      );
      expect(homes).toEqual([{ members: 2 }]);
    } finally {
      await db.destroy();
      await fresh.drop();
    }
  });
});
