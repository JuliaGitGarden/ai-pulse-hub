import { z } from "zod";
import { CATEGORY_SLUGS } from "@/lib/types";

import { parseHttpUrl } from "@/lib/utils/url-normalizer";

export const toggleBookmarkSchema = z.object({
  itemId: z.string().uuid("Invalid item identifier."),
});

export function createQuickAddItemSchema(allowedTagSlugs: readonly string[]) {
  const allowedSet = new Set(allowedTagSlugs);

  return z.object({
    title: z
      .string()
      .trim()
      .min(6, "Title must be at least 6 characters.")
      .max(180, "Title must be 180 characters or fewer."),
    sourceUrl: z
      .string()
      .trim()
      .refine((value) => parseHttpUrl(value) !== null, "Enter a valid http:// or https:// URL."),
    sourceName: z
      .string()
      .trim()
      .min(2, "Source name is required (e.g., GitHub, Hacker News).")
      .max(60, "Source name must be 60 characters or fewer."),
    category: z.enum(CATEGORY_SLUGS, {
      error: "Select one of the 6 categories.",
    }),
    bulletOne: z
      .string()
      .trim()
      .min(10, "First summary bullet must be at least 10 characters.")
      .max(240, "Keep summary bullets concise (max 240 characters)."),
    bulletTwo: z
      .string()
      .trim()
      .min(10, "Second summary bullet must be at least 10 characters.")
      .max(240, "Keep summary bullets concise (max 240 characters)."),
    tags: z
      .array(z.string().trim().toLowerCase())
      .max(6, "Select up to 6 tags.")
      .refine(
        (tags) => tags.every((slug) => allowedSet.has(slug)),
        "Every tag must exist in the canonical tag catalog.",
      ),
  });
}

export const signInSchema = z.object({
  email: z.string().trim().email("Enter a valid invited email address."),
  password: z.string().min(6, "Password must be at least 6 characters."),
});
