import { NextResponse } from "next/server";
import { runScheduledRetentionPurge } from "@/lib/mutations/items";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { verifyCronSecretHeader } from "@/lib/utils/cron-auth";

export async function POST(request: Request) {
  if (!verifyCronSecretHeader(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 },
    );
  }

  try {
    const result = await runScheduledRetentionPurge();
    return NextResponse.json({
      ok: true,
      purgedCount: result.purgedCount,
      ranAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Cleanup failed.",
      },
      { status: 500 },
    );
  }
}
