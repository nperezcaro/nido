// Throwaway (N0-16 acceptance): a deliberately failing test to show branch protection blocks the merge. Never merged.
import { expect, test } from "vitest";

test("CI probe: this test fails on purpose", () => {
  expect(1 + 1).toBe(3);
});
