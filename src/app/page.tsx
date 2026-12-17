import { EmptyState } from "@/components/feed/EmptyState";
import { FilterBar } from "@/components/feed/FilterBar";
import { PulseCard } from "@/components/feed/PulseCard";
import { SyncSourcesButton } from "@/components/feed/SyncSourcesButton";
import { CategorySidebar } from "@/components/layout/CategorySidebar";
import { QuickAddModal } from "@/components/modals/QuickAddModal";
import { getPulseFeed } from "@/lib/queries/feed";
import { CATEGORY_MAP } from "@/lib/types";
import { parseFeedFilters } from "@/lib/validators/feed-filter";

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const rawParams = await searchParams;
  const filters = parseFeedFilters(rawParams);
  const { items, tags, counts, viewer, dataSource, lastSyncedAt } =
    await getPulseFeed(filters);

  const activeCategoryMeta = filters.category
    ? CATEGORY_MAP[filters.category]
    : null;

  const headingTitle =
    filters.view === "bookmarks"
      ? "Saved bookmarks"
      : activeCategoryMeta
        ? activeCategoryMeta.label
        : filters.view === "archive"
          ? "Archive (15–60 days)"
          : "All AI updates";

  const headingSubtitle =
    filters.view === "bookmarks"
      ? "Items saved permanently by your account — exempt from the 60-day cleanup."
      : activeCategoryMeta
        ? activeCategoryMeta.description
        : filters.view === "archive"
          ? "Historical updates aged 15 to 60 days before scheduled retention cleanup."
          : "High-signal releases, MCP servers, repositories, and guides from the last 14 days.";

  return (
    <div className="drawer lg:drawer-open bg-base-200/45 min-h-screen">
      <input
        id="pulse-sidebar-drawer"
        type="checkbox"
        className="drawer-toggle"
      />

      <div className="drawer-content flex min-h-screen flex-col">
        <header className="bg-base-100 border-base-300 sticky top-0 z-20 border-b px-4 py-3 sm:px-8">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label
                htmlFor="pulse-sidebar-drawer"
                aria-label="Open category navigation"
                className="btn btn-ghost btn-sm btn-square drawer-button lg:hidden"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  className="h-5 w-5"
                >
                  <path d="M3 5h14M3 10h14M3 15h14" strokeLinecap="round" />
                </svg>
              </label>

              <div>
                <h1 className="text-lg font-semibold tracking-tight sm:text-xl">
                  {headingTitle}
                </h1>
                <p className="text-base-content/65 hidden text-xs sm:block">
                  {headingSubtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {dataSource === "supabase" && viewer !== null && (
                <SyncSourcesButton />
              )}
              {(dataSource === "seed" || viewer !== null) && (
                <QuickAddModal tags={tags} />
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6 sm:px-8">
          {dataSource === "seed" && (
            <div
              role="status"
              className="alert alert-soft sm:alert-horizontal border-base-300 border text-xs"
            >
              <span>
                <strong>Local seed preview active:</strong> Browse all 6
                categories, multi-tag filters, Archive (15–60d), and a 68-day
                bookmarked item now. Copy{" "}
                <code className="bg-base-300 rounded px-1 py-0.5">
                  .env.example
                </code>{" "}
                to{" "}
                <code className="bg-base-300 rounded px-1 py-0.5">
                  .env.local
                </code>{" "}
                and run{" "}
                <code className="bg-base-300 rounded px-1 py-0.5">
                  supabase/migrations/0001_initial_schema.sql
                </code>{" "}
                to switch to live PostgreSQL.
              </span>
            </div>
          )}

          <FilterBar filters={filters} tags={tags} counts={counts} />

          <section aria-label="Aggregated items list" className="space-y-3">
            <div className="text-base-content/60 flex items-center justify-between px-1 text-xs">
              <span>
                Showing <strong className="text-base-content">{items.length}</strong>{" "}
                {items.length === 1 ? "item" : "items"}
              </span>
              <span>Sorted by newest activity</span>
            </div>

            {items.length === 0 ? (
              <EmptyState
                filters={filters}
                viewer={viewer}
                dataSource={dataSource}
              />
            ) : (
              <div className="space-y-3">
                {items.map((item) => (
                  <PulseCard key={item.id} item={item} filters={filters} />
                ))}
              </div>
            )}
          </section>
        </main>
      </div>

      <div className="drawer-side z-30">
        <label
          htmlFor="pulse-sidebar-drawer"
          aria-label="Close category navigation"
          className="drawer-overlay"
        />
        <CategorySidebar
          filters={filters}
          counts={counts}
          viewer={viewer}
          dataSource={dataSource}
          lastSyncedAt={lastSyncedAt}
        />
      </div>
    </div>
  );
}
