# AI Pulse Hub

A fast, high-signal AI news, tooling, MCP server, and repository intelligence aggregator built with **Next.js 16 (App Router)**, **TypeScript**, **Tailwind CSS v4 + daisyUI v5**, and **Supabase (PostgreSQL)**.

## Core Capabilities

- **6 Mutually Exclusive Categories:** Models & Releases, Product & Feature Updates, Tools/MCPs & Skills, Hot GitHub Repos, Tutorials & Guides, and Social & Community Buzz.
- **Canonical Grouped Tag Taxonomy:** Multi-select `AND` filtering (`GIN` array index `@>`) across Ecosystem (`#google-gemini`, `#openai`, `#anthropic`, `#open-source`, `#deepseek`, `#meta-llama`), Domain (`#agents`, `#mcp`, `#rag`, `#data-engineering`, `#coding-tools`, `#evals`, `#multimodal`), and Format tags—enforced at the database level via bidirectional PostgreSQL triggers.
- **Weighted Full-Text Search:** Stored PostgreSQL `tsvector` combining `'english'` prose stemming on titles/summaries with `'simple'` exact token matching on technical tags.
- **60-Day Rolling Lifecycle & Multi-User Private Bookmarks:**
  - **Latest 14 days:** Active main feed (`effective_at >= now() - 14 days`).
  - **Archive (15–60d):** Historical reference window.
  - **Saved bookmarks:** Private per-user bookmarks (`user_bookmarks` with Row-Level Security for up to 4 invited accounts) preserved permanently beyond the 60-day automated cleanup (`purge_expired_pulse_items()`).
- **Conductor + Specialist Ingestion Pipeline:**
  - **Deterministic Scouts:** GitHub Search REST API, official AI lab & ecosystem RSS/Atom feeds, and Hacker News Algolia API.
  - **Gatekeeper Deduplication:** Canonicalizes URLs (stripping `utm_*`, fragments, trailing slashes, `.git`) and filters already-stored URLs before LLM curation.
  - **Specialist Curator:** Batched **Gemini 2.5 Flash** JSON Schema Structured Outputs (`temperature: 0.1`) with automatic per-batch fallback to deterministic rules.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and add your Supabase and Gemini credentials (or run immediately without `.env.local` in **Local Seed Preview** mode).
3. In your Supabase SQL Editor / Explorer, run:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_prelaunch_security.sql`
   - `supabase/seed.sql`
4. Start the development server:
   ```bash
   npm run dev
   ```

## Scripts

- `npm run dev` — Start Next.js 16 Turbopack dev server
- `npm run build` — Production build check
- `npm run typecheck` — Strict TypeScript check (`tsc --noEmit`)
- `npm test` — Run Vitest unit & integration test suites
- `npm run pipeline:daily` — Run Conductor ingestion + 60-day retention purge (`-- --dry-run` supported)

## Scheduled Cloud Automation (GitHub Actions)

`.github/workflows/daily-pulse.yml` runs `npm run pipeline:daily` daily at `06:25 UTC`. Configure these repository secrets under **Settings → Secrets and variables → Actions**:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY`

Architectural rationale and trade-offs are documented in [DECISIONS.md](./DECISIONS.md).
