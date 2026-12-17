import type { PulseCategory } from "@/lib/types";
import { runScheduledRetentionPurge } from "@/lib/ingestion/purge";
import { addSeedPulseItem, toggleSeedBookmark } from "@/lib/seed-store";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeUrl } from "@/lib/utils/url-normalizer";

export { runScheduledRetentionPurge };

export async function toggleUserBookmark(
  itemId: string,
): Promise<{ isBookmarked: boolean }> {
  if (!isSupabaseConfigured()) {
    return toggleSeedBookmark(itemId);
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("Sign in with an invited account to save bookmarks.");
  }

  const { data: existing, error: selectError } = await supabase
    .from("user_bookmarks")
    .select("item_id")
    .eq("user_id", user.id)
    .eq("item_id", itemId)
    .maybeSingle();

  if (selectError) {
    throw new Error(`Could not read bookmark state: ${selectError.message}`);
  }

  if (existing) {
    const { error: deleteError } = await supabase
      .from("user_bookmarks")
      .delete()
      .eq("user_id", user.id)
      .eq("item_id", itemId);

    if (deleteError) {
      throw new Error(`Could not remove bookmark: ${deleteError.message}`);
    }
    return { isBookmarked: false };
  }

  const { error: insertError } = await supabase
    .from("user_bookmarks")
    .insert({ user_id: user.id, item_id: itemId });

  if (insertError) {
    throw new Error(`Could not save bookmark: ${insertError.message}`);
  }

  return { isBookmarked: true };
}

export async function insertQuickAddPulseItem(input: {
  title: string;
  sourceUrl: string;
  sourceName: string;
  category: PulseCategory;
  summaryBullets: string[];
  tags: string[];
}): Promise<{ id: string }> {
  if (!isSupabaseConfigured()) {
    const created = addSeedPulseItem(input);
    return { id: created.id };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("Sign in with an invited account to add items.");
  }

  const canonicalUrl = normalizeUrl(input.sourceUrl);
  const uniqueSortedTags = Array.from(new Set(input.tags)).sort();

  const { data, error } = await supabase
    .from("pulse_items")
    .insert({
      title: input.title,
      summary_bullets: input.summaryBullets,
      source_url: input.sourceUrl,
      canonical_url: canonicalUrl,
      source_name: input.sourceName,
      category: input.category,
      tags: uniqueSortedTags,
      submitted_by: user.id,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("An item with this canonical URL already exists in the hub.");
    }
    throw new Error(`Could not save item: ${error.message}`);
  }

  return { id: data.id as string };
}
