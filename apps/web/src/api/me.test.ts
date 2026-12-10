import { describe, expect, it } from "vitest";
import { meFixture } from "../test/fixtures.ts";
import { fetchMe } from "./me.ts";

const respond = (status: number, body?: unknown): typeof fetch =>
  (async () => new Response(body === undefined ? null : JSON.stringify(body), { status })) as typeof fetch;

describe("fetchMe", () => {
  it("returns the parsed user and workspaces", async () => {
    expect(await fetchMe(respond(200, meFixture()))).toEqual(meFixture());
  });
  it("returns null when signed out", async () => {
    expect(await fetchMe(respond(401))).toBeNull();
  });
  it("throws on other failures and on a malformed body", async () => {
    await expect(fetchMe(respond(500))).rejects.toThrow(/500/);
    await expect(fetchMe(respond(200, { user: {} }))).rejects.toThrow();
  });
});
