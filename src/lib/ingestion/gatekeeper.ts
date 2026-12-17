import type {
  NormalizedCandidate,
  RawScoutCandidate,
} from "@/lib/ingestion/types";
import { normalizeUrl } from "@/lib/utils/url-normalizer";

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
    if (!item.title.trim() || !item.sourceUrl.trim()) {
      invalidDropped += 1;
      continue;
    }

    try {
      const canonicalUrl = normalizeUrl(item.sourceUrl);
      if (seenUrls.has(canonicalUrl)) {
        continue;
      }
      seenUrls.add(canonicalUrl);
      normalized.push({
        ...item,
        title: item.title.trim(),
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
