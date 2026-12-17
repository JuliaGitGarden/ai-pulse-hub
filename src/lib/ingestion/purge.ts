import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function runScheduledRetentionPurge(): Promise<{
  purgedCount: number;
}> {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("purge_expired_pulse_items");

  if (error) {
    throw new Error("Retention cleanup failed.");
  }

  return { purgedCount: typeof data === "number" ? data : 0 };
}
