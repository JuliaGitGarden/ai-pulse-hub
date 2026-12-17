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

  try {
    const admin = createSupabaseAdminClient();
    const { data: claimed, error } = await admin.rpc("claim_manual_sync");
    if (error) return { ok: false, message: "Feed sync is temporarily unavailable." };
    if (!claimed) {
      return { ok: false, message: "A sync ran recently. Try again in two minutes." };
    }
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
  } catch {
    return {
      ok: false,
      message: "Feed sync failed.",
    };
  }
}
