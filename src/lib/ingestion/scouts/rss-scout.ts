import type { RawScoutCandidate } from "@/lib/ingestion/types";
import type { PulseCategory } from "@/lib/types";
import { DAY_MS } from "@/lib/utils/lifecycle";
import { parseXmlFeed } from "@/lib/ingestion/scouts/xml-feed-parser";

export interface RssFeedSource {
  id: string;
  sourceName: string;
  feedUrl: string;
  defaultCategory: PulseCategory;
  hintTags: string[];
  maxItems: number;
}

export const DEFAULT_RSS_SOURCES: readonly RssFeedSource[] = [
  {
    id: "openai-news",
    sourceName: "OpenAI News",
    feedUrl: "https://openai.com/news/rss.xml",
    defaultCategory: "models_releases",
    hintTags: ["openai"],
    maxItems: 5,
  },
  {
    id: "google-ai-blog",
    sourceName: "Google Developers Blog",
    feedUrl: "https://developers.googleblog.com/feeds/posts/default/-/AI?alt=rss",
    defaultCategory: "product_updates",
    hintTags: ["google-gemini"],
    maxItems: 5,
  },
  {
    id: "huggingface-blog",
    sourceName: "Hugging Face Blog",
    feedUrl: "https://huggingface.co/blog/feed.xml",
    defaultCategory: "models_releases",
    hintTags: ["open-source"],
    maxItems: 5,
  },
  {
    id: "simon-willison-ai",
    sourceName: "Simon Willison",
    feedUrl: "https://simonwillison.net/tags/ai.atom",
    defaultCategory: "tutorials_guides",
    hintTags: ["guide"],
    maxItems: 5,
  },
  {
    id: "latent-space",
    sourceName: "Latent Space",
    feedUrl: "https://www.latent.space/feed",
    defaultCategory: "tutorials_guides",
    hintTags: ["agents"],
    maxItems: 4,
  },
  {
    id: "claude-code-releases",
    sourceName: "Anthropic Releases",
    feedUrl: "https://github.com/anthropics/claude-code/releases.atom",
    defaultCategory: "tools_mcps_skills",
    hintTags: ["anthropic", "coding-tools", "release-notes"],
    maxItems: 4,
  },
];

export interface RssScoutOptions {
  sources?: readonly RssFeedSource[];
  maxAgeDays?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export async function runRssScout(
  options: RssScoutOptions = {},
): Promise<{ candidates: RawScoutCandidate[]; warnings: string[] }> {
  const sources = options.sources ?? DEFAULT_RSS_SOURCES;
  const maxAgeDays = options.maxAgeDays ?? 14;
  const timeoutMs = options.timeoutMs ?? 12_000;
  const fetchFn = options.fetchImpl ?? fetch;

  const cutoffMs = Date.now() - maxAgeDays * DAY_MS;
  const candidates: RawScoutCandidate[] = [];
  const warnings: string[] = [];

  const settled = await Promise.allSettled(
    sources.map(async (source) => {
      const response = await fetchFn(source.feedUrl, {
        headers: {
          "User-Agent": "AI-Pulse-Hub/0.2 (+https://github.com/ai-pulse-hub)",
          Accept:
            "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        },
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`${source.sourceName} returned HTTP ${response.status}`);
      }

      const xml = await response.text();
      const parsed = parseXmlFeed(xml, source.feedUrl);
      return { source, parsed };
    }),
  );

  for (let i = 0; i < settled.length; i += 1) {
    const result = settled[i];
    const sourceMeta = sources[i];
    if (!result || !sourceMeta) continue;

    if (result.status === "rejected") {
      const reason =
        result.reason instanceof Error
          ? result.reason.message
          : String(result.reason);
      warnings.push(`RSS feed "${sourceMeta.sourceName}" failed: ${reason}`);
      continue;
    }

    const { source, parsed } = result.value;
    let addedForSource = 0;

    for (const entry of parsed) {
      if (addedForSource >= source.maxItems) break;

      const publishedIso = entry.publishedAt ?? new Date().toISOString();
      const pubMs = new Date(publishedIso).getTime();
      if (Number.isFinite(pubMs) && pubMs < cutoffMs) {
        continue;
      }

      candidates.push({
        scout: "rss",
        title: entry.title,
        sourceUrl: entry.link,
        sourceName: source.sourceName,
        externalId: entry.id ? `rss:${source.id}:${entry.id.slice(0, 80)}` : null,
        publishedAt: publishedIso,
        rawSummary: entry.summary,
        defaultCategory: source.defaultCategory,
        hintTags: source.hintTags,
      });
      addedForSource += 1;
    }
  }

  return { candidates, warnings };
}
