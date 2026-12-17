import "server-only";
import { deterministicCurator } from "@/lib/ingestion/deterministic-curator";
import {
  createGeminiCurator,
  isGeminiConfigured,
} from "@/lib/ingestion/gemini-curator";
import {
  filterNewCandidates,
  normalizeAndDeduplicateCandidates,
} from "@/lib/ingestion/gatekeeper";
import { runGitHubScout } from "@/lib/ingestion/scouts/github-scout";
import { runHackerNewsScout } from "@/lib/ingestion/scouts/hackernews-scout";
import { runRssScout } from "@/lib/ingestion/scouts/rss-scout";
import type {
  CandidateCurator,
  IngestionRunResult,
  RawScoutCandidate,
  ScoutKind,
  ScoutRunReport,
} from "@/lib/ingestion/types";
import { SEED_TAG_CATALOG } from "@/lib/seed-store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export interface ConductorOptions {
  dryRun?: boolean;
  maxInsertPerRun?: number;
  curator?: CandidateCurator;
}

export async function runIngestionPipeline(
  options: ConductorOptions = {},
): Promise<IngestionRunResult> {
  const dryRun = options.dryRun ?? false;
  const maxInsertPerRun = options.maxInsertPerRun ?? 30;

  const errors: string[] = [];
  const scoutReports: ScoutRunReport[] = [];
  const rawCandidates: RawScoutCandidate[] = [];

  const geminiActive = !options.curator && isGeminiConfigured();
  const curatorMode: IngestionRunResult["curatorMode"] = geminiActive
    ? "gemini"
    : "deterministic";

  const curator: CandidateCurator =
    options.curator ??
    (geminiActive
      ? createGeminiCurator({ onWarning: (warning) => errors.push(warning) })
      : deterministicCurator);

  // 1. Run all deterministic Scouts concurrently with isolated fault tolerance
  const scoutTasks: ReadonlyArray<{
    kind: ScoutKind;
    exec: () => Promise<{ candidates: RawScoutCandidate[]; warnings: string[] }>;
  }> = [
    { kind: "github", exec: () => runGitHubScout() },
    { kind: "rss", exec: () => runRssScout() },
    { kind: "hackernews", exec: () => runHackerNewsScout() },
  ];

  const settledScouts = await Promise.allSettled(
    scoutTasks.map((task) => task.exec()),
  );

  for (let i = 0; i < settledScouts.length; i += 1) {
    const result = settledScouts[i];
    const task = scoutTasks[i];
    if (!result || !task) continue;

    if (result.status === "rejected") {
      const msg =
        result.reason instanceof Error
          ? result.reason.message
          : String(result.reason);
      errors.push(`${task.kind} scout crashed: ${msg}`);
      scoutReports.push({ scout: task.kind, fetched: 0, error: msg });
      continue;
    }

    const { candidates, warnings } = result.value;
    rawCandidates.push(...candidates);
    errors.push(...warnings);
    scoutReports.push({
      scout: task.kind,
      fetched: candidates.length,
      error: warnings.length > 0 ? warnings.join("; ") : undefined,
    });
  }

  // 2. Gatekeeper Step A: URL normalization & cross-scout deduplication
  const { normalized } = normalizeAndDeduplicateCandidates(rawCandidates);

  // If running in dry-run without Supabase configured, curate & preview directly
  if (dryRun && !isSupabaseConfigured()) {
    const allowedSlugs = SEED_TAG_CATALOG.map((t) => t.slug);
    const previewItems = await curator.curateBatch(
      normalized.slice(0, maxInsertPerRun),
      allowedSlugs,
    );
    return {
      status: errors.length > 0 ? "partial" : "success",
      curatorMode,
      scouts: scoutReports,
      totalFetched: rawCandidates.length,
      validNormalized: normalized.length,
      skippedExisting: 0,
      itemsAdded: 0,
      dryRun: true,
      errors,
      previewItems,
    };
  }

  const admin = createSupabaseAdminClient();

  // 3. Load canonical tag slugs from Supabase tag_catalog
  const { data: tagRows, error: tagError } = await admin
    .from("tag_catalog")
    .select("slug");

  if (tagError || !tagRows) {
    const msg = `Failed to load tag_catalog during ingestion: ${tagError?.message ?? "unknown"}`;
    errors.push(msg);
    if (!dryRun) {
      await admin.from("pipeline_runs").insert({
        job_type: "ingest",
        status: "error",
        items_added: 0,
        error_summary: msg.slice(0, 500),
      });
    }
    return {
      status: "error",
      curatorMode,
      scouts: scoutReports,
      totalFetched: rawCandidates.length,
      validNormalized: normalized.length,
      skippedExisting: 0,
      itemsAdded: 0,
      dryRun,
      errors,
    };
  }

  const allowedSlugs = tagRows.map((row) => String(row.slug));

  // 4. Gatekeeper Step B: Batch-check existing canonical_urls in Supabase BEFORE curation
  const { fresh, skippedExisting } = await filterNewCandidates(
    normalized,
    async (canonicalUrls) => {
      const { data: existingRows, error: lookupError } = await admin
        .from("pulse_items")
        .select("canonical_url")
        .in("canonical_url", [...canonicalUrls]);

      if (lookupError) {
        throw new Error(`Deduplication lookup failed: ${lookupError.message}`);
      }
      return new Set(
        (existingRows ?? []).map((r) => String(r.canonical_url)),
      );
    },
  );

  const cappedBatch = fresh.slice(0, maxInsertPerRun);
  const preparedRows =
    cappedBatch.length > 0
      ? await curator.curateBatch(cappedBatch, allowedSlugs)
      : [];

  if (dryRun) {
    return {
      status: errors.length > 0 ? "partial" : "success",
      curatorMode,
      scouts: scoutReports,
      totalFetched: rawCandidates.length,
      validNormalized: normalized.length,
      skippedExisting,
      itemsAdded: 0,
      dryRun: true,
      errors,
      previewItems: preparedRows,
    };
  }

  // 5. Archivist: Upsert net-new rows with ON CONFLICT (canonical_url) DO NOTHING
  let itemsAdded = 0;
  if (preparedRows.length > 0) {
    const { data: insertedRows, error: insertError } = await admin
      .from("pulse_items")
      .upsert(preparedRows, {
        onConflict: "canonical_url",
        ignoreDuplicates: true,
      })
      .select("id");

    if (insertError) {
      const msg = `Supabase upsert failed: ${insertError.message}`;
      errors.push(msg);
      await admin.from("pipeline_runs").insert({
        job_type: "ingest",
        status: "error",
        items_added: 0,
        error_summary: errors.join(" | ").slice(0, 500),
      });
      return {
        status: "error",
        curatorMode,
        scouts: scoutReports,
        totalFetched: rawCandidates.length,
        validNormalized: normalized.length,
        skippedExisting,
        itemsAdded: 0,
        dryRun: false,
        errors,
      };
    }

    itemsAdded = insertedRows?.length ?? 0;
  }

  const finalStatus: IngestionRunResult["status"] =
    rawCandidates.length === 0 && errors.length > 0
      ? "error"
      : errors.length > 0
        ? "partial"
        : "success";

  await admin.from("pipeline_runs").insert({
    job_type: "ingest",
    status: finalStatus,
    items_added: itemsAdded,
    error_summary: errors.length > 0 ? errors.join(" | ").slice(0, 500) : null,
  });

  return {
    status: finalStatus,
    curatorMode,
    scouts: scoutReports,
    totalFetched: rawCandidates.length,
    validNormalized: normalized.length,
    skippedExisting,
    itemsAdded,
    dryRun: false,
    errors,
  };
}
