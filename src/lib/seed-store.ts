import {
  CATEGORY_SLUGS,
  type FeedCounts,
  type FeedFilters,
  type FeedResult,
  type PulseCategory,
  type PulseItem,
  type TagDefinition,
} from "@/lib/types";
import {
  classifyLifecycleBucket,
  computeEffectiveDate,
  DAY_MS,
} from "@/lib/utils/lifecycle";
import { normalizeUrl } from "@/lib/utils/url-normalizer";

export const SEED_TAG_CATALOG: TagDefinition[] = [
  { slug: "google-gemini", label: "#google-gemini", tagGroup: "ecosystem", sortOrder: 10 },
  { slug: "openai", label: "#openai", tagGroup: "ecosystem", sortOrder: 20 },
  { slug: "anthropic", label: "#anthropic", tagGroup: "ecosystem", sortOrder: 30 },
  { slug: "open-source", label: "#open-source", tagGroup: "ecosystem", sortOrder: 40 },
  { slug: "meta-llama", label: "#meta-llama", tagGroup: "ecosystem", sortOrder: 50 },
  { slug: "deepseek", label: "#deepseek", tagGroup: "ecosystem", sortOrder: 60 },

  { slug: "agents", label: "#agents", tagGroup: "domain", sortOrder: 10 },
  { slug: "mcp", label: "#mcp", tagGroup: "domain", sortOrder: 20 },
  { slug: "rag", label: "#rag", tagGroup: "domain", sortOrder: 30 },
  { slug: "data-engineering", label: "#data-engineering", tagGroup: "domain", sortOrder: 40 },
  { slug: "coding-tools", label: "#coding-tools", tagGroup: "domain", sortOrder: 50 },
  { slug: "evals", label: "#evals", tagGroup: "domain", sortOrder: 60 },
  { slug: "multimodal", label: "#multimodal", tagGroup: "domain", sortOrder: 70 },

  { slug: "release-notes", label: "#release-notes", tagGroup: "content_type", sortOrder: 10 },
  { slug: "repo", label: "#repo", tagGroup: "content_type", sortOrder: 20 },
  { slug: "benchmark", label: "#benchmark", tagGroup: "content_type", sortOrder: 30 },
  { slug: "guide", label: "#guide", tagGroup: "content_type", sortOrder: 40 },
  { slug: "discussion", label: "#discussion", tagGroup: "content_type", sortOrder: 50 },
];

interface SeedRow {
  id: string;
  title: string;
  summaryBullets: string[];
  sourceUrl: string;
  canonicalUrl: string;
  sourceName: string;
  externalId: string | null;
  category: PulseCategory;
  tags: string[];
  daysAgoPublished: number;
  daysAgoIngested: number;
  initiallyBookmarked?: boolean;
}

