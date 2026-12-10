import { describe, expect, it } from "vitest";
import { MiB, maxUploadBytes } from "./uploads.ts";

describe("maxUploadBytes (decision-log P30)", () => {
  it.each(["image/jpeg", "image/png", "image/heic", "image/webp", "IMAGE/GIF"])("allows 30 MiB for %s", (mime) => {
    expect(maxUploadBytes(mime)).toBe(30 * MiB);
  });

  it.each(["application/pdf", "text/plain", "video/mp4", "", "application/octet-stream"])(
    "allows 95 MiB for %s",
    (mime) => {
      expect(maxUploadBytes(mime)).toBe(95 * MiB);
    },
  );

  it("stays under Cloudflare's 100 MB request limit and app.blob's byte_size check", () => {
    expect(maxUploadBytes("application/pdf")).toBeLessThan(100 * MiB);
  });
});
