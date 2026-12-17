import { afterEach, describe, expect, it, vi } from "vitest";
import { readUpstreamText } from "@/lib/ingestion/read-upstream";
import { runRssScout } from "@/lib/ingestion/scouts/rss-scout";
import { runGitHubScout } from "@/lib/ingestion/scouts/github-scout";
import { runHackerNewsScout } from "@/lib/ingestion/scouts/hackernews-scout";
import { parseXmlFeed, decodeXmlText } from "@/lib/ingestion/scouts/xml-feed-parser";
import { runIngestionPipeline } from "@/lib/ingestion/conductor";
import { normalizeAndDeduplicateCandidates } from "@/lib/ingestion/gatekeeper";
import { createGeminiCurator } from "@/lib/ingestion/gemini-curator";
import type { NormalizedCandidate } from "@/lib/ingestion/types";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const sample: NormalizedCandidate = {
  sourceUrl: "https://example.org/post", canonicalUrl: "https://example.org/post",
  scout: "rss", title: "Test entry", sourceName: "Example", externalId: null,
  publishedAt: "2020-01-01T10:00:00Z", rawSummary: "An example post.", defaultCategory: "social_buzz",
};

describe("upstream response budgets", () => {
  it.each([undefined, "1", "200"])("cancels oversized streams with Content-Length %s", async length => {
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({
      pull(controller) { controller.enqueue(new Uint8Array(4)); }, cancel,
    }), { headers: length ? { "content-length": length } : {} });
    await expect(readUpstreamText(response, 8)).rejects.toThrow("size limit");
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("counts multibyte data in bytes and decodes across chunk boundaries", async () => {
    const bytes = new TextEncoder().encode("a🌍");
    const response = new Response(new ReadableStream({
      start(c) { c.enqueue(bytes.slice(0, 2)); c.enqueue(bytes.slice(2)); c.close(); },
    }));
    expect(await readUpstreamText(response, 5)).toBe("a🌍");
  });

  it.each([runRssScout, runGitHubScout, runHackerNewsScout])("isolates oversized and malformed source responses", async scout => {
    for (const response of [
      () => new Response("short", { headers: { "content-length": String(5 * 1024 * 1024) } }),
      () => new Response("{malformed"),
    ]) {
      const result = await scout({ fetchImpl: async () => response() });
      expect(result.candidates).toEqual([]);
      expect(result.warnings.length).toBeGreaterThan(0);
    }
  });

  it("rejects malformed or oversized Gemini output while keeping the batch and credentials private", async () => {
    const key = "test-gemini-canary";
    for (const makeResponse of [
      () => new Response(key),
      () => new Response("x".repeat(128 * 1024 + 1)),
      () => { throw new Error(key); },
    ]) {
      const warnings: string[] = [];
      const fetchImpl = vi.fn<typeof fetch>(async () => makeResponse());
      const curator = createGeminiCurator({
        apiKey: key, onWarning: w => warnings.push(w), fetchImpl,
      });
      const result = await curator.curateBatch([sample], ["mcp"]);
      const [url, init] = fetchImpl.mock.calls[0]!;
      expect(String(url)).not.toContain(key);
      expect(init?.redirect).toBe("error");
      expect(result[0]?.source_url).toBe(sample.sourceUrl);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).not.toContain(key);
    }
    for (const batchSize of [0, -1, 0.5, Infinity, NaN, 11]) {
      expect(() => createGeminiCurator({ batchSize })).toThrow(RangeError);
    }
  });
});

it("bounds malformed markup, rejects DTDs and deep nesting, and ignores inherited or invalid entities", () => {
  const parse = (xml: string) => parseXmlFeed(xml, "https://example.org");
  expect(() => parse("<feed>" + "<item>".repeat(10000))).toThrow();
  expect(() => parse('<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///test">]><rss/>')).toThrow();
  expect(() => parse("x".repeat(4 * 1024 * 1024 + 1))).toThrow();
  expect(decodeXmlText("ok<script>".repeat(1000))).toBe("ok");
  expect(decodeXmlText("&toString; &#x110000;")).toBe("&toString; �");
  const xml = "<rss><item><title>A</title><link>data:text/html,test</link></item>" +
    "<item><title>B</title><link>/ok</link><pubDate>bad</pubDate></item></rss>";
  expect(parse(xml)).toMatchObject([{ title: "B", link: "https://example.org/ok", publishedAt: null }]);
});

