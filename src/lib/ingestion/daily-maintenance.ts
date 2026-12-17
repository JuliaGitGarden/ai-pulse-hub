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
  let purgedExpiredCount = 0;
  let cleanupError: string | undefined;
  let ingestion: IngestionRunResult;
  try {
    ingestion = await runIngestionPipeline(options);
  } catch {
    throw new Error("Ingestion failed.");
  } finally {
    if (!options.dryRun) {
      try {
        const purge = await runScheduledRetentionPurge();
        purgedExpiredCount = purge.purgedCount;
      } catch {
        cleanupError = "Retention purge failed.";
      }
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