const INITIAL_SEED_ROWS: SeedRow[] = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    title: "Gemini 2.5 Flash Structured Outputs Add Native JSON Schema Recursion",
    summaryBullets: [
      "Supports recursive JSON Schema definitions and stricter enum enforcement at zero extra latency across free and paid tiers.",
      "Reduces malformed tool-calling payloads in multi-step agent pipelines without custom retry wrappers.",
    ],
    sourceUrl: "https://developers.googleblog.com/en/gemini-flash-structured-outputs-recursive",
    canonicalUrl: "https://developers.googleblog.com/en/gemini-flash-structured-outputs-recursive",
    sourceName: "Google Developers Blog",
    externalId: "rss:google-dev-01",
    category: "models_releases",
    tags: ["agents", "google-gemini", "release-notes"],
    daysAgoPublished: 1,
    daysAgoIngested: 1,
    initiallyBookmarked: true,
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    title: "Model Context Protocol (MCP) Streamable HTTP Transport Specification Lands",
    summaryBullets: [
      "Replaces dual SSE/POST endpoints with a unified streamable HTTP transport supporting stateless serverless deployments.",
      "Includes session resumption headers and OAuth 2.1 authorization metadata discovery out of the box.",
    ],
    sourceUrl: "https://modelcontextprotocol.io/specification/streamable-http",
    canonicalUrl: "https://modelcontextprotocol.io/specification/streamable-http",
    sourceName: "MCP Specification",
    externalId: "rss:mcp-spec-http",
    category: "tools_mcps_skills",
    tags: ["anthropic", "mcp", "open-source", "release-notes"],
    daysAgoPublished: 2,
    daysAgoIngested: 2,
    initiallyBookmarked: true,
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    title: "OpenAI Responses API Adds Built-In Remote MCP Server Connectors",
    summaryBullets: [
      "Allows passing remote MCP server definitions directly inside Responses API calls without hosting an intermediate proxy.",
      "Supports tool approval hooks and scoped token headers for production agent backends.",
    ],
    sourceUrl: "https://openai.com/index/responses-api-remote-mcp",
    canonicalUrl: "https://openai.com/index/responses-api-remote-mcp",
    sourceName: "OpenAI Blog",
    externalId: "rss:openai-mcp-01",
    category: "product_updates",
    tags: ["agents", "mcp", "openai", "release-notes"],
    daysAgoPublished: 3,
    daysAgoIngested: 3,
  },
  {
    id: "11111111-1111-4111-8111-111111111104",
    title: "pgvectorscale: High-Performance StreamingDiskANN Index for PostgreSQL",
    summaryBullets: [
      "Delivers sub-20ms p95 hybrid vector and metadata filtering over 50M embeddings on standard NVMe instances.",
      "Ships as an open-source Rust Postgres extension compatible with existing pgvector column types.",
    ],
    sourceUrl: "https://github.com/timescale/pgvectorscale",
    canonicalUrl: "https://github.com/timescale/pgvectorscale",
    sourceName: "GitHub",
    externalId: "gh:timescale/pgvectorscale",
    category: "hot_github_repos",
    tags: ["data-engineering", "open-source", "rag", "repo"],
    daysAgoPublished: 4,
    daysAgoIngested: 4,
  },
  {
    id: "11111111-1111-4111-8111-111111111105",
    title: "Building Deterministic Eval Harnesses for Production Coding Agents",
    summaryBullets: [
      "Walks through isolating git worktree fixtures, grading AST diffs alongside test exit codes, and tracking pass@k regressions.",
      "Demonstrates why 30 curated real-repo failure cases catch more prompt regressions than 1,000 synthetic unit snippets.",
    ],
    sourceUrl: "https://simonwillison.net/guides/deterministic-agent-evals",
    canonicalUrl: "https://simonwillison.net/guides/deterministic-agent-evals",
    sourceName: "Simon Willison",
    externalId: "rss:simonw-evals",
    category: "tutorials_guides",
    tags: ["agents", "coding-tools", "evals", "guide"],
    daysAgoPublished: 6,
    daysAgoIngested: 6,
  },
  {
    id: "11111111-1111-4111-8111-111111111106",
    title: "HN Thread: What Actually Survived 6 Months in Production RAG Pipelines?",
    summaryBullets: [
      "Practitioners report hybrid Postgres FTS plus reranking consistently beat complex graph-RAG setups on maintenance and latency.",
      "Document chunk provenance and incremental re-indexing emerged as the top engineering bottlenecks.",
    ],
    sourceUrl: "https://news.ycombinator.com/item?id=43910284",
    canonicalUrl: "https://news.ycombinator.com/item?id=43910284",
    sourceName: "Hacker News",
    externalId: "hn:43910284",
    category: "social_buzz",
    tags: ["data-engineering", "discussion", "rag"],
    daysAgoPublished: 8,
    daysAgoIngested: 8,
  },
  {
    id: "11111111-1111-4111-8111-111111111107",
    title: "DeepSeek Open-Sources Small Reasoning Distillations with Full Eval Scripts",
    summaryBullets: [
      "Releases Apache-2.0 weights in 7B and 14B parameter sizes tuned for math, SQL generation, and repository-level debugging.",
      "Publishes reproducible vLLM serving configs and quantized 4-bit throughput benchmarks.",
    ],
    sourceUrl: "https://github.com/deepseek-ai/deepseek-r-distill",
    canonicalUrl: "https://github.com/deepseek-ai/deepseek-r-distill",
    sourceName: "GitHub",
    externalId: "gh:deepseek-ai/deepseek-r-distill",
    category: "models_releases",
    tags: ["benchmark", "coding-tools", "deepseek", "open-source"],
    daysAgoPublished: 11,
    daysAgoIngested: 11,
  },
  {
    id: "11111111-1111-4111-8111-111111111108",
    title: "Anthropic Publishes Practical Patterns for Composable Agent Workflows",
    summaryBullets: [
      "Contrasts deterministic prompt-chaining, routing, and orchestrator-workers against unconstrained autonomous loops.",
      "Recommends starting with stateless structured calls and adding agent loops only when step counts cannot be predicted.",
    ],
    sourceUrl: "https://www.anthropic.com/research/building-effective-agents",
    canonicalUrl: "https://www.anthropic.com/research/building-effective-agents",
    sourceName: "Anthropic Research",
    externalId: "rss:anthropic-effective-agents",
    category: "tutorials_guides",
    tags: ["agents", "anthropic", "guide"],
    daysAgoPublished: 24,
    daysAgoIngested: 24,
  },
  {
    id: "11111111-1111-4111-8111-111111111109",
    title: "DuckDB 1.3 Adds Native Parquet Encryption and Faster HTTPFS Caching",
    summaryBullets: [
      "Speeds up local analytical pipelines over remote S3 and GCS Parquet lakes for feature engineering and LLM dataset curation.",
      "Reduces cold-query metadata roundtrips by caching Parquet footer indexes locally.",
    ],
    sourceUrl: "https://duckdb.org/news/duckdb-parquet-httpfs-release",
    canonicalUrl: "https://duckdb.org/news/duckdb-parquet-httpfs-release",
    sourceName: "DuckDB Blog",
    externalId: "rss:duckdb-1-3",
    category: "product_updates",
    tags: ["data-engineering", "open-source", "release-notes"],
    daysAgoPublished: 38,
    daysAgoIngested: 38,
  },
  {
    id: "11111111-1111-4111-8111-111111111110",
    title: "MCP Inspector CLI & Visual Protocol Debugger v0.14",
    summaryBullets: [
      "Provides interactive JSON-RPC trace inspection, schema validation, and mock prompt/resource testing for local MCP servers.",
      "Adds headless CLI mode for running automated MCP tool contract checks inside CI workflows.",
    ],
    sourceUrl: "https://github.com/modelcontextprotocol/inspector",
    canonicalUrl: "https://github.com/modelcontextprotocol/inspector",
    sourceName: "GitHub",
    externalId: "gh:modelcontextprotocol/inspector",
    category: "tools_mcps_skills",
    tags: ["coding-tools", "mcp", "open-source", "repo"],
    daysAgoPublished: 51,
    daysAgoIngested: 51,
  },
  {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Attention Is All You Need — Annotated Transformer Implementation",
    summaryBullets: [
      "Saved beyond the 60-day rolling window to demonstrate bookmarked items surviving scheduled retention purges.",
      "Pairs line-by-line PyTorch attention mechanics with modern FlashAttention memory-layout notes.",
    ],
    sourceUrl: "https://nlp.seas.harvard.edu/annotated-transformer",
    canonicalUrl: "https://nlp.seas.harvard.edu/annotated-transformer",
    sourceName: "Harvard NLP",
    externalId: "seed:bookmarked-68d",
    category: "tutorials_guides",
    tags: ["guide", "open-source"],
    daysAgoPublished: 68,
    daysAgoIngested: 68,
    initiallyBookmarked: true,
  },
];

