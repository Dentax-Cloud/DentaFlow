import { randomInt } from "crypto";

/**
 * Generates a cryptographically random, human-copyable temporary password.
 * Used by the superadmin "Reset password" action — guarantees at least one
 * lowercase, one uppercase, one digit, and one symbol, then fills the rest
 * from the full charset and shuffles, so it always passes typical password
 * policies while staying easy to read/copy (no ambiguous 0/O, 1/l/I).
 */
const LOWER = "abcdefghjkmnpqrstuvwxyz";
const UPPER = "ABCDEFGHJKMNPQRSTUVWXYZ";
const DIGITS = "23456789";
const SYMBOLS = "!@#$%^&*-_+=";
const ALL = LOWER + UPPER + DIGITS + SYMBOLS;

function pick(charset: string): string {
  return charset[randomInt(charset.length)];
}

export function generateSecurePassword(length = 14): string {
  const required = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)];
  const rest = Array.from({ length: Math.max(0, length - required.length) }, () => pick(ALL));
  const chars = [...required, ...rest];

  // Fisher-Yates shuffle so the required characters aren't always up front.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
