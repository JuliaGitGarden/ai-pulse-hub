"use server";

import { revalidatePath } from "next/cache";
import { runIngestionPipeline } from "@/lib/ingestion/conductor";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface SyncActionResponse {
  ok: boolean;
  message: string;
  itemsAdded?: number;
}

const SYNC_COOLDOWN_MS = 2 * 60 * 1000;

export async function syncSourcesNowAction(): Promise<SyncActionResponse> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: "Connect Supabase in .env.local to sync live external feeds.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      ok: false,
      message: "Sign in with an invited account to trigger a feed sync.",
    };
  }

  // Enforce a 2-minute cooldown across the team to avoid hammering upstream APIs
  const admin = createSupabaseAdminClient();
  const cooldownIso = new Date(Date.now() - SYNC_COOLDOWN_MS).toISOString();
  const { data: recentRun } = await admin
    .from("pipeline_runs")
    .select("ran_at")
    .eq("job_type", "ingest")
    .in("status", ["success", "partial"])
    .gte("ran_at", cooldownIso)
    .order("ran_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (recentRun) {
    return {
      ok: false,
      message: "Sources were synced under 2 minutes ago — wait briefly before re-syncing.",
    };
  }

  try {
    const result = await runIngestionPipeline({ maxInsertPerRun: 30 });
    revalidatePath("/");

    if (result.status === "error") {
      return {
        ok: false,
        message: "All upstream sources failed to respond. Try again shortly.",
      };
    }

    const modeLabel =
      result.curatorMode === "gemini" ? "Gemini Flash" : "rule-based fallback";
    const summary =
      result.itemsAdded > 0
        ? `Added ${result.itemsAdded} new ${result.itemsAdded === 1 ? "item" : "items"} via ${modeLabel} (${result.skippedExisting} duplicates skipped).`
        : `All caught up (${result.skippedExisting} existing items skipped).`;

    return {
      ok: true,
      itemsAdded: result.itemsAdded,
      message: summary,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Feed sync failed.",
    };
  }
}
