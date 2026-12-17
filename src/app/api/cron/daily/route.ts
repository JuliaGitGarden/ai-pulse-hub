import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { runDailyMaintenance } from "@/lib/ingestion/daily-maintenance";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { verifyCronSecretHeader } from "@/lib/utils/cron-auth";

const dailyParamsSchema = z.object({
  dryRun: z
    .enum(["true", "false"])
    .optional()
    .transform((val) => val === "true"),
  limit: z.coerce.number().int().min(1).max(60).optional().default(30),
});

export async function POST(request: Request) {
  if (!verifyCronSecretHeader(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const parsed = dailyParamsSchema.safeParse({
    dryRun: url.searchParams.get("dryRun") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query parameters", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  if (!parsed.data.dryRun && !isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 },
    );
  }

  try {
    const result = await runDailyMaintenance({
      dryRun: parsed.data.dryRun,
      maxInsertPerRun: parsed.data.limit,
    });

    if (result.ingestion.itemsAdded > 0 || result.purgedExpiredCount > 0) {
      revalidatePath("/");
    }

    return NextResponse.json(result, {
      status: result.ok ? 200 : 500,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Daily maintenance failed.",
      },
      { status: 500 },
    );
  }
}
