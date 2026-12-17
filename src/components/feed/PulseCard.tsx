import Link from "next/link";
import { BookmarkButton } from "@/components/feed/BookmarkButton";
import {
  CATEGORY_MAP,
  type FeedFilters,
  type PulseItem,
} from "@/lib/types";
import { buildFilterHref, toggleTagInList } from "@/lib/utils/filter-url";
import { DAY_MS } from "@/lib/utils/lifecycle";
import { parseHttpUrl } from "@/lib/utils/url-normalizer";

interface PulseCardProps {
  item: PulseItem;
  filters: FeedFilters;
}

function formatPublishedMeta(isoDate: string): {
  readable: string;
  relative: string;
} {
  const date = new Date(isoDate);
  if (!Number.isFinite(date.getTime())) {
    return { readable: "Unknown date", relative: "unavailable" };
  }
  const readable = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);

  const diffDays = Math.max(
    0,
    Math.floor((Date.now() - date.getTime()) / DAY_MS),
  );
  const relative =
    diffDays === 0 ? "Today" : diffDays === 1 ? "1d ago" : `${diffDays}d ago`;

  return { readable, relative };
}

export function PulseCard({ item, filters }: PulseCardProps) {
  const href = parseHttpUrl(item.sourceUrl)?.href;
  const categoryInfo = CATEGORY_MAP[item.category];
  const { readable, relative } = formatPublishedMeta(item.publishedAt);

  return (
    <article className="card card-border bg-base-100">
      <div className="card-body gap-3 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link
              href={buildFilterHref(filters, { category: item.category })}
              className="badge badge-soft badge-sm font-medium"
            >
              {categoryInfo.label}
            </Link>
            <span className="text-base-content/75 font-medium">
              {item.sourceName}
            </span>
            <time
              dateTime={item.publishedAt}
              title={readable}
              className="text-base-content/55 tabular-nums"
            >
              {readable} ({relative})
            </time>
          </div>

          <BookmarkButton
            itemId={item.id}
            initialBookmarked={item.isBookmarked}
          />
        </div>

        <h2 className="card-title max-w-[72ch] text-base leading-snug font-semibold sm:text-lg">
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline focus-visible:underline"
            >
              {item.title}
            </a>
          ) : item.title}
        </h2>

        <ul className="text-base-content/85 max-w-[74ch] list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
          {item.summaryBullets.map((bullet, idx) => (
            <li key={idx}>{bullet}</li>
          ))}
        </ul>

        <div className="card-actions items-center justify-between pt-1">
          <div className="flex flex-wrap gap-1.5" aria-label="Item tags">
            {item.tags.map((slug) => {
              const isSelected = filters.tags.includes(slug);
              return (
                <Link
                  key={slug}
                  href={buildFilterHref(filters, {
                    tags: toggleTagInList(filters.tags, slug),
                  })}
                  className={`badge badge-sm ${
                    isSelected ? "badge-neutral" : "badge-outline"
                  }`}
                >
                  #{slug}
                </Link>
              );
            })}
          </div>

          {href && (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="link link-hover text-base-content/65 text-xs font-medium"
            >
              Open source
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
