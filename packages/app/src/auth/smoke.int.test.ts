import { useTestDatabase } from "@nido/testkit/integration";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fixedClock } from "../clock.ts";
import { createDatabase, type Database } from "../database.ts";
import { resolveApiToken } from "./api-tokens.ts";
import { getMe } from "./me.ts";
import { createSmokeToken } from "./smoke.ts";

describe("createSmokeToken", () => {
  const testDb = useTestDatabase();
  let db: Database;
  beforeAll(() => {
    db = createDatabase(testDb.appUrl);
  });
  afterAll(() => db?.destroy());

  it("creates (once) a smoke user with only its own Personal workspace, and a smoke-client token for /api/me", async () => {
    const clock = fixedClock("2031-01-01T00:00:00Z");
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
