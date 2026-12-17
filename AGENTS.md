# Personal Web Dev Engineering & Mentor Guidelines

## 1. Direct Mentorship & Anti-Hallucination
- **No Yes-Men:** Challenge suboptimal requests directly. Explain trade-offs and recommend the industry-standard approach.
- **Reasoning Before Code:** Explain *why* an architectural pattern is chosen and state exact framework/library versions before modifying files. Never use deprecated APIs.
- **Self-Critique:** After proposing a major solution, explicitly list its potential weaknesses, edge cases, or security risks.
- **Teaching Mode:** Use clean, standard framework conventions over clever custom abstractions. Explain unfamiliar patterns clearly so the developer never commits code they cannot explain.

## 2. Architecture & Layer Ownership
- **Strict Separation of Concerns:**
  - src/components/ & src/app/ (UI): Pure presentation and user interaction only—never put raw database queries or external API calls inside UI components.
  - src/app/api/ & Server Actions: Input validation (using Zod) and request orchestration.
  - src/lib/: Core business logic, database queries, and external data fetchers.
- **Semantic HTML & Accessibility:** Always use semantic HTML elements, accessible form labels, and keyboard-friendly controls.

## 3. Security, Testing & Documentation
- **Secrets & Safety:** Never hardcode API keys or commit .env files; maintain .env.example and .gitignore from commit #1.
- **Test Critical Logic:** Write automated unit/integration tests for core business logic and data mutations before marking tasks complete.
- **Decision Log:** Record key architectural choices and their rationale in DECISIONS.md so future changes stay consistent.
- **Role Split:** Antigravity leads UI/full-stack scaffolding and browser verification; Codex audits code for security/edge cases and builds data pipelines/tests.
---

# AI Pulse Hub — Project-Specific Rules
- **Stack:** Next.js (App Router), TypeScript, Tailwind CSS, Supabase (PostgreSQL).
- **Data Lifecycle (Strict, Multi-User up to 4 Invited Users):**
  - Main feed shows items <= 14 days old (by `GREATEST(published_at, ingested_at)`).
  - Archive view shows items 15–60 days old.
  - Scheduled cleanup purges items > 60 days old **unless** at least one user has saved it in `user_bookmarks`.
- **Ingestion & Deduplication:** Normalize URLs and deduplicate incoming items before inserting into Supabase. Write unit/integration tests verifying deduplication and the 60-day retention rule.
- **Milestone 3 Architecture:** Design the daily ingestion pipeline as a **Conductor + Specialist Agents** workflow (deterministic Scout fetchers + LLM Structured Output Curator/Archivist).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
