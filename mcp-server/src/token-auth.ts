import { timingSafeEqual } from "node:crypto";

/**
 * Compare a provided token against an expected token in constant time.
 */
export function isTokenMatch(
  providedToken: string | null | undefined,
  expectedToken: string,
): boolean {
  if (!providedToken) {
    return false;
  }

  const provided = Buffer.from(providedToken, "utf8");
  const expected = Buffer.from(expectedToken, "utf8");
  if (provided.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(provided, expected);
}