interface SeedMemoryState {
  items: Omit<PulseItem, "isBookmarked">[];
  bookmarkedIds: Set<string>;
}

const globalForSeed = globalThis as unknown as {
  __pulseSeedState?: SeedMemoryState;
};

function getSeedState(): SeedMemoryState {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Supabase configuration is required in production.");
  }
  if (!globalForSeed.__pulseSeedState) {
    const nowMs = Date.now();
    const bookmarkedIds = new Set<string>();

    const items = INITIAL_SEED_ROWS.map((row) => {
      const publishedAt = new Date(
        nowMs - row.daysAgoPublished * DAY_MS,
      ).toISOString();
      const ingestedAt = new Date(
        nowMs - row.daysAgoIngested * DAY_MS,
      ).toISOString();
      const effectiveAt = computeEffectiveDate(
        publishedAt,
        ingestedAt,
      ).toISOString();

      if (row.initiallyBookmarked) {
        bookmarkedIds.add(row.id);
      }

      return {
        id: row.id,
        title: row.title,
        summaryBullets: row.summaryBullets,
        sourceUrl: row.sourceUrl,
        canonicalUrl: row.canonicalUrl,
        sourceName: row.sourceName,
        externalId: row.externalId,
        category: row.category,
        tags: [...row.tags].sort(),
        publishedAt,
        ingestedAt,
        effectiveAt,
      };
    });

    globalForSeed.__pulseSeedState = { items, bookmarkedIds };
  }

  return globalForSeed.__pulseSeedState;
}

