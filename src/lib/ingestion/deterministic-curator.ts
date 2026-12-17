import type {
  CandidateCurator,
  NormalizedCandidate,
  PreparedPulseInsert,
} from "@/lib/ingestion/types";
import type { PulseCategory } from "@/lib/types";

const TAG_KEYWORD_PATTERNS: ReadonlyArray<{ slug: string; regex: RegExp }> = [
  { slug: "google-gemini", regex: /\b(gemini|deepmind|google ai|gemma|vertex ai)\b/i },
  { slug: "openai", regex: /\b(openai|gpt-4|gpt-5|chatgpt|o1|o3|o4|codex|responses api)\b/i },
  { slug: "anthropic", regex: /\b(anthropic|claude)\b/i },
  { slug: "open-source", regex: /\b(open-source|open source|open-weight|open weights|apache-2|mit license|huggingface|hugging face)\b/i },
  { slug: "meta-llama", regex: /\b(llama|meta ai)\b/i },
  { slug: "deepseek", regex: /\b(deepseek)\b/i },

  { slug: "agents", regex: /\b(agent|agents|agentic|multi-agent|subagent|tool-use|tool calling)\b/i },
  { slug: "mcp", regex: /\b(mcp|model context protocol|mcp-server)\b/i },
  { slug: "rag", regex: /\b(rag|retrieval|vector|pgvector|embedding|embeddings|rerank)\b/i },
  { slug: "data-engineering", regex: /\b(duckdb|postgres|postgresql|parquet|sql|etl|pipeline|warehouse)\b/i },
  { slug: "coding-tools", regex: /\b(ide|cli|sdk|coding|compiler|debugger|cursor|claude code|codex)\b/i },
  { slug: "evals", regex: /\b(eval|evals|benchmark|benchmarks|leaderboard|swe-bench|pass@k)\b/i },
  { slug: "multimodal", regex: /\b(multimodal|vision|audio|voice|video|image generation|speech)\b/i },

  { slug: "release-notes", regex: /\b(release|released|launching|introducing|announcing|v\d+\.\d+)\b/i },
  { slug: "benchmark", regex: /\b(benchmark|benchmarks|sota|throughput|latency)\b/i },
  { slug: "guide", regex: /\b(how to|guide|tutorial|playbook|patterns|lessons learned|walkthrough)\b/i },
];

function inferCategory(candidate: NormalizedCandidate): PulseCategory {
  const text = `${candidate.title} ${candidate.rawSummary}`.toLowerCase();

  if (candidate.scout === "github") {
    if (/\b(mcp|mcp-server|model context protocol|skill|sdk|cli)\b/i.test(text)) {
      return "tools_mcps_skills";
    }
    return "hot_github_repos";
  }

  if (candidate.scout === "hackernews") {
    return "social_buzz";
  }

  if (/\b(mcp|model context protocol|claude code|sdk|cli)\b/i.test(text)) {
    return "tools_mcps_skills";
  }
  if (/\b(how to|guide|tutorial|patterns for|building|lessons)\b/i.test(text)) {
    return "tutorials_guides";
  }
  if (
    /\b(introducing|weights|checkpoint|open-sources|model release|gemini \d|gpt-\d|claude \d|llama \d|deepseek)\b/i.test(
      text,
    )
  ) {
    return "models_releases";
  }

  return candidate.defaultCategory;
}

function inferCanonicalTags(
  candidate: NormalizedCandidate,
  allowedSet: ReadonlySet<string>,
): string[] {
  const matched = new Set<string>();
  const combinedText = `${candidate.title} ${candidate.rawSummary} ${candidate.sourceName}`;

  for (const hint of candidate.hintTags ?? []) {
    const clean = hint.trim().toLowerCase();
    if (allowedSet.has(clean)) {
      matched.add(clean);
    }
  }

  for (const rule of TAG_KEYWORD_PATTERNS) {
    if (allowedSet.has(rule.slug) && rule.regex.test(combinedText)) {
      matched.add(rule.slug);
    }
  }

  if (candidate.scout === "github" && allowedSet.has("repo")) {
    matched.add("repo");
  }
  if (candidate.scout === "hackernews" && allowedSet.has("discussion")) {
    matched.add("discussion");
  }

  return Array.from(matched).slice(0, 5).sort();
}

function truncateCleanly(text: string, maxChars: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  const sliced = normalized.slice(0, maxChars - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 60 ? sliced.slice(0, lastSpace) : sliced).replace(/[.,;:!?-]+$/, "")}…`;
}

function buildTwoSummaryBullets(candidate: NormalizedCandidate): string[] {
  if (candidate.scout === "github") {
    const first = truncateCleanly(
      candidate.rawSummary || "Open-source AI repository trending on GitHub.",
      210,
    );
    const stars = candidate.metrics?.stars ?? 0;
    const lang = candidate.metrics?.language
      ? `${candidate.metrics.language} repository`
      : "Open-source repository";
    const second = `${lang} with ${stars.toLocaleString("en-US")} GitHub stars (${candidate.canonicalUrl.replace("https://github.com/", "")}).`;
    return [first, truncateCleanly(second, 210)];
  }

  if (candidate.scout === "hackernews") {
    const points = candidate.metrics?.points ?? 0;
    const comments = candidate.metrics?.comments ?? 0;
    const host = (() => {
      try {
        return new URL(candidate.canonicalUrl).hostname;
      } catch {
        return "news.ycombinator.com";
      }
    })();

    const first =
      candidate.rawSummary &&
      !candidate.rawSummary.startsWith("Community discussion on Hacker News")
        ? truncateCleanly(candidate.rawSummary, 210)
        : `High-signal community post linking to ${host}.`;

    const hnId = candidate.externalId?.replace(/^hn:/, "");
    const second = hnId
      ? `Active Hacker News discussion (${points} points, ${comments} comments — item #${hnId}).`
      : `Active Hacker News discussion (${points} points, ${comments} comments).`;

    return [first, truncateCleanly(second, 210)];
  }

  // RSS / Atom articles: split prose into 2 crisp sentences where possible
  const raw = candidate.rawSummary.replace(/\s+/g, " ").trim();
  if (!raw) {
    return [
      `Published by ${candidate.sourceName}: ${truncateCleanly(candidate.title, 160)}`,
      "Review the full source post for implementation details, benchmarks, and examples.",
    ];
  }

  const sentences = raw
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);

  if (sentences.length >= 2) {
    return [
      truncateCleanly(sentences[0]!, 210),
      truncateCleanly(sentences[1]!, 210),
    ];
  }

  return [
    truncateCleanly(raw, 210),
    `Published via ${candidate.sourceName} — open source link for full technical details.`,
  ];
}

export const deterministicCurator: CandidateCurator = {
  async curateBatch(
    candidates: readonly NormalizedCandidate[],
    allowedTagSlugs: readonly string[],
  ): Promise<PreparedPulseInsert[]> {
    const allowedSet = new Set(allowedTagSlugs);

    return candidates.map((candidate) => ({
      title: truncateCleanly(candidate.title, 175),
      summary_bullets: buildTwoSummaryBullets(candidate),
      source_url: candidate.sourceUrl,
      canonical_url: candidate.canonicalUrl,
      source_name: candidate.sourceName,
      external_id: candidate.externalId,
      category: inferCategory(candidate),
      tags: inferCanonicalTags(candidate, allowedSet),
      published_at: candidate.publishedAt,
    }));
  },
};
