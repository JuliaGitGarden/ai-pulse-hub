# Architectural Decision Log — AI Pulse Hub

This log records key technical decisions, trade-offs considered, and rationale so future contributors and coding agents stay aligned.

---

## ADR-001: Standalone Repository Root inside `ai-pulse-hub/`
- **Date:** 2026-12-17
- **Decision:** Host the Next.js application, Git repository, Supabase SQL migrations, and Vitest suite directly inside `ai-pulse-hub/`, keeping `my-prompt/` git-ignored.
- **Rationale:** The parent workspace (`Personal - Web Dev`) holds multiple projects. Isolating `ai-pulse-hub/` keeps dependencies, Git history, CI workflows, and Vercel root directory settings self-contained.

---

## ADR-002: Next.js 16 (App Router) + Tailwind CSS v4 + daisyUI v5
- **Date:** 2026-12-17
- **Decision:** Target Next.js `^16.3` (React `19`, async `searchParams` Server Components), Tailwind CSS `^4.3` (`@import "tailwindcss"` CSS-first setup), daisyUI `^5.7`, `@supabase/supabase-js@^2.120` + `@supabase/ssr`, and Zod `^4.6`.
- **Rationale:**
  - Filtering (`?category=...&tags=...&q=...&view=feed|archive|bookmarks`) lives in URL search parameters, enabling server-rendered initial loads, shareable filter URLs, and zero client-state drift.
  - Avoids deprecated APIs (`tailwind.config.js`, synchronous `searchParams`, `@supabase/auth-helpers-nextjs`).

---

## ADR-003: Hybrid Tag Storage (`pulse_items.tags TEXT[]` + `tag_catalog` + DB Trigger)
- **Date:** 2026-12-17
- **Decision:** Store assigned tags as `TEXT[]` on `public.pulse_items` indexed with `GIN (tags)`, backed by `public.tag_catalog (slug, label, tag_group, sort_order)` and enforced at write time via a `BEFORE INSERT OR UPDATE` trigger (`enforce_pulse_item_tags_exist`).
- **Trade-offs Considered:**
  - *Pure M:N junction table (`item_tags`):* Native foreign keys, but multi-tag `AND` intersection combined with full-text search and pagination in Supabase PostgREST requires custom RPCs instead of composable queries.
  - *Unconstrained `TEXT[]` alone:* Fast `@>` GIN queries, but loses tag group metadata (`ecosystem` / `domain` / `content_type`) and permits tag typos from LLM auto-tagging.
- **Rationale:** Combining `TEXT[]` + `GIN` with `tag_catalog` and a lightweight `tags <@ ARRAY(SELECT slug FROM public.tag_catalog)` trigger gives zero-join sub-millisecond `.contains('tags', selectedTags)` queries *and* strict database-level taxonomy integrity.

---

## ADR-004: Multi-User Private Bookmarks (Up to 4 Invited Users) & 60-Day Retention
- **Date:** 2026-12-17
- **Decision:**
  - Replace a single `is_bookmarked BOOLEAN` column on `pulse_items` with a per-user junction table `public.user_bookmarks (user_id, item_id)` referencing `auth.users(id)` and `pulse_items(id)` with `ON DELETE CASCADE`.
  - Keep `pulse_items` (`<= 60 days`) publicly readable (`SELECT`) for zero-friction browsing, while restricting `user_bookmarks` (`auth.uid() = user_id`) and manual submissions (`submitted_by`) to up to 4 invited accounts (with public signups disabled in Supabase Auth).
  - Evaluate retention against `GREATEST(published_at, ingested_at)` so newly discovered older repos/guides still receive a full 14-day Main Feed / 60-day Archive window.
  - Purge items `> 60 days` old **only when `NOT EXISTS` any row in `user_bookmarks`** for that item, and restrict `SELECT` on `> 60 day` rows via RLS exclusively to users who bookmarked them.
- **Rationale:** Prevents one user's unbookmark action from deleting another user's saved item, avoids duplicating news rows across users on Supabase Free Tier, and prevents bookmark metadata leakage across users.

---

## ADR-005: Weighted Full-Text Search with Mixed Dictionaries
- **Date:** 2026-12-17
- **Decision:** Use a `GENERATED ALWAYS AS ... STORED` `tsvector` column (`search_vector`) indexed with `GIN`, weighting `title` (`A`, `'english'`), `tags` (`B`, `'simple'`), `source_name` (`B`, `'english'`), and `summary_bullets` (`C`, `'english'`).
- **Rationale:** English stemming helps natural-language queries (`"agents"` matches `"agent"`), while `'simple'` on `tags` preserves exact technical slugs (`mcp`, `rag`, `o3`) without stemmer distortion.

---