function matchesSearchQuery(
  item: Omit<PulseItem, "isBookmarked">,
  query: string,
): boolean {
  if (!query) return true;
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/^#/, "").trim())
    .filter(Boolean);

  if (terms.length === 0) return true;

  const haystack = [
    item.title,
    item.sourceName,
    item.tags.join(" "),
    item.summaryBullets.join(" "),
  ]
    .join(" ")
    .toLowerCase();

  return terms.every((term) => haystack.includes(term));
}

export function querySeedFeed(filters: FeedFilters): FeedResult {
  const state = getSeedState();
  const now = new Date();

  const hydrated: PulseItem[] = state.items.map((item) => ({
    ...item,
    isBookmarked: state.bookmarkedIds.has(item.id),
  }));

  // Compute global window counts
  let feedTotal = 0;
  let archiveTotal = 0;
  let bookmarksTotal = 0;

  const byCategory = Object.fromEntries(
    CATEGORY_SLUGS.map((slug) => [slug, 0]),
  ) as Record<PulseCategory, number>;

  for (const item of hydrated) {
    const bucket = classifyLifecycleBucket(item.publishedAt, item.ingestedAt, now);
    if (bucket === "feed") feedTotal += 1;
    if (bucket === "archive") archiveTotal += 1;
    if (item.isBookmarked) bookmarksTotal += 1;

    const inActiveViewWindow =
      (filters.view === "feed" && bucket === "feed") ||
      (filters.view === "archive" && bucket === "archive") ||
      (filters.view === "bookmarks" && item.isBookmarked);

    if (inActiveViewWindow) {
      byCategory[item.category] += 1;
    }
  }

  const filtered = hydrated
    .filter((item) => {
      const bucket = classifyLifecycleBucket(item.publishedAt, item.ingestedAt, now);
      if (filters.view === "feed" && bucket !== "feed") return false;
      if (filters.view === "archive" && bucket !== "archive") return false;
      if (filters.view === "bookmarks" && !item.isBookmarked) return false;

      if (filters.category && item.category !== filters.category) return false;
      if (
        filters.tags.length > 0 &&
        !filters.tags.every((slug) => item.tags.includes(slug))
      ) {
        return false;
      }

      return matchesSearchQuery(item, filters.q);
    })
    .sort(
      (a, b) =>
        new Date(b.effectiveAt).getTime() - new Date(a.effectiveAt).getTime(),
    );

  const counts: FeedCounts = {
    feedTotal,
    archiveTotal,
    bookmarksTotal,
    byCategory,
  };

  return {
    items: filtered,
    tags: SEED_TAG_CATALOG,
    counts,
    viewer: { id: "local-seed-viewer", email: "local-preview@pulse.dev" },
    dataSource: "seed",
    lastSyncedAt: null,
  };
}

export function toggleSeedBookmark(itemId: string): { isBookmarked: boolean } {
  const state = getSeedState();
  const exists = state.items.some((item) => item.id === itemId);
  if (!exists) {
    throw new Error("Pulse item not found.");
  }

  if (state.bookmarkedIds.has(itemId)) {
    state.bookmarkedIds.delete(itemId);
    return { isBookmarked: false };
  }

  state.bookmarkedIds.add(itemId);
  return { isBookmarked: true };
}

export function addSeedPulseItem(input: {
  title: string;
  sourceUrl: string;
  sourceName: string;
  category: PulseCategory;
  summaryBullets: string[];
  tags: string[];
}): PulseItem {
  const state = getSeedState();
  const canonicalUrl = normalizeUrl(input.sourceUrl);

  const duplicate = state.items.find((i) => i.canonicalUrl === canonicalUrl);
  if (duplicate) {
    throw new Error("An item with this canonical URL already exists in the hub.");
  }

  const allowedSlugs = new Set(SEED_TAG_CATALOG.map((t) => t.slug));
  const invalidTags = input.tags.filter((slug) => !allowedSlugs.has(slug));
  if (invalidTags.length > 0) {
    throw new Error(
      `Invalid tag slug(s): ${invalidTags.join(", ")}. Every tag must exist in tag_catalog.`,
    );
  }

  const nowIso = new Date().toISOString();
  const created: Omit<PulseItem, "isBookmarked"> = {
    id: crypto.randomUUID(),
    title: input.title,
    summaryBullets: input.summaryBullets,
    sourceUrl: input.sourceUrl,
    canonicalUrl,
    sourceName: input.sourceName,
    externalId: null,
    category: input.category,
    tags: Array.from(new Set(input.tags)).sort(),
    publishedAt: nowIso,
    ingestedAt: nowIso,
    effectiveAt: nowIso,
  };

  state.items.unshift(created);
  return { ...created, isBookmarked: false };
}
