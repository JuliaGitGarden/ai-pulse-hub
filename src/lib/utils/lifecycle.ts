export const DAY_MS = 24 * 60 * 60 * 1000;
export const MAIN_FEED_MAX_DAYS = 14;
export const ARCHIVE_MAX_DAYS = 60;

export type LifecycleBucket = "feed" | "archive" | "expired";

export function computeEffectiveDate(
  publishedAt: string | Date,
  ingestedAt: string | Date,
): Date {
  const pubMs = new Date(publishedAt).getTime();
  const ingMs = new Date(ingestedAt).getTime();
  return new Date(Math.max(pubMs, ingMs));
}

export function getLifecycleCutoffs(now: Date = new Date()): {
  feedCutoff: Date;
  archiveCutoff: Date;
} {
  return {
    feedCutoff: new Date(now.getTime() - MAIN_FEED_MAX_DAYS * DAY_MS),
    archiveCutoff: new Date(now.getTime() - ARCHIVE_MAX_DAYS * DAY_MS),
  };
}

/**
 * Classifies an item into Main Feed (<= 14d), Archive (> 14d and <= 60d), or Expired (> 60d)
 * using GREATEST(published_at, ingested_at) to match PostgreSQL `effective_at`.
 */
export function classifyLifecycleBucket(
  publishedAt: string | Date,
  ingestedAt: string | Date,
  now: Date = new Date(),
): LifecycleBucket {
  const effectiveMs = computeEffectiveDate(publishedAt, ingestedAt).getTime();
  const { feedCutoff, archiveCutoff } = getLifecycleCutoffs(now);

  if (effectiveMs >= feedCutoff.getTime()) {
    return "feed";
  }
  if (effectiveMs >= archiveCutoff.getTime()) {
    return "archive";
  }
  return "expired";
}

/**
 * Mirrors `public.purge_expired_pulse_items()` SQL semantics:
 * An item is eligible for deletion ONLY if it is > 60 days old AND zero users bookmarked it.
 */
export function isEligibleForPurge(
  params: {
    publishedAt: string | Date;
    ingestedAt: string | Date;
    bookmarkUserIds: readonly string[];
  },
  now: Date = new Date(),
): boolean {
  if (params.bookmarkUserIds.length > 0) {
    return false;
  }
  return (
    classifyLifecycleBucket(params.publishedAt, params.ingestedAt, now) ===
    "expired"
  );
}
