import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventSink } from "@nido/app";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { createReadiness } from "./readiness.ts";

// The built web app (apps/web/dist) served by nido-server in the image (architecture.md §2).
describe("web app files", () => {
  let root: string;
  let dir: string;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "nido-web-"));
    dir = join(root, "dist");
    mkdirSync(join(dir, "assets"), { recursive: true });
    writeFileSync(join(dir, "index.html"), "<!doctype html><title>Nido</title>");
    writeFileSync(join(dir, "sw.js"), "self.skipWaiting()");
    writeFileSync(join(dir, "manifest.webmanifest"), "{}");
    writeFileSync(join(dir, "assets", "index-abc123.js"), "console.info(1)");
    writeFileSync(join(root, "secret.txt"), "outside the web root");
    app = createApp({
      version: "x",
      readiness: createReadiness([]),
      sink: createEventSink({ stdout: () => {} }),
      web: { dir },
    });
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("serves index.html at / and for app routes, never cached without revalidation", async () => {
    for (const path of ["/", "/sign-in", "/w/123/p/456"]) {
      const res = await app.request(path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get("content-type"), path).toMatch(/^text\/html/);
      expect(res.headers.get("cache-control"), path).toBe("no-cache");
      expect(await res.text(), path).toContain("<title>Nido</title>");
    }
  });

  it("caches hashed assets for a year", async () => {
    const res = await app.request("/assets/index-abc123.js");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/javascript/);
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  });

  it("revalidates the service worker and the manifest on every load", async () => {
    for (const path of ["/sw.js", "/manifest.webmanifest"]) {
      const res = await app.request(path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get("cache-control"), path).toBe("no-cache");
    }
  });

  it("answers 404 for a missing file instead of the app page", async () => {
    for (const path of ["/assets/gone-999.js", "/missing.png"]) {
      const res = await app.request(path);
      expect(res.status, path).toBe(404);
      expect(res.headers.get("content-type"), path).not.toMatch(/^text\/html/);
    }
  });

  it("keeps /api JSON: unknown API routes are 404 JSON, not the app page", async () => {
    const res = await app.request("/api/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  it("never serves files outside its directory", async () => {
    for (const path of ["/../secret.txt", "/%2e%2e/secret.txt", "/assets/..%2f..%2fsecret.txt"]) {
      const res = await app.request(path);
      expect(await res.text(), path).not.toContain("outside the web root");
    }
  });

  it("answers HEAD like GET, without a body", async () => {
    const res = await app.request("/", { method: "HEAD" });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("");
  });

  it("doesn't serve the web app for other methods", async () => {
    expect((await app.request("/sign-in", { method: "POST" })).status).toBe(404);
  });
});
