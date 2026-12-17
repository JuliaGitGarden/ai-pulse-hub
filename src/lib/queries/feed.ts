import {
  CATEGORY_SLUGS,
  type AuthViewer,
  type FeedCounts,
  type FeedFilters,
  type FeedResult,
  type PulseCategory,
  type PulseItem,
  type TagDefinition,
  type TagGroup,
} from "@/lib/types";
import { querySeedFeed, SEED_TAG_CATALOG } from "@/lib/seed-store";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getLifecycleCutoffs } from "@/lib/utils/lifecycle";

interface DbPulseItemRow {
  id: string;
  title: string;
  summary_bullets: string[];
  source_url: string;
  canonical_url: string;
  source_name: string;
  external_id: string | null;
  category: PulseCategory;
  tags: string[];
  published_at: string;
  ingested_at: string;
  effective_at: string;
}

interface DbTagRow {
  slug: string;
  label: string;
  tag_group: TagGroup;
  sort_order: number;
}

export async function getAllowedTagCatalog(): Promise<TagDefinition[]> {
  if (!isSupabaseConfigured()) {
    return SEED_TAG_CATALOG;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("tag_catalog")
    .select("slug, label, tag_group, sort_order")
    .order("tag_group", { ascending: true })
    .order("sort_order", { ascending: true });

  if (error || !data) {
    throw new Error(
      `Failed to load tag_catalog from Supabase: ${error?.message ?? "Unknown error"}`,
    );
  }

  return (data as DbTagRow[]).map((row) => ({
    slug: row.slug,
    label: row.label,
    tagGroup: row.tag_group,
    sortOrder: row.sort_order,
  }));
}

export async function getPulseFeed(filters: FeedFilters): Promise<FeedResult> {
  if (!isSupabaseConfigured()) {
    return querySeedFeed(filters);
  }

  const supabase = await createSupabaseServerClient();
  const now = new Date();
  const { feedCutoff, archiveCutoff } = getLifecycleCutoffs(now);
  const feedCutoffIso = feedCutoff.toISOString();
  const archiveCutoffIso = archiveCutoff.toISOString();

  // 1. Check current authenticated user (optional for public read, required for personal bookmarks)
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const viewer: AuthViewer | null =
    user && user.email ? { id: user.id, email: user.email } : null;

  // 2. Fetch tag catalog + user bookmarks + window summary metadata + last sync in parallel
  const [tags, bookmarkRes, windowRowsRes, lastSyncRes] = await Promise.all([
    getAllowedTagCatalog(),
    viewer
      ? supabase
          .from("user_bookmarks")
          .select("item_id")
          .eq("user_id", viewer.id)
      : Promise.resolve({ data: [] as { item_id: string }[], error: null }),
    supabase
      .from("pulse_items")
      .select("id, category, effective_at")
      .gte("effective_at", archiveCutoffIso),
    viewer
      ? supabase
          .from("pipeline_runs")
          .select("ran_at")
          .eq("job_type", "ingest")
          .in("status", ["success", "partial"])
          .order("ran_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null as { ran_at: string } | null, error: null }),
  ]);

  if (bookmarkRes.error) {
    throw new Error(`Failed to fetch bookmarks: ${bookmarkRes.error.message}`);
  }
  if (windowRowsRes.error) {
    throw new Error(
      `Failed to fetch feed counts: ${windowRowsRes.error.message}`,
    );
  }

  const bookmarkedIds = new Set(
    (bookmarkRes.data ?? []).map((row) => row.item_id),
  );

  // Compute global counts and active-window category counts
  let feedTotal = 0;
  let archiveTotal = 0;
  const byCategory = Object.fromEntries(
    CATEGORY_SLUGS.map((slug) => [slug, 0]),
  ) as Record<PulseCategory, number>;

  for (const row of windowRowsRes.data ?? []) {
    const isFeed = row.effective_at >= feedCutoffIso;
    if (isFeed) {
      feedTotal += 1;
      if (filters.view === "feed") {
        byCategory[row.category as PulseCategory] += 1;
      }
    } else {
      archiveTotal += 1;
      if (filters.view === "archive") {
        byCategory[row.category as PulseCategory] += 1;
      }
    }
  }

  const lastSyncedAt = lastSyncRes.data?.ran_at ?? null;

  // If viewing Bookmarks without logging in, return empty items cleanly
  if (filters.view === "bookmarks" && (!viewer || bookmarkedIds.size === 0)) {
    const counts: FeedCounts = {
      feedTotal,
      archiveTotal,
      bookmarksTotal: bookmarkedIds.size,
      byCategory,
    };
    return {
      items: [],
      tags,
      counts,
      viewer,
      dataSource: "supabase",
      lastSyncedAt,
    };
  }

  // If viewing Bookmarks while signed in, also compute category counts across bookmarked items
  if (filters.view === "bookmarks" && bookmarkedIds.size > 0) {
    const { data: bmCatRows } = await supabase
      .from("pulse_items")
      .select("category")
      .in("id", Array.from(bookmarkedIds));

    for (const row of bmCatRows ?? []) {
      byCategory[row.category as PulseCategory] += 1;
    }
  }

  // 3. Build main filtered query using GIN indexes (@> on tags, websearch on search_vector)
  let query = supabase
    .from("pulse_items")
    .select(
      "id, title, summary_bullets, source_url, canonical_url, source_name, external_id, category, tags, published_at, ingested_at, effective_at",
    )
    .order("effective_at", { ascending: false })
    .limit(100);

  if (filters.view === "feed") {
    query = query.gte("effective_at", feedCutoffIso);
  } else if (filters.view === "archive") {
    query = query
      .lt("effective_at", feedCutoffIso)
      .gte("effective_at", archiveCutoffIso);
  } else if (filters.view === "bookmarks") {
    query = query.in("id", Array.from(bookmarkedIds));
  }

  if (filters.category) {
    query = query.eq("category", filters.category);
  }

  if (filters.tags.length > 0) {
    query = query.contains("tags", filters.tags);
  }

  if (filters.q) {
    query = query.textSearch("search_vector", filters.q, {
      type: "websearch",
      config: "english",
    });
  }

  const { data: rows, error: itemsError } = await query;
  if (itemsError) {
    throw new Error(`Failed to query pulse_items: ${itemsError.message}`);
  }

  const items: PulseItem[] = ((rows ?? []) as DbPulseItemRow[]).map((row) => ({
    id: row.id,
    title: row.title,
    summaryBullets: row.summary_bullets,
    sourceUrl: row.source_url,
    canonicalUrl: row.canonical_url,
    sourceName: row.source_name,
    externalId: row.external_id,
    category: row.category,
    tags: row.tags,
    publishedAt: row.published_at,
    ingestedAt: row.ingested_at,
    effectiveAt: row.effective_at,
    isBookmarked: bookmarkedIds.has(row.id),
  }));

  const counts: FeedCounts = {
    feedTotal,
    archiveTotal,
    bookmarksTotal: bookmarkedIds.size,
    byCategory,
  };

  return {
    items,
    tags,
    counts,
    viewer,
    dataSource: "supabase",
    lastSyncedAt,
  };
}
