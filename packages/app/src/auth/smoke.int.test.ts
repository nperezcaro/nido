import { useTestDatabase } from "@nido/testkit/integration";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fixedClock } from "../clock.ts";
import { createDatabase, type Database } from "../database.ts";
import { resolveApiToken } from "./api-tokens.ts";
import { getMe } from "./me.ts";
import { signIn } from "./sign-in.ts";
import { createSmokeToken } from "./smoke.ts";

describe("createSmokeToken", () => {
  const testDb = useTestDatabase();
  let db: Database;
  beforeAll(() => {
    db = createDatabase(testDb.appUrl);
  });
  afterAll(() => db?.destroy());

  it("creates (once) a smoke user with only its own Personal workspace, even with Hogar in place", async () => {
    const clock = fixedClock("2031-01-01T00:00:00Z");
    const member = {
      sub: "sub-nico",
      email: "nicolas@example.com",
      emailVerified: true,
      name: "Nicolás",
      locale: "es" as const,
    };
    expect(await signIn({ db, allowedEmails: [member.email], requestId: "req-smoke" }, member)).toMatchObject({
      kind: "ok",
    });
    const first = await createSmokeToken(db, clock);
    const second = await createSmokeToken(db, clock);
    const a = await resolveApiToken(db, clock, first);
    const b = await resolveApiToken(db, clock, second);
    expect(a).toMatchObject({ client: "smoke", scopes: ["profile:read"] });
    expect(b?.userId).toBe(a?.userId);
    const me = await getMe(db, a?.userId ?? "");
    expect(me.workspaces.map((w) => w.kind)).toEqual(["personal"]);
  });
});
