"use server";

import { revalidatePath } from "next/cache";
import {
  insertQuickAddPulseItem,
  ItemActionError,
  toggleUserBookmark,
} from "@/lib/mutations/items";
import { getAllowedTagCatalog } from "@/lib/queries/feed";
import {
  createQuickAddItemSchema,
  toggleBookmarkSchema,
} from "@/lib/validators/item";

export interface ActionResponse {
  ok: boolean;
  error?: string;
  isBookmarked?: boolean;
}

export async function toggleBookmarkAction(
  itemId: string,
): Promise<ActionResponse> {
  const parsed = toggleBookmarkSchema.safeParse({ itemId });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid item ID.",
    };
  }

  try {
    const result = await toggleUserBookmark(parsed.data.itemId);
    revalidatePath("/");
    return { ok: true, isBookmarked: result.isBookmarked };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof ItemActionError ? err.message : "Could not update bookmark.",
    };
  }
}

export async function quickAddItemAction(
  formData: FormData,
): Promise<ActionResponse> {
  try {
    const catalog = await getAllowedTagCatalog();
    const schema = createQuickAddItemSchema(catalog.map((t) => t.slug));

    const rawTags = formData
      .getAll("tags")
      .map((val) => String(val).trim().toLowerCase())
      .filter(Boolean);

    const parsed = schema.safeParse({
      title: String(formData.get("title") ?? ""),
      sourceUrl: String(formData.get("sourceUrl") ?? ""),
      sourceName: String(formData.get("sourceName") ?? ""),
      category: String(formData.get("category") ?? ""),
      bulletOne: String(formData.get("bulletOne") ?? ""),
      bulletTwo: String(formData.get("bulletTwo") ?? ""),
      tags: rawTags,
    });

    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Check your form inputs.",
      };
    }

    await insertQuickAddPulseItem({
      title: parsed.data.title,
      sourceUrl: parsed.data.sourceUrl,
      sourceName: parsed.data.sourceName,
      category: parsed.data.category,
      summaryBullets: [parsed.data.bulletOne, parsed.data.bulletTwo],
      tags: parsed.data.tags,
    });

    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof ItemActionError ? err.message : "Could not add item.",
    };
  }
}
