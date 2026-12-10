import { describe, expect, it } from "vitest";
import { seal, unseal } from "./sealed.ts";

const SECRET = "a-session-secret-that-is-long-enough-123";

describe("seal / unseal", () => {
  it("round-trips a value until it expires", () => {
    const sealed = seal(SECRET, { state: "s" }, 1000, 0);
    expect(unseal(SECRET, sealed, 999)).toEqual({ state: "s" });
    expect(unseal(SECRET, sealed, 1000)).toBeNull();
  });
  it("rejects a tampered value or another secret", () => {
    const sealed = seal(SECRET, { state: "s" }, 1000, 0);
    expect(unseal(SECRET, `${sealed.slice(0, -2)}AA`, 1)).toBeNull();
    expect(unseal("another-secret-that-is-long-enough-12345", sealed, 1)).toBeNull();
    expect(unseal(SECRET, undefined)).toBeNull();
  });
});
