import "server-only";
import {
  type ConductorOptions,
  runIngestionPipeline,
} from "@/lib/ingestion/conductor";
import type { IngestionRunResult } from "@/lib/ingestion/types";
import { runScheduledRetentionPurge } from "@/lib/ingestion/purge";

export interface DailyMaintenanceResult {
  ok: boolean;
  ingestion: IngestionRunResult;
  purgedExpiredCount: number;
  cleanupError?: string;
  ranAt: string;
}

/**
 * Unified daily job executing:
 * 1. Conductor + Specialist Scouts + Gatekeeper + Gemini 2.5 Flash Curator + Supabase Archivist
 * 2. 60-Day Retention Cleanup (`purge_expired_pulse_items()` preserving bookmarked items)
 */
export async function runDailyMaintenance(
  options: ConductorOptions = {},
): Promise<DailyMaintenanceResult> {
  const ingestion = await runIngestionPipeline(options);

  let purgedExpiredCount = 0;
  let cleanupError: string | undefined;

  if (!options.dryRun) {
    try {
      const purgeRes = await runScheduledRetentionPurge();
      purgedExpiredCount = purgeRes.purgedCount;
    } catch (err) {
      cleanupError =
        err instanceof Error ? err.message : "Retention purge failed.";
    }
  }

  return {
    ok: ingestion.status !== "error" && !cleanupError,
    ingestion,
    purgedExpiredCount,
    cleanupError,
    ranAt: new Date().toISOString(),
  };
}
