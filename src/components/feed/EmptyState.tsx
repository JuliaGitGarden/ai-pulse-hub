import Link from "next/link";
import type { AuthViewer, FeedFilters } from "@/lib/types";
import { buildFilterHref } from "@/lib/utils/filter-url";

interface EmptyStateProps {
  filters: FeedFilters;
  viewer: AuthViewer | null;
  dataSource: "supabase" | "seed";
}

export function EmptyState({ filters, viewer, dataSource }: EmptyStateProps) {
  if (filters.view === "bookmarks" && dataSource === "supabase" && !viewer) {
    return (
      <div className="card card-border bg-base-100 p-8 text-center">
        <div className="mx-auto max-w-md space-y-2">
          <h2 className="text-base font-semibold">
            Sign in to view your saved bookmarks
          </h2>
          <p className="text-base-content/70 text-sm leading-relaxed">
            Bookmarks are private to each of the 4 invited accounts and are kept
            permanently beyond the 60-day rolling window.
          </p>
        </div>
      </div>
    );
  }

  const hasFilters =
    filters.category !== null ||
    filters.tags.length > 0 ||
    filters.q.trim().length > 0;

  return (
    <div className="card card-border bg-base-100 p-8 text-center">
      <div className="mx-auto max-w-md space-y-3">
        <h2 className="text-base font-semibold">
          {hasFilters
            ? "No updates match your active filters"
            : filters.view === "bookmarks"
              ? "No saved bookmarks yet"
              : filters.view === "archive"
                ? "No archived updates in the 15–60 day window"
                : "No updates in the last 14 days"}
        </h2>
        <p className="text-base-content/70 text-sm leading-relaxed">
          {hasFilters
            ? "Try removing one of your selected tag pills or broadening your search terms."
            : filters.view === "bookmarks"
              ? "Click Save on any card in the feed or archive to preserve it permanently."
              : "Switch to the Archive tab to inspect items from days 15 to 60, or add a link manually."}
        </p>
        {hasFilters && (
          <div>
            <Link
              href={buildFilterHref(filters, {
                category: null,
                tags: [],
                q: "",
              })}
              className="btn btn-sm"
            >
              Clear active filters
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
