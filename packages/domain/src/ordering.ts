// Fractional ordering keys (ADR-003). A key sorts byte-wise (Postgres `collate "C"`) between its neighbours, so
// moving an item rewrites one row. Format, after rocicorp's fractional-indexing: an integer part (a head letter that
// encodes its length, then base-62 digits) followed by an optional base-62 fraction with no trailing "0". The integer
// part keeps keys short for appends and prepends; the fraction makes room between any two keys.
// Every key ends with a random tail (jitter), so two clients inserting between the same neighbours at the same time
// get different keys.

/** Returns a number in [0, 1), like `Math.random`. Injected so tests are deterministic. */
export type Random = () => number;

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;
const ZERO = "a0";
/** The lowest integer part. It cannot be a key on its own, or nothing could ever be inserted before it. */
const SMALLEST_INTEGER = `A${"0".repeat(26)}`;
const TAIL_LENGTH = 5;

/** A key for an item between `before` and `after`; `null` means the start or the end of the list. */
export function keyBetween(before: string | null, after: string | null, random: Random = Math.random): string {
  if (before !== null) assertValid(before);
  if (after !== null) assertValid(after);
  if (before !== null && after !== null && before >= after) {
    throw new RangeError(`keys out of order: "${before}" must sort before "${after}"`);
  }
  return baseBetween(before, after) + tail(random);
}

export function isValidKey(key: string): boolean {
  if (key.length === 0 || key === SMALLEST_INTEGER) return false;
  for (const char of key) if (!DIGITS.includes(char)) return false;
  const length = integerLength(key.charAt(0));
  if (length === null || length > key.length) return false;
  return !key.endsWith("0") || key.length === length;
}

function assertValid(key: string): void {
  if (!isValidKey(key)) throw new RangeError(`invalid order key: "${key}"`);
}

/**
 * A key strictly between the two (already validated, ordered) keys, without jitter. The result is never a prefix of
 * `after`, so appending any tail keeps it below `after`.
 */
function baseBetween(before: string | null, after: string | null): string {
  if (before === null && after === null) return ZERO;

  if (before === null) {
    const [integer, fraction] = split(after as string);
    if (integer === SMALLEST_INTEGER) return integer + midpoint("", fraction);
    const lower = decrementInteger(integer);
    return lower === null || lower === SMALLEST_INTEGER ? SMALLEST_INTEGER + midpoint("", null) : lower;
  }

  const [integer, fraction] = split(before);
  if (after === null) {
    const higher = incrementInteger(integer);
    return higher === null ? integer + midpoint(fraction, null) : higher;
  }

  const [afterInteger, afterFraction] = split(after);
  if (integer === afterInteger) return integer + midpoint(fraction, afterFraction);
  const higher = incrementInteger(integer);
  if (higher !== null && higher < after && !after.startsWith(higher)) return higher;
  return integer + midpoint(fraction, null);
}

/** A fraction strictly between `a` and `b` (`null` = 1). Never returns a prefix of `b`. */
function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    let n = 0;
    while (n < b.length && (a.charAt(n) || "0") === b.charAt(n)) n++;
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const low = a.length > 0 ? digit(a.charAt(0)) : 0;
  const high = b !== null ? digit(b.charAt(0)) : BASE;
  if (high - low > 1) return DIGITS.charAt(Math.round((low + high) / 2));
  return DIGITS.charAt(low) + midpoint(a.slice(1), null);
}

function tail(random: Random): string {
  let out = "";
  for (let i = 0; i < TAIL_LENGTH - 1; i++) out += DIGITS.charAt(Math.floor(random() * BASE));
  return out + DIGITS.charAt(1 + Math.floor(random() * (BASE - 1)));
}

function split(key: string): [integer: string, fraction: string] {
  const length = integerLength(key.charAt(0)) as number;
  return [key.slice(0, length), key.slice(length)];
}

/** Total length (head + digits) of an integer part, from its head letter: a→2 … z→27, Z→2 … A→27. */
function integerLength(head: string): number | null {
  if (head >= "a" && head <= "z") return head.charCodeAt(0) - "a".charCodeAt(0) + 2;
  if (head >= "A" && head <= "Z") return "Z".charCodeAt(0) - head.charCodeAt(0) + 2;
  return null;
}

function incrementInteger(integer: string): string | null {
  const head = integer.charAt(0);
  const digits = [...integer.slice(1)];
  for (let i = digits.length - 1; i >= 0; i--) {
    const d = digit(digits[i] as string);
    if (d < BASE - 1) {
      digits[i] = DIGITS.charAt(d + 1);
      return head + digits.join("");
    }
    digits[i] = "0";
  }
  if (head === "Z") return ZERO;
  if (head === "z") return null;
  const nextHead = String.fromCharCode(head.charCodeAt(0) + 1);
  if (nextHead > "a") digits.push("0");
  else digits.pop();
  return nextHead + digits.join("");
}

function decrementInteger(integer: string): string | null {
  const head = integer.charAt(0);
  const digits = [...integer.slice(1)];
  for (let i = digits.length - 1; i >= 0; i--) {
    const d = digit(digits[i] as string);
    if (d > 0) {
      digits[i] = DIGITS.charAt(d - 1);
      return head + digits.join("");
    }
    digits[i] = "z";
  }
  if (head === "a") return "Zz";
  if (head === "A") return null;
  const previousHead = String.fromCharCode(head.charCodeAt(0) - 1);
  if (previousHead < "Z") digits.push("z");
  else digits.pop();
  return previousHead + digits.join("");
}

function digit(char: string): number {
  return DIGITS.indexOf(char);
}