it("discards malformed JSON rows individually and caps GitHub and HN result sets", async () => {
  const githubRow = { id: 1, full_name: "a/b", html_url: sample.sourceUrl, stargazers_count: 7,
    created_at: sample.publishedAt, pushed_at: sample.publishedAt };
  const gitRows = Array.from({ length: 10 }, (_, i) => ({ ...githubRow, full_name: "a/r" + i }));
  const gh = await runGitHubScout({ fetchImpl: async () => Response.json({
    items: [{ ...githubRow, created_at: "invalid" }, ...gitRows],
  }) });
  expect(gh.candidates).toHaveLength(5);
  const hnRow = { objectID: "123", title: "AI model", created_at: sample.publishedAt };
  const hits = [{ ...hnRow, created_at: "invalid" }, ...Array(33).fill(null), hnRow, hnRow];
  const hn = await runHackerNewsScout({ fetchImpl: async () => Response.json({ hits }) });
  expect(hn.candidates).toHaveLength(1);
});

it("drops unsafe source URLs and invalid dates, and clamps future publication dates", () => {
  const { normalized, invalidDropped } = normalizeAndDeduplicateCandidates([
    { ...sample, publishedAt: "bad" }, { ...sample, sourceUrl: "data:text/html,x" },
    { ...sample, publishedAt: "9999-12-31T12:00:00Z" },
  ]);
  expect(invalidDropped).toBe(2);
  expect(Date.parse(normalized[0]!.publishedAt)).toBeLessThanOrEqual(Date.now());
});

it("filters unsafe curator output from the conductor preview", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubGlobal("fetch", async () => new Response("<rss><item><link>/ok</link><title>ok</title></item></rss>"));
  const result = await runIngestionPipeline({ dryRun: true, curator: {
    async curateBatch(candidates) {
      expect(candidates.length).toBeGreaterThan(0);
      const base = { source_name: "test", external_id: null, published_at: sample.publishedAt,
        category: sample.defaultCategory, title: "test", tags: [], summary_bullets: ["test"],
        canonical_url: sample.canonicalUrl, source_url: sample.sourceUrl };
      return [{ ...base, source_url: "javascript:alert(1)" }, { ...base, canonical_url: "data:,x" },
        { ...base, title: "\u0000" }, { ...base, summary_bullets: ["\ud800"] }, base];
    },
  } });
  expect(result.previewItems?.map(row => row.source_url)).toEqual([sample.sourceUrl]);
});

it("checks existing URLs in the request body and upserts only safe rows using the migrated conflict key", async () => {
  const key = "test-service-canary";
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example.org");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", key);
  const writes: unknown[][] = [];
  const lookups: string[][] = [];
  const conflicts: (string | null)[] = [];
  const sentUrls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo, init?: RequestInit) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    sentUrls.push(req.url);
    if (url.host === "api.github.com") return Response.json({ items: [] });
    if (url.host === "hn.algolia.com") return Response.json({ hits: [] });
    if (url.host !== "db.example.org") {
      return new Response("<rss><item><title>ok</title><link>https://example.org/article</link></item></rss>");
    }
    if (url.pathname.endsWith("/tag_catalog")) return Response.json([{ slug: "mcp" }]);
    if (url.pathname.endsWith("/rpc/existing_ingestion_urls")) {
      lookups.push((await req.json()).urls);
      return Response.json([]);
    }
    if (url.pathname.endsWith("/pulse_items")) {
      writes.push(await req.json());
      conflicts.push(url.searchParams.get("on_conflict"));
      return Response.json([{ id: "stored" }]);
    }
    return Response.json([]);
  });
  const result = await runIngestionPipeline({ curator: {
    async curateBatch(candidates) {
      const row = { source_name: "test", external_id: null, published_at: sample.publishedAt,
        category: sample.defaultCategory, title: "test", tags: [], summary_bullets: ["test"],
        canonical_url: candidates[0]!.canonicalUrl, source_url: candidates[0]!.sourceUrl };
      return [row, { ...row, source_url: "data:text/html,test" }];
    },
  } });
  expect(result.itemsAdded).toBe(1);
  expect(result.status).toBe("partial");
  expect(lookups).toEqual([["https://example.org/article"]]);
  expect(writes).toEqual([[expect.objectContaining({ source_url: "https://example.org/article" })]]);
  expect(conflicts).toEqual(["canonical_url,dedup_released_at"]);
  expect(sentUrls.join(" ")).not.toContain(key);
});
