"use client";

import { useRef, useState, useTransition } from "react";
import { quickAddItemAction } from "@/app/actions/items";
import { CATEGORY_DEFINITIONS, type TagDefinition } from "@/lib/types";

interface QuickAddModalProps {
  tags: TagDefinition[];
}

export function QuickAddModal({ tags }: QuickAddModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      const response = await quickAddItemAction(formData);
      if (!response.ok) {
        setError(response.error ?? "Could not save item.");
        return;
      }
      formRef.current?.reset();
      dialogRef.current?.close();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="btn btn-primary btn-sm"
      >
        Add link
      </button>

      <dialog ref={dialogRef} id="pulse_quick_add_modal" className="modal">
        <div className="modal-box max-w-lg space-y-4">
          <div>
            <h2 className="text-base font-semibold">Add link to AI Pulse Hub</h2>
            <p className="text-base-content/70 mt-1 text-xs leading-relaxed">
              Save a notable social post, repository, or release manually. URLs
              are normalized and deduplicated automatically.
            </p>
          </div>

          <form ref={formRef} onSubmit={handleSubmit} className="space-y-3">
            <fieldset className="fieldset">
              <legend className="fieldset-legend">Headline</legend>
              <input
                type="text"
                name="title"
                required
                minLength={6}
                maxLength={180}
                placeholder="Concise, descriptive title"
                className="input input-sm w-full"
              />
            </fieldset>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <fieldset className="fieldset">
                <legend className="fieldset-legend">Source URL</legend>
                <input
                  type="url"
                  name="sourceUrl"
                  required
                  placeholder="https://..."
                  className="input input-sm w-full"
                />
              </fieldset>

              <fieldset className="fieldset">
                <legend className="fieldset-legend">Source name</legend>
                <input
                  type="text"
                  name="sourceName"
                  required
                  placeholder="GitHub, Hacker News, X..."
                  className="input input-sm w-full"
                />
              </fieldset>
            </div>

            <fieldset className="fieldset">
              <legend className="fieldset-legend">Category</legend>
              <select
                name="category"
                required
                defaultValue="social_buzz"
                className="select select-sm w-full"
              >
                {CATEGORY_DEFINITIONS.map((cat) => (
                  <option key={cat.slug} value={cat.slug}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </fieldset>

            <fieldset className="fieldset">
              <legend className="fieldset-legend">Summary bullet 1</legend>
              <input
                type="text"
                name="bulletOne"
                required
                minLength={10}
                maxLength={240}
                placeholder="What shipped or what is the core technical takeaway?"
                className="input input-sm w-full"
              />
            </fieldset>

            <fieldset className="fieldset">
              <legend className="fieldset-legend">Summary bullet 2</legend>
              <input
                type="text"
                name="bulletTwo"
                required
                minLength={10}
                maxLength={240}
                placeholder="Why does it matter in practice?"
                className="input input-sm w-full"
              />
            </fieldset>

            <fieldset className="fieldset">
              <legend className="fieldset-legend">Canonical tags (up to 6)</legend>
              <div className="border-base-300 flex max-h-32 flex-wrap gap-2 overflow-y-auto rounded p-2 border">
                {tags.map((tag) => (
                  <label
                    key={tag.slug}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-xs"
                  >
                    <input
                      type="checkbox"
                      name="tags"
                      value={tag.slug}
                      className="checkbox checkbox-xs"
                    />
                    <span>{tag.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {error && (
              <div role="alert" className="alert alert-error alert-soft text-xs">
                <span>{error}</span>
              </div>
            )}

            <div className="modal-action">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="btn btn-ghost btn-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="btn btn-primary btn-sm"
              >
                {isPending ? "Saving..." : "Save to hub"}
              </button>
            </div>
          </form>
        </div>
        <form method="dialog" className="modal-backdrop">
          <button>close</button>
        </form>
      </dialog>
    </>
  );
}
