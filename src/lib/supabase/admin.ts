import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicEnv } from "@/lib/supabase/config";

/**
 * Privileged Supabase client bypassing RLS.
 * Restricted strictly to server-only cron ingestion and 60-day cleanup handlers.
 */
export function createSupabaseAdminClient() {
  const { url } = getSupabasePublicEnv();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (
    !serviceRoleKey ||
    serviceRoleKey === "your-supabase-service-role-secret-key"
  ) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is missing or still set to the template placeholder.",
    );
  }

  return createClient(url, serviceRoleKey, {
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: "error" }) },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
