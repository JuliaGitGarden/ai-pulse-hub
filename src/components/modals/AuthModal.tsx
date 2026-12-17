"use client";

import { useRef, useState, useTransition } from "react";
import { signInWithPasswordAction } from "@/app/actions/auth";

export function AuthModal() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      const result = await signInWithPasswordAction(formData);
      if (!result.ok) {
        setError(result.error ?? "Sign-in failed.");
        return;
      }
      dialogRef.current?.close();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="btn btn-sm w-full"
      >
        Sign in (invited team)
      </button>

      <dialog ref={dialogRef} id="pulse_auth_modal" className="modal">
        <div className="modal-box max-w-sm space-y-4">
          <div>
            <h2 className="text-base font-semibold">Sign in to AI Pulse Hub</h2>
            <p className="text-base-content/70 mt-1 text-xs leading-relaxed">
              Access is limited to invited accounts (max 4 users) to manage
              personal bookmarks and add manual links.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <fieldset className="fieldset">
              <legend className="fieldset-legend">Email</legend>
              <input
                type="email"
                name="email"
                required
                autoComplete="email"
                placeholder="you@domain.com"
                className="input input-sm w-full"
              />
            </fieldset>

            <fieldset className="fieldset">
              <legend className="fieldset-legend">Password</legend>
              <input
                type="password"
                name="password"
                required
                autoComplete="current-password"
                placeholder="••••••••"
                className="input input-sm w-full"
              />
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
                {isPending ? "Signing in..." : "Sign in"}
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
