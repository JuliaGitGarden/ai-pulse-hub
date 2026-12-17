"use client";

import { useOptimistic, useState, useTransition } from "react";
import { toggleBookmarkAction } from "@/app/actions/items";

interface BookmarkButtonProps {
  itemId: string;
  initialBookmarked: boolean;
}

export function BookmarkButton({
  itemId,
  initialBookmarked,
}: BookmarkButtonProps) {
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [optimisticSaved, setOptimisticSaved] = useOptimistic(
    initialBookmarked,
    (_current, nextValue: boolean) => nextValue,
  );

  function handleToggle() {
    setErrorMessage(null);
    const targetState = !optimisticSaved;

    startTransition(async () => {
      setOptimisticSaved(targetState);
      const response = await toggleBookmarkAction(itemId);
      if (!response.ok && response.error) {
        setErrorMessage(response.error);
      }
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleToggle}
        disabled={isPending}
        aria-pressed={optimisticSaved}
        aria-label={
          optimisticSaved
            ? "Saved permanently — click to remove bookmark"
            : "Save bookmark permanently"
        }
        className={`btn btn-xs gap-1.5 ${
          optimisticSaved ? "btn-neutral" : "btn-ghost border-base-300 border"
        }`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill={optimisticSaved ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.6"
          className="h-3.5 w-3.5"
        >
          <path
            d="M5 3.75A1.25 1.25 0 0 1 6.25 2.5h7.5A1.25 1.25 0 0 1 15 3.75v13.19a.5.5 0 0 1-.81.39L10 13.98l-4.19 3.35a.5.5 0 0 1-.81-.39V3.75Z"
            strokeLinejoin="round"
          />
        </svg>
        <span>{optimisticSaved ? "Saved" : "Save"}</span>
      </button>
      {errorMessage && (
        <span role="alert" className="text-error max-w-48 text-right text-xs">
          {errorMessage}
        </span>
      )}
    </div>
  );
}
