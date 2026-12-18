import Link from "next/link";
import { signOutAction } from "@/app/actions/auth";
import { AuthModal } from "@/components/modals/AuthModal";
import { PulseLogo } from "@/components/ui/PulseLogo";
import {
  CATEGORY_DEFINITIONS,
  type AuthViewer,
  type FeedCounts,
  type FeedFilters,
} from "@/lib/types";
import { buildFilterHref } from "@/lib/utils/filter-url";

interface CategorySidebarProps {
  filters: FeedFilters;
  counts: FeedCounts;
  viewer: AuthViewer | null;
  dataSource: "supabase" | "seed";
  lastSyncedAt: string | null;
}

export function CategorySidebar({
  filters,
  counts,
  viewer,
  dataSource,
  lastSyncedAt,
}: CategorySidebarProps) {
  const activeWindowTotal =
    filters.view === "feed"
      ? counts.feedTotal
      : filters.view === "archive"
        ? counts.archiveTotal
        : counts.bookmarksTotal;

  return (
    <aside
      aria-label="Category navigation"
      className="bg-base-200 border-base-300 flex min-h-full w-72 flex-col justify-between border-r p-4"
    >
      <div className="space-y-6">
        <div className="px-2 pt-1">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight"
          >
            <PulseLogo className="h-6 w-6 shrink-0" />
            <span>AI Pulse Hub</span>
          </Link>
          <p className="text-base-content/65 mt-1 text-xs leading-relaxed">
            Curated models, MCP tooling, repositories, and engineering briefs.
          </p>
        </div>

        <nav aria-label="Feed categories">
          <div className="text-base-content/60 px-3 pb-1.5 text-xs font-medium">
            Categories
          </div>
          <ul className="menu w-full gap-0.5 p-0">
            <li>
              <Link
                href={buildFilterHref(filters, { category: null })}
                aria-current={filters.category === null ? "page" : undefined}
                className={`flex items-center justify-between py-2 text-sm ${
                  filters.category === null ? "menu-active font-medium" : ""
                }`}
              >
                <span>All categories</span>
                <span className="badge badge-sm badge-ghost tabular-nums">
                  {activeWindowTotal}
                </span>
              </Link>
            </li>

            {CATEGORY_DEFINITIONS.map((cat) => {
              const isActive = filters.category === cat.slug;
              const count = counts.byCategory[cat.slug] ?? 0;

              return (
                <li key={cat.slug}>
                  <Link
                    href={buildFilterHref(filters, { category: cat.slug })}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex items-center justify-between py-2 text-sm ${
                      isActive ? "menu-active font-medium" : ""
                    }`}
                  >
                    <span className="truncate">{cat.label}</span>
                    <span className="badge badge-sm badge-ghost tabular-nums">
                      {count}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div className="border-base-300 space-y-3 border-t pt-4">
        <Link
          href="/architecture"
          className="btn btn-ghost border-base-300 btn-sm w-full justify-between border font-normal"
        >
          <span className="inline-flex items-center gap-2">
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.65"
              className="text-base-content/70 h-4 w-4"
            >
              <circle cx="10" cy="10" r="6.75" />
              <path
                d="M10 3.25v13.5M3.25 10h13.5"
                strokeLinecap="round"
              />
            </svg>
            <span>System Blueprint &amp; 3D</span>
          </span>
          <span className="badge badge-xs badge-ghost">3 views</span>
        </Link>

        <div className="bg-base-100 border-base-300 rounded-box border p-3 text-xs">
          <div className="flex items-center justify-between gap-2 font-medium">
            <span>Retention lifecycle</span>
            <span
              className={`badge badge-xs ${
                dataSource === "supabase" ? "badge-success" : "badge-soft"
              }`}
            >
              {dataSource === "supabase" ? "Supabase live" : "Seed preview"}
            </span>
          </div>
          <p className="text-base-content/65 mt-1 leading-relaxed">
            Main feed shows 14 days. Archive holds days 15–60. Unbookmarked
            items purge after day 60.
          </p>
          {lastSyncedAt && (
            <p className="text-base-content/55 border-base-300 mt-2 border-t pt-1.5 tabular-nums">
              Last sync:{" "}
              {new Intl.DateTimeFormat("en-US", {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              }).format(new Date(lastSyncedAt))}
            </p>
          )}
        </div>

        <div className="px-1 text-xs">
          {dataSource === "seed" ? (
            <p className="text-base-content/65">
              Previewing local seed data. Add Supabase keys in{" "}
              <code className="bg-base-300 rounded px-1 py-0.5">.env.local</code>{" "}
              for 4-user login.
            </p>
          ) : viewer ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-base-content/75 truncate" title={viewer.email}>
                {viewer.email}
              </span>
              <form action={signOutAction}>
                <button type="submit" className="btn btn-ghost btn-xs">
                  Sign out
                </button>
              </form>
            </div>
          ) : (
            <AuthModal />
          )}
        </div>
      </div>
    </aside>
  );
}
