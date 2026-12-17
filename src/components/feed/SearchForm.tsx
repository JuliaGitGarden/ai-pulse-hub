"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { FeedFilters } from "@/lib/types";
import { buildFilterHref } from "@/lib/utils/filter-url";

interface SearchFormProps {
  filters: FeedFilters;
}

export function SearchForm({ filters }: SearchFormProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(filters.q);
  const [isPending, startTransition] = useTransition();

  // Keep input synced when URL query changes externally (e.g. "Reset filters")
  useEffect(() => {
    setValue(filters.q);
  }, [filters.q]);

  // Press "/" anywhere outside an input/textarea to jump straight to search
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA" &&
        document.activeElement?.tagName !== "SELECT"
      ) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Debounce live search navigation so typing stays smooth
  useEffect(() => {
    if (value.trim() === filters.q.trim()) {
      return;
    }

    const timer = window.setTimeout(() => {
      const href = buildFilterHref(filters, { q: value });
      startTransition(() => {
        router.replace(href, { scroll: false });
      });
    }, 240);

    return () => window.clearTimeout(timer);
  }, [value, filters, router]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const href = buildFilterHref(filters, { q: value });
    startTransition(() => {
      router.replace(href, { scroll: false });
    });
  }

  return (
    <form
      role="search"
      onSubmit={handleSubmit}
      className="w-full sm:max-w-md"
      aria-label="Search aggregated AI updates"
    >
      <label htmlFor="pulse-keyword-search" className="sr-only">
        Search titles, summaries, sources, and tags
      </label>
      <label className="input input-sm flex w-full items-center gap-2">
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          className="text-base-content/55 h-4 w-4 shrink-0"
        >
          <circle cx="8.5" cy="8.5" r="5.75" />
          <path d="M13 13l4 4" strokeLinecap="round" />
        </svg>
        <input
          ref={inputRef}
          id="pulse-keyword-search"
          type="search"
          name="q"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Search models, MCPs, repos, or keywords..."
          className="grow text-sm"
        />
        {isPending ? (
          <span
            aria-label="Filtering"
            className="loading loading-spinner loading-xs text-base-content/50"
          />
        ) : value ? (
          <button
            type="button"
            onClick={() => setValue("")}
            className="btn btn-ghost btn-xs px-1.5"
            aria-label="Clear search query"
          >
            Clear
          </button>
        ) : (
          <kbd className="kbd kbd-xs text-base-content/55 hidden sm:inline-flex">
            /
          </kbd>
        )}
      </label>
    </form>
  );
}
