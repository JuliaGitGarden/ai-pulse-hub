import type {
  NormalizedCandidate,
  RawScoutCandidate,
} from "@/lib/ingestion/types";
import { normalizeUrl, parseHttpUrl } from "@/lib/utils/url-normalizer";

export interface NormalizationBatchResult {
  normalized: NormalizedCandidate[];
  invalidDropped: number;
}

/**
 * Normalizes candidate URLs and deduplicates across all Scouts in-memory.
 * Drops malformed or non-http(s) URLs without aborting the batch.
 */
export function normalizeAndDeduplicateCandidates(
  rawCandidates: readonly RawScoutCandidate[],
): NormalizationBatchResult {
  const seenUrls = new Set<string>();
  const normalized: NormalizedCandidate[] = [];
  let invalidDropped = 0;

  for (const item of rawCandidates) {
    const sourceUrl = parseHttpUrl(item.sourceUrl.trim())?.href;
    const publishedMs = Date.parse(item.publishedAt);
    if (!item.title.trim() || !sourceUrl || !Number.isFinite(publishedMs)) {
      invalidDropped += 1;
      continue;
    }

    try {
      const canonicalUrl = normalizeUrl(sourceUrl);
      if (seenUrls.has(canonicalUrl)) {
        continue;
      }
      seenUrls.add(canonicalUrl);
      normalized.push({
        ...item,
        sourceUrl,
        publishedAt: new Date(Math.min(publishedMs, Date.now())).toISOString(),
        title: item.title.trim().slice(0, 220),
        rawSummary: item.rawSummary.slice(0, 8192),
        canonicalUrl,
      });
    } catch {
      invalidDropped += 1;
    }
  }

  return { normalized, invalidDropped };
}

export type ExistingUrlLookupFn = (
  canonicalUrls: readonly string[],
) => Promise<Set<string>>;

/**
 * Filters out candidates whose `canonicalUrl` already exists in `public.pulse_items`.
 */
export async function filterNewCandidates(
  candidates: readonly NormalizedCandidate[],
  lookupExistingUrls: ExistingUrlLookupFn,
): Promise<{
  fresh: NormalizedCandidate[];
  skippedExisting: number;
}> {
  if (candidates.length === 0) {
    return { fresh: [], skippedExisting: 0 };
  }

  const urls = candidates.map((c) => c.canonicalUrl);
  const existingSet = await lookupExistingUrls(urls);

  const fresh = candidates.filter((c) => !existingSet.has(c.canonicalUrl));
  return {
    fresh,
    skippedExisting: candidates.length - fresh.length,
  };
}
