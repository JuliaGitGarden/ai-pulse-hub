import Link from "next/link";
import { SearchForm } from "@/components/feed/SearchForm";
import {
  TAG_GROUPS,
  type FeedCounts,
  type FeedFilters,
  type FeedView,
  type TagDefinition,
} from "@/lib/types";
import { buildFilterHref, toggleTagInList } from "@/lib/utils/filter-url";

interface FilterBarProps {
  filters: FeedFilters;
  tags: TagDefinition[];
  counts: FeedCounts;
}

const VIEW_TABS: ReadonlyArray<{
  key: FeedView;
  label: string;
  countKey: keyof Pick<
    FeedCounts,
    "feedTotal" | "archiveTotal" | "bookmarksTotal"
  >;
}> = [
  { key: "feed", label: "Latest 14 days", countKey: "feedTotal" },
  { key: "archive", label: "Archive (15–60d)", countKey: "archiveTotal" },
  { key: "bookmarks", label: "Saved bookmarks", countKey: "bookmarksTotal" },
];

export function FilterBar({ filters, tags, counts }: FilterBarProps) {
  const hasActiveFilters =
    filters.category !== null ||
    filters.tags.length > 0 ||
    filters.q.trim().length > 0;

  return (
    <section
      aria-label="Lifecycle and tag filters"
      className="bg-base-100 border-base-300 rounded-box space-y-4 border p-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Feed lifecycle window"
          className="tabs tabs-box tabs-sm w-fit"
        >
          {VIEW_TABS.map((tab) => {
            const isActive = filters.view === tab.key;
            return (
              <Link
                key={tab.key}
                role="tab"
                aria-selected={isActive}
                href={buildFilterHref(filters, { view: tab.key })}
                className={`tab gap-1.5 ${isActive ? "tab-active font-medium" : ""}`}
              >
                <span>{tab.label}</span>
                <span className="text-base-content/60 text-xs tabular-nums">
                  ({counts[tab.countKey]})
                </span>
              </Link>
            );
          })}
        </div>

        <SearchForm filters={filters} />
      </div>

      <div className="border-base-300 space-y-2.5 border-t pt-3">
        {TAG_GROUPS.map((group) => {
          const groupTags = tags.filter((t) => t.tagGroup === group.key);
          if (groupTags.length === 0) return null;

          return (
            <div
              key={group.key}
              className="flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:gap-3"
            >
              <span className="text-base-content/60 w-24 shrink-0 text-xs font-medium">
                {group.label}
              </span>
              <div
                role="group"
                aria-label={`${group.label} tags`}
                className="flex flex-wrap gap-1.5"
              >
                {groupTags.map((tag) => {
                  const isSelected = filters.tags.includes(tag.slug);
                  const nextTags = toggleTagInList(filters.tags, tag.slug);

                  return (
                    <Link
                      key={tag.slug}
                      href={buildFilterHref(filters, { tags: nextTags })}
                      aria-pressed={isSelected}
                      className={`btn btn-xs rounded-full font-normal ${
                        isSelected
                          ? "btn-neutral"
                          : "btn-ghost border-base-300 border"
                      }`}
                    >
                      {tag.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}

        {hasActiveFilters && (
          <div className="border-base-300 flex items-center justify-between border-t pt-2.5 text-xs">
            <span className="text-base-content/70">
              {filters.tags.length > 0
                ? `Matching all ${filters.tags.length} selected tag${
                    filters.tags.length > 1 ? "s" : ""
                  }`
                : "Filtered results"}
            </span>
            <Link
              href={buildFilterHref(filters, {
                category: null,
                tags: [],
                q: "",
              })}
              className="btn btn-ghost btn-xs"
            >
              Reset filters
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
