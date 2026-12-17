import type { PulseCategory } from "@/lib/types";

export type ScoutKind = "github" | "rss" | "hackernews";

export interface RawScoutCandidate {
  scout: ScoutKind;
  title: string;
  sourceUrl: string;
  sourceName: string;
  externalId: string | null;
  publishedAt: string;
  rawSummary: string;
  defaultCategory: PulseCategory;
  hintTags?: string[];
  metrics?: {
    stars?: number;
    points?: number;
    comments?: number;
    language?: string | null;
  };
}

export interface NormalizedCandidate extends RawScoutCandidate {
  canonicalUrl: string;
}

export interface PreparedPulseInsert {
  title: string;
  summary_bullets: string[];
  source_url: string;
  canonical_url: string;
  source_name: string;
  external_id: string | null;
  category: PulseCategory;
  tags: string[];
  published_at: string;
}

export interface ScoutRunReport {
  scout: ScoutKind;
  fetched: number;
  error?: string;
}

/**
 * Pluggable Curator interface so Milestone 2 runs deterministically with zero LLM keys,
 * and Milestone 3 drops in the Gemini 2.5 Flash Structured Output Curator seamlessly.
 */
export interface CandidateCurator {
  curateBatch(
    candidates: readonly NormalizedCandidate[],
    allowedTagSlugs: readonly string[],
  ): Promise<PreparedPulseInsert[]>;
}

export interface IngestionRunResult {
  status: "success" | "partial" | "error";
  curatorMode: "gemini" | "deterministic";
  scouts: ScoutRunReport[];
  totalFetched: number;
  validNormalized: number;
  skippedExisting: number;
  itemsAdded: number;
  dryRun: boolean;
  errors: string[];
  previewItems?: PreparedPulseInsert[];
}
