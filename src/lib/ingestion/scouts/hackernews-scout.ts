import { readUpstreamText } from "@/lib/ingestion/read-upstream";
import { z } from "zod";
import type { RawScoutCandidate } from "@/lib/ingestion/types";
import { DAY_MS } from "@/lib/utils/lifecycle";

const rowSchema = z.object({
  objectID: z.string().max(64),
  title: z.string(),
  url: z.string().nullable().optional(),
  points: z.number().nullable().optional(),
  num_comments: z.number().nullable().optional(),
  created_at: z.iso.datetime({ offset: true }),
  story_text: z.string().nullable().optional(),
});
const envelopeSchema = z.object({ hits: z.array(z.unknown()) });

const AI_SIGNAL_PATTERN =
  /\b(ai|llm|llms|gpt|openai|anthropic|claude|gemini|deepseek|llama|qwen|mistral|mcp|agent|agents|rag|embedding|embeddings|eval|evals|vllm|inference|transformer|fine-tuning|codex)\b/i;

export interface HackerNewsScoutOptions {
  lookbackDays?: number;
  minPoints?: number;
  maxItems?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export async function runHackerNewsScout(
  options: HackerNewsScoutOptions = {},
): Promise<{ candidates: RawScoutCandidate[]; warnings: string[] }> {
  const lookbackDays = options.lookbackDays ?? 7;
  const minPoints = options.minPoints ?? 60;
  const maxItems = options.maxItems ?? 8;
  const timeoutMs = options.timeoutMs ?? 12_000;
  const fetchFn = options.fetchImpl ?? fetch;

  const createdAfterUnix = Math.floor(
    (Date.now() - lookbackDays * DAY_MS) / 1000,
  );

  const url = new URL("https://hn.algolia.com/api/v1/search");
  url.searchParams.set("tags", "story");
  url.searchParams.set(
    "numericFilters",
    `points>=${minPoints},created_at_i>=${createdAfterUnix}`,
  );
  url.searchParams.set("hitsPerPage", "35");

  try {
    const response = await fetchFn(url.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "AI-Pulse-Hub/0.2",
      },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });

    const json: unknown = JSON.parse(await readUpstreamText(response, 512 * 1024));
    const parsed = envelopeSchema.parse(json);
    const candidates: RawScoutCandidate[] = [];

    for (const row of parsed.hits.slice(0, 35)) {
      const result = rowSchema.safeParse(row);
      if (!result.success) continue;
      const hit = result.data;
      if (candidates.length >= maxItems) break;
      if (!AI_SIGNAL_PATTERN.test(hit.title)) continue;

      const hnThreadUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
      const targetUrl = hit.url?.trim() || hnThreadUrl;
      const points = hit.points ?? 0;
      const comments = hit.num_comments ?? 0;

      candidates.push({
        scout: "hackernews",
        title: hit.title.trim().slice(0, 175),
        sourceUrl: targetUrl,
        sourceName: "Hacker News",
        externalId: `hn:${hit.objectID}`,
        publishedAt: hit.created_at,
        rawSummary:
          hit.story_text?.slice(0, 8192).replace(/<[^<>]*>?/g, " ").replace(/\s+/g, " ").trim() ??
          `Community discussion on Hacker News (${points} points, ${comments} comments). Thread: ${hnThreadUrl}`,
        defaultCategory: "social_buzz",
        hintTags: ["discussion"],
        metrics: {
          points,
          comments,
        },
      });
    }

    return { candidates, warnings: [] };
  } catch {
    return { candidates: [], warnings: ["Hacker News scout failed."] };
  }
}
