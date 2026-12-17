import type { PulseCategory } from "@/lib/types";
import { runScheduledRetentionPurge } from "@/lib/ingestion/purge";
import { addSeedPulseItem, toggleSeedBookmark } from "@/lib/seed-store";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeUrl, parseHttpUrl } from "@/lib/utils/url-normalizer";

export { runScheduledRetentionPurge };

/** Messages authored here may be displayed by a Server Action. */
export class ItemActionError extends Error {}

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
    throw new ItemActionError("Sign in with an invited account to save bookmarks.");
  }

  const { data: existing, error: selectError } = await supabase
    .from("user_bookmarks")
    .select("item_id")
    .eq("user_id", user.id)
    .eq("item_id", itemId)
    .maybeSingle();

  if (selectError) {
    throw new Error("Could not read bookmark state.");
  }

  if (existing) {
    const { error: deleteError } = await supabase
      .from("user_bookmarks")
      .delete()
      .eq("user_id", user.id)
      .eq("item_id", itemId);

    if (deleteError) {
      throw new Error("Could not remove bookmark.");
    }
    return { isBookmarked: false };
  }

  const { error: insertError } = await supabase
    .from("user_bookmarks")
    .insert({ user_id: user.id, item_id: itemId });

  if (insertError) {
    throw new Error("Could not save bookmark.");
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
  const sourceUrl = parseHttpUrl(input.sourceUrl.trim())?.href;
  if (!sourceUrl) throw new Error("Enter an absolute HTTP or HTTPS URL.");
  if (!isSupabaseConfigured()) {
    const created = addSeedPulseItem({ ...input, sourceUrl });
    return { id: created.id };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new ItemActionError("Sign in with an invited account to add items.");
  }

  const canonicalUrl = normalizeUrl(sourceUrl);
  const uniqueSortedTags = Array.from(new Set(input.tags)).sort();

  const { data, error } = await supabase
    .from("pulse_items")
    .insert({
      title: input.title,
      summary_bullets: input.summaryBullets,
      source_url: sourceUrl,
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
      throw new ItemActionError("An item with this canonical URL already exists in the hub.");
    }
    throw new Error("Could not save item.");
  }

  return { id: data.id as string };
}
