import { seededRandom } from "@nido/testkit";
import { describe, expect, it } from "vitest";
import { isValidKey, keyBetween } from "./ordering.ts";

// Keys must order byte-wise (Postgres `collate "C"`). For ASCII, JS `<` on strings is exactly that.
const byteOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

describe("keyBetween", () => {
  it("creates a first key when the list is empty", () => {
    const key = keyBetween(null, null);
    expect(isValidKey(key)).toBe(true);
  });

  it("creates a key after the last one", () => {
    const a = keyBetween(null, null);
    const b = keyBetween(a, null);
    expect(b > a).toBe(true);
  });

  it("creates a key before the first one", () => {
    const b = keyBetween(null, null);
    const a = keyBetween(null, b);
    expect(a < b).toBe(true);
  });

  it("creates a key strictly between two neighbours", () => {
    const a = keyBetween(null, null);
    const c = keyBetween(a, null);
    const b = keyBetween(a, c);
    expect(a < b && b < c).toBe(true);
  });

  it("uses only digits and ASCII letters", () => {
    const random = seededRandom(1);
    let key: string | null = null;
    for (let i = 0; i < 200; i++) {
      key = keyBetween(key, null, random);
      expect(key).toMatch(/^[0-9A-Za-z]+$/);
    }
  });

  it("rejects neighbours that are out of order or equal", () => {
    const a = keyBetween(null, null);
    const b = keyBetween(a, null);
    expect(() => keyBetween(b, a)).toThrow(/order/);
    expect(() => keyBetween(a, a)).toThrow(/order/);
  });

  it("rejects malformed keys", () => {
    expect(() => keyBetween("", null)).toThrow(/invalid/);
    expect(() => keyBetween("a0!", null)).toThrow(/invalid/);
    expect(() => keyBetween(null, "a00")).toThrow(/invalid/); // trailing zero: two spellings of one position
  });

  it("is deterministic for a given random source", () => {
    const a = keyBetween(null, null, seededRandom(5));
    const b = keyBetween(null, null, seededRandom(5));
    expect(a).toBe(b);
  });
});

describe("ordering invariants", () => {
  it("keeps a strict order across 10 000 random inserts", () => {
    const random = seededRandom(20261125);
    const keys: string[] = [];
    const misplaced: { before: string | null; key: string; after: string | null }[] = [];
    for (let i = 0; i < 10_000; i++) {
      const at = Math.floor(random() * (keys.length + 1));
      const before = keys[at - 1] ?? null;
      const after = keys[at] ?? null;
      const key = keyBetween(before, after, random);
      // Plain comparisons in the loop (an expect per step is slow under coverage); one assertion at the end.
      if ((before !== null && key <= before) || (after !== null && key >= after))
        misplaced.push({ before, key, after });
      keys.splice(at, 0, key);
    }
    expect(misplaced).toEqual([]);
    expect([...keys].sort(byteOrder)).toEqual(keys);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.every(isValidKey)).toBe(true);
  });

  it("never collides when two clients insert between the same neighbours", () => {
    const clientA = seededRandom(1);
    const clientB = seededRandom(2);
    const shared = seededRandom(3);
    const collisions: string[] = [];
    let before: string | null = null;
    let after: string | null = null;
    for (let i = 0; i < 10_000; i++) {
      const a = keyBetween(before, after, clientA);
      const b = keyBetween(before, after, clientB);
      if (a === b) collisions.push(a);
      // Move to a new random pair of neighbours around the keys just created.
      const [lo, hi] = a < b ? [a, b] : [b, a];
      if (shared() < 0.5) after = hi;
      else before = lo;
      if (shared() < 0.1) {
        before = null;
        after = null;
      }
    }
    expect(collisions).toEqual([]);
  });

  it("keeps keys short when appending, the most common edit", () => {
    const random = seededRandom(9);
    let key: string | null = null;
    let longest = 0;
    for (let i = 0; i < 10_000; i++) {
      key = keyBetween(key, null, random);
      longest = Math.max(longest, key.length);
    }
    expect(longest).toBeLessThanOrEqual(12);
  });

  it("keeps keys short when prepending", () => {
    const random = seededRandom(10);
    let key: string | null = null;
    let longest = 0;
    for (let i = 0; i < 10_000; i++) {
      key = keyBetween(null, key, random);
      longest = Math.max(longest, key.length);
    }
    expect(longest).toBeLessThanOrEqual(12);
  });
});

describe("integer part boundaries", () => {
  const fixed = (): number => 0.5;

  it("rejects a key whose first character is not a letter", () => {
    expect(() => keyBetween("0a", null)).toThrow(/invalid/);
  });

  it("rejects the lowest integer on its own, since nothing could go before it", () => {
    expect(isValidKey(`A${"0".repeat(26)}`)).toBe(false);
  });

  it("carries from the negative into the positive range when appending", () => {
    expect(keyBetween("Zz", null, fixed).startsWith("a0")).toBe(true);
  });

  it("shortens a negative integer when it carries upwards", () => {
    expect(keyBetween("Yzz", null, fixed).startsWith("Z0")).toBe(true);
  });

  it("shortens a positive integer when it borrows downwards", () => {
    expect(keyBetween(null, "b00", fixed).startsWith("az")).toBe(true);
  });

  it("crosses from the positive into the negative range when prepending", () => {
    expect(keyBetween(null, "a0", fixed).startsWith("Zz")).toBe(true);
  });

  it("falls back to a fraction once the largest integer is used", () => {
    const largest = `z${"z".repeat(26)}`;
    const key = keyBetween(largest, null, fixed);
    expect(key > largest && key.startsWith(largest)).toBe(true);
  });

  it("falls back to a fraction below the lowest integer", () => {
    const lowest = `A${"0".repeat(26)}`;
    const after = `${lowest}V`;
    const key = keyBetween(null, after, fixed);
    expect(key < after && key.startsWith(lowest)).toBe(true);
    const beforeLowestPlusOne = keyBetween(null, `A${"0".repeat(25)}1`, fixed);
    expect(beforeLowestPlusOne.startsWith(lowest)).toBe(true);
    expect(isValidKey(beforeLowestPlusOne)).toBe(true);
  });
});
