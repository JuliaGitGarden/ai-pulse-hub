import "server-only";
import { timingSafeEqual } from "node:crypto";

const PLACEHOLDER_CRON_SECRET = "replace-with-32-byte-random-hex-secret";

export function verifyCronSecretHeader(authHeader: string | null): boolean {
  const configured = process.env.CRON_SECRET?.trim();
  if (!configured || configured === PLACEHOLDER_CRON_SECRET || !authHeader) return false;

  // A single bearer credential. Reject combined headers and embedded whitespace.
  const token = /^Bearer +([^\s,]+)$/i.exec(authHeader)?.[1];
  if (!token || token.length !== configured.length) return false;
  const expected = Buffer.from(configured);
  const actual = Buffer.from(token);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
