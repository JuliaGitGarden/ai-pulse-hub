import { afterEach, expect, it, vi } from "vitest";
import { POST as ingest } from "@/app/api/cron/ingest/route";
import { POST as daily } from "@/app/api/cron/daily/route";
import { POST as cleanup } from "@/app/api/cron/cleanup/route";
import { syncSourcesNowAction } from "@/app/actions/ingest";
import { quickAddItemAction, toggleBookmarkAction } from "@/app/actions/items";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { insertQuickAddPulseItem, toggleUserBookmark } from "@/lib/mutations/items";
import { getAllowedTagCatalog } from "@/lib/queries/feed";
import { runDailyMaintenance } from "@/lib/ingestion/daily-maintenance";
import { runIngestionPipeline } from "@/lib/ingestion/conductor";
import { runScheduledRetentionPurge } from "@/lib/ingestion/purge";

vi.mock("@/lib/ingestion/conductor", () => ({ runIngestionPipeline: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/ingestion/purge", () => ({ runScheduledRetentionPurge: vi.fn() }));
vi.mock("@/lib/queries/feed", () => ({ getAllowedTagCatalog: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({
  auth: { getUser: async () => ({ data: { user: { id: "test" } } }) },
}) }));
vi.mock("@/lib/mutations/items", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/mutations/items")>(),
  insertQuickAddPulseItem: vi.fn(), toggleUserBookmark: vi.fn(),
}));

const canary = "test-private-error-canary";
function configure() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.org");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("CRON_SECRET", canary);
}
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

it.each([cleanup, ingest, daily])("rejects URL credentials and omits exception text from authorized errors", async post => {
  configure();
  vi.mocked(runIngestionPipeline).mockRejectedValue(new Error(canary));
  vi.mocked(runScheduledRetentionPurge).mockRejectedValue(new Error(canary));
  const url = "https://example.org/api/cron?secret=" + canary;
  expect((await post(new Request(url))).status).toBe(401);
  const response = await post(new Request(url, { headers: { authorization: "Bearer " + canary } }));
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain(canary);
});

it("keeps a cleanup exception out of daily maintenance results", async () => {
  vi.mocked(runIngestionPipeline).mockResolvedValue({
    status: "success", scouts: [], curatorMode: "deterministic", dryRun: false, errors: [],
    totalFetched: 0, itemsAdded: 0, skippedExisting: 0, validNormalized: 0,
  });
  vi.mocked(runScheduledRetentionPurge).mockRejectedValue(new Error(canary));
  const res = await runDailyMaintenance();
  expect(res.ok).toBe(false);
  expect(res.cleanupError).toBe("Retention purge failed.");
});

it("keeps privileged client and upstream errors out of Server Action responses", async () => {
  configure();
  vi.mocked(createSupabaseAdminClient).mockImplementation(() => { throw new Error(canary); });
  expect(await syncSourcesNowAction()).toEqual({ ok: false, message: "Feed sync failed." });
  vi.mocked(toggleUserBookmark).mockRejectedValue(new Error(canary));
  expect(await toggleBookmarkAction("10000000-0000-4000-8000-000000000001"))
    .toEqual({ ok: false, error: "Could not update bookmark." });
  vi.mocked(getAllowedTagCatalog).mockRejectedValue(new Error(canary));
  expect(await quickAddItemAction(new FormData())).toEqual({ ok: false, error: "Could not add item." });
  expect(insertQuickAddPulseItem).not.toHaveBeenCalled();
});

it("still attempts retention when the ingest job throws, and skips writes during dry runs", async () => {
  vi.mocked(runIngestionPipeline).mockRejectedValue(new Error(canary));
  vi.mocked(runScheduledRetentionPurge).mockResolvedValue({ purgedCount: 2 });
  await expect(runDailyMaintenance()).rejects.toThrow("Ingestion failed.");
  await expect(runDailyMaintenance({ dryRun: true })).rejects.toThrow();
  expect(runScheduledRetentionPurge).toHaveBeenCalledTimes(1);
});

it("returns a failing HTTP status for a completed ingest job reporting failure", async () => {
  configure();
  vi.mocked(runIngestionPipeline).mockResolvedValue({
    status: "error", scouts: [], curatorMode: "deterministic", dryRun: false, errors: ["Ingest failed."],
    totalFetched: 0, itemsAdded: 0, skippedExisting: 0, validNormalized: 0,
  });
  const result = await ingest(new Request("https://example.org/api/cron/ingest",
    { method: "POST", headers: { authorization: "Bearer " + canary } }));
  expect(result.status).toBe(500);
  expect((await result.json()).ok).toBe(false);
});
