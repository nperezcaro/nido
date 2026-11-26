import { describe, expect, it } from "vitest";
import { apiFetch } from "./client.ts";

describe("apiFetch", () => {
  const capture = () => {
    const calls: { method: string; headers: Headers }[] = [];
    const fake = (async (_: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ method: init?.method ?? "", headers: new Headers(init?.headers) });
      return new Response("{}");
    }) as typeof fetch;
    return { calls, fake };
  };

  it("adds X-Nido to mutations only", async () => {
    const { calls, fake } = capture();
    await apiFetch("/api/x", {}, fake);
    await apiFetch("/api/x", { method: "post" }, fake);
    expect(calls.map((c) => [c.method, c.headers.get("x-nido")])).toEqual([
      ["GET", null],
      ["POST", "1"],
    ]);
  });
});
