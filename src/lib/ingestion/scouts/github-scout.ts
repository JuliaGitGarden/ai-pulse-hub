import { z } from "zod";
import type { RawScoutCandidate } from "@/lib/ingestion/types";
import type { PulseCategory } from "@/lib/types";
import { DAY_MS } from "@/lib/utils/lifecycle";

const githubSearchResponseSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.number(),
        full_name: z.string(),
        html_url: z.string().url(),
        description: z.string().nullable().optional(),
        stargazers_count: z.number(),
        language: z.string().nullable().optional(),
        topics: z.array(z.string()).optional(),
        created_at: z.string(),
        pushed_at: z.string(),
      }),
    )
    .default([]),
});

interface GitHubQuerySpec {
  label: string;
  q: string;
  defaultCategory: PulseCategory;
  hintTags: string[];
  perPage: number;
}

function formatDateYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export interface GitHubScoutOptions {
  lookbackDays?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export async function runGitHubScout(
  options: GitHubScoutOptions = {},
): Promise<{ candidates: RawScoutCandidate[]; warnings: string[] }> {
  const lookbackDays = options.lookbackDays ?? 10;
  const timeoutMs = options.timeoutMs ?? 12_000;
  const fetchFn = options.fetchImpl ?? fetch;

  const sinceYmd = formatDateYmd(
    new Date(Date.now() - lookbackDays * DAY_MS),
  );

  const queries: GitHubQuerySpec[] = [
    {
      label: "Hot AI Repos",
      q: `(llm OR agents OR rag OR inference OR multimodal) created:>=${sinceYmd} stars:>=35 archived:false`,
      defaultCategory: "hot_github_repos",
      hintTags: ["open-source", "repo"],
      perPage: 6,
    },
    {
      label: "MCP & Agent Tooling",
      q: `("mcp-server" OR "model-context-protocol" OR topic:mcp) created:>=${sinceYmd} stars:>=15 archived:false`,
      defaultCategory: "tools_mcps_skills",
      hintTags: ["open-source", "mcp", "repo"],
      perPage: 6,
    },
  ];

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "AI-Pulse-Hub/0.2",
  };

  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const candidates: RawScoutCandidate[] = [];
  const warnings: string[] = [];
  const seenFullNames = new Set<string>();

  const settled = await Promise.allSettled(
    queries.map(async (spec) => {
      const url = new URL("https://api.github.com/search/repositories");
      url.searchParams.set("q", spec.q);
      url.searchParams.set("sort", "stars");
      url.searchParams.set("order", "desc");
      url.searchParams.set("per_page", String(spec.perPage));

      const response = await fetchFn(url.toString(), {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`GitHub "${spec.label}" returned HTTP ${response.status}`);
      }

      const json: unknown = await response.json();
      const parsed = githubSearchResponseSchema.parse(json);
      return { spec, items: parsed.items };
    }),
  );

  for (let i = 0; i < settled.length; i += 1) {
    const result = settled[i];
    const querySpec = queries[i];
    if (!result || !querySpec) continue;

    if (result.status === "rejected") {
      const reason =
        result.reason instanceof Error
          ? result.reason.message
          : String(result.reason);
      warnings.push(reason);
      continue;
    }

    for (const repo of result.value.items) {
      const lowerName = repo.full_name.toLowerCase();
      if (seenFullNames.has(lowerName)) continue;
      seenFullNames.add(lowerName);

      const topicHints = (repo.topics ?? []).map((t) => t.toLowerCase());
      const desc = repo.description?.trim() || "Open-source AI repository on GitHub.";

      candidates.push({
        scout: "github",
        title: `${repo.full_name} — ${desc}`.slice(0, 175),
        sourceUrl: repo.html_url,
        sourceName: "GitHub",
        externalId: `gh:${lowerName}`,
        publishedAt: repo.created_at,
        rawSummary: desc,
        defaultCategory: result.value.spec.defaultCategory,
        hintTags: [...result.value.spec.hintTags, ...topicHints],
        metrics: {
          stars: repo.stargazers_count,
          language: repo.language ?? null,
        },
      });
    }
  }

  return { candidates, warnings };
}
