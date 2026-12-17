import type { FeedFilters } from "@/lib/types";

export function buildFilterHref(
  current: FeedFilters,
  patch: Partial<FeedFilters>,
): string {
  const next: FeedFilters = {
    ...current,
    ...patch,
  };

  const params = new URLSearchParams();

  if (next.view !== "feed") {
    params.set("view", next.view);
  }
  if (next.category) {
    params.set("category", next.category);
  }
  if (next.tags.length > 0) {
    params.set("tags", Array.from(new Set(next.tags)).sort().join(","));
  }
  if (next.q.trim()) {
    params.set("q", next.q.trim());
  }

  const queryString = params.toString();
  return queryString ? `/?${queryString}` : "/";
}

export function toggleTagInList(
  currentTags: readonly string[],
  slug: string,
): string[] {
  if (currentTags.includes(slug)) {
    return currentTags.filter((item) => item !== slug);
  }
  return [...currentTags, slug];
}
