import { z } from "zod";
import { CATEGORY_SLUGS, type FeedFilters, type PulseCategory } from "@/lib/types";

const viewSchema = z.enum(["feed", "archive", "bookmarks"]).catch("feed");
const categorySchema = z.enum(CATEGORY_SLUGS);
const tagSlugPattern = /^[a-z0-9-]+$/;

export function parseFeedFilters(
  raw: Record<string, string | string[] | undefined>,
): FeedFilters {
  const rawView = Array.isArray(raw.view) ? raw.view[0] : raw.view;
  const view = viewSchema.parse(rawView);

  const rawCategory = Array.isArray(raw.category)
    ? raw.category[0]
    : raw.category;
  const parsedCategory = categorySchema.safeParse(rawCategory);
  const category: PulseCategory | null = parsedCategory.success
    ? parsedCategory.data
    : null;

  const rawTags = raw.tags;
  const tagParts = Array.isArray(rawTags)
    ? rawTags.flatMap((entry) => entry.split(","))
    : typeof rawTags === "string"
      ? rawTags.split(",")
      : [];

  const tags = Array.from(
    new Set(
      tagParts
        .map((slug) => slug.trim().toLowerCase().replace(/^#/, ""))
        .filter((slug) => slug.length > 0 && tagSlugPattern.test(slug)),
    ),
  ).slice(0, 12);

  const rawQuery = Array.isArray(raw.q) ? raw.q[0] : raw.q;
  const q = typeof rawQuery === "string" ? rawQuery.trim().slice(0, 120) : "";

  return { view, category, tags, q };
}
