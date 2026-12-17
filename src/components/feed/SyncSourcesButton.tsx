"use client";

import { useState, useTransition } from "react";
import { syncSourcesNowAction } from "@/app/actions/ingest";

export function SyncSourcesButton() {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  function handleSync() {
    setFeedback(null);
    startTransition(async () => {
      const response = await syncSourcesNowAction();
      setFeedback({ ok: response.ok, text: response.message });
    });
  }

  return (
    <div className="flex items-center gap-2">
      {feedback && (
        <span
          role="status"
          className={`hidden text-xs md:inline ${
            feedback.ok ? "text-base-content/70" : "text-error"
          }`}
        >
          {feedback.text}
        </span>
      )}
      <button
        type="button"
        onClick={handleSync}
        disabled={isPending}
        className="btn btn-ghost border-base-300 btn-sm gap-1.5 border"
      >
        {isPending ? (
          <>
            <span className="loading loading-spinner loading-xs" />
            <span>Syncing...</span>
          </>
        ) : (
          <>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              className="h-3.5 w-3.5"
            >
              <path
                d="M16.5 10a6.5 6.5 0 0 1-11.2 4.5M3.5 10a6.5 6.5 0 0 1 11.2-4.5M14.8 3v3h-3M5.2 17v-3h3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Sync sources</span>
          </>
        )}
      </button>
    </div>
  );
}
