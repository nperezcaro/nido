import { describe, expect, it } from "vitest";
import { composeImage } from "./images.ts";

const compose = `
services:
  postgres:
    image: postgres:18.6-trixie@sha256:aaa
    environment:
      X: y
  garage:
    image: dxflrs/garage:v2.5.0@sha256:bbb
`;

describe("composeImage", () => {
  it("returns the pinned image of a compose service", () => {
    expect(composeImage("postgres", compose)).toBe("postgres:18.6-trixie@sha256:aaa");
    expect(composeImage("garage", compose)).toBe("dxflrs/garage:v2.5.0@sha256:bbb");
  });

  it("fails for an unknown service", () => {
    expect(() => composeImage("redis", compose)).toThrow(/redis/);
  });

  it("reads the real docker/compose.yaml by default, which pins every image by digest", () => {
    expect(composeImage("postgres")).toMatch(/^postgres:18\.[0-9.]+-\w+@sha256:[0-9a-f]{64}$/);
    expect(composeImage("garage")).toMatch(/^dxflrs\/garage:v[0-9.]+@sha256:[0-9a-f]{64}$/);
  });
});
