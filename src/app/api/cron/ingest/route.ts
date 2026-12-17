import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { runIngestionPipeline } from "@/lib/ingestion/conductor";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { verifyCronSecretHeader } from "@/lib/utils/cron-auth";

const ingestParamsSchema = z.object({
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
  const parsed = ingestParamsSchema.safeParse({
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
    const result = await runIngestionPipeline({
      dryRun: parsed.data.dryRun,
      maxInsertPerRun: parsed.data.limit,
    });

    if (result.itemsAdded > 0) {
      revalidatePath("/");
    }

    return NextResponse.json({
      ok: result.status !== "error",
      ...result,
      ranAt: new Date().toISOString(),
    }, { status: result.status === "error" ? 500 : 200 });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "Ingestion pipeline failed.",
      },
      { status: 500 },
    );
  }
}
