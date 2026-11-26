import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

describe("GET /healthz", () => {
  it("answers 200 with the service name and version", async () => {
    const app = createApp({ version: "test-sha" });
    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", service: "nido-server", version: "test-sha" });
  });

  it("is not cached by proxies or the browser", async () => {
    const res = await createApp({ version: "x" }).request("/healthz");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("unknown routes", () => {
  it("answer 404 as JSON", async () => {
    const res = await createApp({ version: "x" }).request("/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });
});
