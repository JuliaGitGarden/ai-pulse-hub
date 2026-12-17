import { timingSafeEqual } from "node:crypto";

const PLACEHOLDER_CRON_SECRET = "replace-with-32-byte-random-hex-secret";

/**
 * Verifies `Authorization: Bearer <CRON_SECRET>` in constant time.
 * Rejects missing, malformed, or template-placeholder secrets.
 */
export function verifyCronSecretHeader(authHeader: string | null): boolean {
  const configured = process.env.CRON_SECRET?.trim();
  if (
    !configured ||
    configured === PLACEHOLDER_CRON_SECRET ||
    !authHeader?.startsWith("Bearer ")
  ) {
    return false;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  const expectedBuf = Buffer.from(configured, "utf8");
  const actualBuf = Buffer.from(token, "utf8");

  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, actualBuf);
}
