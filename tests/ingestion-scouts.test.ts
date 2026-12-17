import { describe, expect, it } from "vitest";
import { POST as ingestPost } from "@/app/api/cron/ingest/route";
import { deterministicCurator } from "@/lib/ingestion/deterministic-curator";
import {
  filterNewCandidates,
  normalizeAndDeduplicateCandidates,
} from "@/lib/ingestion/gatekeeper";
import { runGitHubScout } from "@/lib/ingestion/scouts/github-scout";
import { runHackerNewsScout } from "@/lib/ingestion/scouts/hackernews-scout";
import { parseXmlFeed } from "@/lib/ingestion/scouts/xml-feed-parser";
import type { RawScoutCandidate } from "@/lib/ingestion/types";
import { SEED_TAG_CATALOG } from "@/lib/seed-store";

describe("parseXmlFeed (RSS 2.0 & Atom 1.0)", () => {
  it("parses RSS 2.0 CDATA, strips HTML tags, and decodes entities", () => {
    const rss = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <item>
            <title><![CDATA[Introducing Gemini&#8217;s Agent SDK &amp; Tools]]></title>
            <link>https://developers.googleblog.com/en/agent-sdk?utm_source=rss</link>
            <guid>post-101</guid>
            <pubDate>Wed, 16 Dec 2026 10:00:00 GMT</pubDate>
            <description><![CDATA[<p>First clean sentence for engineers.</p><p>Second sentence covering latency benchmarks.</p>]]></description>
          </item>
        </channel>
      </rss>`;

    const entries = parseXmlFeed(rss, "https://developers.googleblog.com");
    expect(entries).toHaveLength(1);
    expect(entries[0]?.title).toBe("Introducing Gemini’s Agent SDK & Tools");
    expect(entries[0]?.link).toBe(
      "https://developers.googleblog.com/en/agent-sdk?utm_source=rss",
    );
    expect(entries[0]?.summary).toBe(
      "First clean sentence for engineers. Second sentence covering latency benchmarks.",
    );
  });

  it("prefers Atom rel='alternate' links over rel='self' and resolves relative URLs", () => {
    const atom = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <id>tag:simonwillison.net,2026:1</id>
          <title>Practical MCP Evals</title>
          <link rel="self" href="https://simonwillison.net/atom/entry/1" />
          <link rel="alternate" type="text/html" href="/2026/Dec/16/mcp-evals/" />
          <published>2026-12-16T08:30:00Z</published>
          <summary type="html">Testing MCP servers deterministically in CI.</summary>
        </entry>
      </feed>`;

    const entries = parseXmlFeed(atom, "https://simonwillison.net/tags/ai.atom");
    expect(entries).toHaveLength(1);
    expect(entries[0]?.link).toBe(
      "https://simonwillison.net/2026/Dec/16/mcp-evals/",
    );
  });
});

describe("GitHub & Hacker News deterministic scouts", () => {
  it("deduplicates GitHub repos across queries and captures stars and topics", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          items: [
            {
              id: 99,
              full_name: "acme/fast-mcp-server",
              html_url: "https://github.com/acme/fast-mcp-server",
              description: "Zero-overhead TypeScript MCP server toolkit.",
              stargazers_count: 340,
              language: "TypeScript",
              topics: ["mcp", "agents", "rogue-unlisted-topic"],
              created_at: new Date().toISOString(),
              pushed_at: new Date().toISOString(),
            },
          ],
        }),
        { status: 200 },
      );

    const { candidates, warnings } = await runGitHubScout({
      fetchImpl: mockFetch,
    });
    expect(warnings).toHaveLength(0);
    // Both queries returned the same repo; Scout should emit it once
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.externalId).toBe("gh:acme/fast-mcp-server");
    expect(candidates[0]?.metrics?.stars).toBe(340);
  });

  it("filters Hacker News hits to AI-signal titles only", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          hits: [
            {
              objectID: "1001",
              title: "Show HN: Minimal Postgres RAG reranker in 200 lines",
              url: "https://example.org/pg-rag",
              points: 142,
              num_comments: 53,
              created_at: new Date().toISOString(),
            },
            {
              objectID: "1002",
              title: "How I restored a 1974 mechanical wristwatch",
              url: "https://example.org/watch",
              points: 310,
              num_comments: 88,
              created_at: new Date().toISOString(),
            },
          ],
        }),
        { status: 200 },
      );

    const { candidates } = await runHackerNewsScout({ fetchImpl: mockFetch });
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.externalId).toBe("hn:1001");
  });
});

describe("Gatekeeper deduplication & Deterministic Curator", () => {
  const allowedSlugs = SEED_TAG_CATALOG.map((t) => t.slug);

  it("deduplicates cross-scout URLs and filters out existing DB canonical URLs", async () => {
    const raw: RawScoutCandidate[] = [
      {
        scout: "rss",
        title: "OpenAI Launches New Agent Eval Suite",
        sourceUrl: "https://openai.com/index/agent-evals/?utm_source=rss",
        sourceName: "OpenAI News",
        externalId: "rss:1",
        publishedAt: "2026-12-16T12:00:00Z",
        rawSummary:
          "OpenAI released an automated benchmark harness for multi-turn tool use. It ships with reproducible grading dockerfiles.",
        defaultCategory: "models_releases",
        hintTags: ["openai", "unknown-hint-slug"],
      },
      {
        scout: "hackernews",
        title: "OpenAI Agent Eval Suite (HN duplicate link)",
        sourceUrl: "http://www.openai.com/index/agent-evals#comments",
        sourceName: "Hacker News",
        externalId: "hn:999",
        publishedAt: "2026-12-16T13:00:00Z",
        rawSummary: "",
        defaultCategory: "social_buzz",
      },
      {
        scout: "github",
        title: "org/existing-repo — Already in Supabase",
        sourceUrl: "https://github.com/org/existing-repo.git/",
        sourceName: "GitHub",
        externalId: "gh:org/existing-repo",
        publishedAt: "2026-12-16T10:00:00Z",
        rawSummary: "Existing repository.",
        defaultCategory: "hot_github_repos",
      },
    ];

    const { normalized } = normalizeAndDeduplicateCandidates(raw);
    expect(normalized).toHaveLength(2);

    const { fresh, skippedExisting } = await filterNewCandidates(
      normalized,
      async () => new Set(["https://github.com/org/existing-repo"]),
    );

    expect(skippedExisting).toBe(1);
    expect(fresh).toHaveLength(1);

    const curated = await deterministicCurator.curateBatch(fresh, allowedSlugs);
    expect(curated).toHaveLength(1);
    expect(curated[0]?.summary_bullets).toHaveLength(2);
    // Every emitted tag must exist in tag_catalog (unknown-hint-slug stripped!)
    expect(
      curated[0]?.tags.every((slug) => allowedSlugs.includes(slug)),
    ).toBe(true);
    expect(curated[0]?.tags).toContain("openai");
    expect(curated[0]?.tags).toContain("agents");
    expect(curated[0]?.tags).toContain("evals");
  });
});

describe("POST /api/cron/ingest security guard", () => {
  it("returns 401 Unauthorized without a valid CRON_SECRET bearer header", async () => {
    process.env.CRON_SECRET = "valid-test-ingest-cron-secret-987654";

    const res = await ingestPost(
      new Request("http://localhost:3000/api/cron/ingest", { method: "POST" }),
    );
    expect(res.status).toBe(401);
  });
});