## ADR-006: Social Sources Scope & Automated Runtime Pipeline (Option 4B)
- **Date:** 2026-12-17
- **Decision:**
  - **Skip X/Twitter API & scraping:** Source *Social & Community Buzz* from Hacker News (Algolia API), Reddit/Bluesky public feeds, and curated AI newsletters/RSS, paired with an authenticated Quick-Add URL modal for manual links.
  - **Build-Time vs. Runtime Split:** Use **Codex** at build time to implement and audit Milestone 2/3 data pipelines and tests; use **Google Gemini API (`GEMINI_API_KEY` Free Tier, `gemini-2.5-flash`)** with Zod Structured Outputs executed via scheduled **GitHub Actions Cron** at runtime.
- **Rationale:** X's free tier is write-only and scrapers are brittle/ToS-violating. Running the daily pipeline via GitHub Actions + stateless Gemini structured outputs costs \$0/month, avoids serverless 10s timeouts, runs reliably when the developer's PC is off, and generates external HTTPS traffic so Supabase Free Tier never auto-pauses after 7 days.

---

## ADR-007: Milestone 2 Deterministic Scout Pipeline & Zero-Dependency XML Parsing
- **Date:** 2026-12-17
- **Decision:**
  - Implement three fault-isolated deterministic Scouts (`github-scout.ts`, `rss-scout.ts`, `hackernews-scout.ts`) orchestrated via `Promise.allSettled` inside `conductor.ts`.
  - Parse RSS 2.0 and Atom 1.0 feeds with a dedicated pure TypeScript parser (`xml-feed-parser.ts`) instead of `rss-parser` / `xml2js`.
  - Perform batch URL canonicalization and Supabase `canonical_url` deduplication (`gatekeeper.ts`) *before* curation, backed by a `CandidateCurator` interface (`deterministicCurator` in Milestone 2; Gemini 2.5 Flash Structured Outputs in Milestone 3).
- **Rationale:**
  - Eliminates transitive XML parser vulnerabilities/XXE surface while properly handling `CDATA`, HTML entity decoding, and Atom `rel="alternate"` link selection.
  - Pre-filtering already-stored `canonical_url` rows ensures Milestone 3's LLM Curator only ever processes net-new items.

---

## ADR-008: Milestone 3 Gemini 2.5 Flash Structured Output Curator & GitHub Actions Runner
- **Date:** 2026-12-17
- **Decision:**
  - Implement `createGeminiCurator` (`src/lib/ingestion/gemini-curator.ts`) against `generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent` using `x-goog-api-key` headers, `responseMimeType: "application/json"`, OpenAPI `responseSchema` enums, and Zod post-validation.
  - Batch net-new candidates in groups of 10 (`temperature: 0.1`), isolate untrusted external titles/summaries inside `<untrusted_candidates_json>`, reconstruct URLs/timestamps strictly from original Scout data, and fall back per batch to `deterministicCurator` on API errors or missing keys.
  - Orchestrate both ingestion and `purge_expired_pulse_items()` via `runDailyMaintenance` (`POST /api/cron/daily` and `npm run pipeline:daily`), scheduled daily at `06:25 UTC` in `.github/workflows/daily-pulse.yml`.
- **Rationale:**
  - Batching 10 items per call keeps a 30-item morning digest at just 3 requests—well below Gemini Free Tier RPM limits.
  - Running `npm run pipeline:daily` directly inside GitHub Actions updates Supabase and purges expired (`>60d`, unbookmarked) items daily even when the developer's PC is off and without requiring a paid serverless host.

---

## ADR-009 — Pre-launch security boundaries (2026-12-17)

- Apply migration 0002 on PostgreSQL 15 or newer before deploying the matching application and scheduled writer. Explicit table and column grants narrow inherited project defaults. A new bookmark requires both the caller's user ID and an item inside the public 60-day window. Supabase Auth manages invitations, with public signups and anonymous sign-ins disabled. Production requires HTTPS Supabase configuration. The shared seed account is for local development.
- Cleanup runs with the service role's existing table privileges and an empty function search path. It releases expired canonical URLs from deduplication in the same transaction that removes unbookmarked items. A later submission can create a fresh public row while the previous saved copy stays private. Otherwise, a known URL and a duplicate-key error could disclose another user's save. The batch lookup accepts URLs in the RPC body. Active URLs stay unique during concurrent inserts.
- Bookmark isolation tests execute both migrations in embedded PostgreSQL with four user identities and broad initial grants. These tests cover database behavior. The hosted Auth settings and PostgREST configuration require deployment verification.
- Quick-Add, ingestion and rendered links accept absolute HTTP and HTTPS URLs up to 2,048 characters. A database write trigger checks schemes on direct writes. A legacy unsafe URL displays as plain text. Secret-bearing clients reject redirects and server code returns controlled error messages.
- The scouts cap decoded responses at 4 MiB for XML and 512 KiB for GitHub and Hacker News. Gemini responses are limited to 128 KiB. A SAX parser rejects DTDs and limits nesting to 64 levels. Oversized feeds lose that run's coverage. Gemini failures use the deterministic curator. Manual sync reserves a two-minute database cooldown before starting work, including when a request fails.
- Permission and tag-catalog maintenance tests cover referenced slugs. Catalog renames and deletions briefly lock item writes while checking references. Normal feed reads continue.
