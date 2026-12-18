import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { PulseLogo } from "@/components/ui/PulseLogo";

export const metadata: Metadata = {
  title: "System Blueprint — AI Pulse Hub Architecture, Workflow & 3D Atlas",
  description:
    "Interactive system architecture, web development workflow, radial star map, and rotatable 3D module dependency model for AI Pulse Hub.",
};

const BLUEPRINT_VIEWS = [
  {
    key: "architecture",
    label: "System Architecture",
    shortLabel: "Architecture",
    src: "/archify/system-architecture.html",
    summary: "Runtime topology across Next.js 16, Supabase RLS, GitHub Actions, and Gemini 3.5 Flash-Lite.",
  },
  {
    key: "workflow",
    label: "Dev & Delivery Workflow",
    shortLabel: "Workflow",
    src: "/archify/dev-workflow.html",
    summary: "End-to-end Milestone 1–3 build, isolated Codex worktree security audit, and zero-downtime Vercel release.",
  },
  {
    key: "atlas",
    label: "Star Map & 3D Atlas",
    shortLabel: "3D Atlas",
    src: "/archify/code-atlas.html",
    summary: "Interactive radial dependency star map, rotatable 3D module graph, and static code findings.",
  },
] as const;

const tabSchema = z
  .enum(["architecture", "workflow", "atlas"])
  .catch("architecture");

interface BlueprintPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function BlueprintPage({
  searchParams,
}: BlueprintPageProps) {
  const raw = await searchParams;
  const rawTab = Array.isArray(raw.tab) ? raw.tab[0] : raw.tab;
  const activeKey = tabSchema.parse(rawTab);

  const activeView =
    BLUEPRINT_VIEWS.find((v) => v.key === activeKey) ?? BLUEPRINT_VIEWS[0];

  return (
    <div className="bg-base-100 flex h-dvh flex-col overflow-hidden">
      <header className="bg-base-100 border-base-300 flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="btn btn-ghost border-base-300 btn-sm gap-1.5 border"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              className="h-4 w-4"
            >
              <path
                d="M12.5 5l-5 5 5 5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Back to feed</span>
          </Link>

          <div className="hidden items-center gap-2 md:flex">
            <PulseLogo className="h-5 w-5 shrink-0" />
            <h1 className="text-sm font-semibold tracking-tight">
              System Blueprint
            </h1>
          </div>
        </div>

        <nav
          role="tablist"
          aria-label="System blueprint views"
          className="tabs tabs-box tabs-sm overflow-x-auto whitespace-nowrap"
        >
          {BLUEPRINT_VIEWS.map((view) => {
            const isSelected = view.key === activeView.key;
            return (
              <Link
                key={view.key}
                role="tab"
                aria-selected={isSelected}
                href={
                  view.key === "architecture"
                    ? "/architecture"
                    : `/architecture?tab=${view.key}`
                }
                className={`tab ${isSelected ? "tab-active font-medium" : ""}`}
              >
                <span className="sm:hidden">{view.shortLabel}</span>
                <span className="hidden sm:inline">{view.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2 sm:flex">
          <a
            href={activeView.src}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-ghost btn-xs gap-1"
          >
            <span>Full screen</span>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              className="h-3.5 w-3.5"
            >
              <path
                d="M7 4h9v9M16 4L6 14"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </a>
        </div>
      </header>

      <main className="relative min-h-0 flex-1">
        <iframe
          key={activeView.key}
          src={activeView.src}
          title={`${activeView.label} — ${activeView.summary}`}
          className="h-full w-full border-0"
        />
      </main>
    </div>
  );
}
