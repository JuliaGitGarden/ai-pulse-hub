export const CATEGORY_DEFINITIONS = [
  {
    slug: "models_releases",
    label: "Models & Releases",
    description: "Frontier and open-weight model launches, weights, and checkpoints",
  },
  {
    slug: "product_updates",
    label: "Product & Feature Updates",
    description: "API capabilities, platform updates, and developer feature rollouts",
  },
  {
    slug: "tools_mcps_skills",
    label: "Tools, MCPs & Skills",
    description: "MCP servers, agent skills, SDKs, and developer tooling",
  },
  {
    slug: "hot_github_repos",
    label: "Hot GitHub Repos",
    description: "Fast-rising open-source AI repositories and reference implementations",
  },
  {
    slug: "tutorials_guides",
    label: "Tutorials & Guides",
    description: "Deep-dive engineering playbooks, eval harnesses, and architecture notes",
  },
  {
    slug: "social_buzz",
    label: "Social & Community Buzz",
    description: "High-signal Hacker News, Bluesky, Reddit, and newsletter discussions",
  },
] as const;

export type PulseCategory = (typeof CATEGORY_DEFINITIONS)[number]["slug"];

export const CATEGORY_SLUGS = CATEGORY_DEFINITIONS.map((c) => c.slug) as [
  PulseCategory,
  ...PulseCategory[],
];

export const CATEGORY_MAP: Record<
  PulseCategory,
  (typeof CATEGORY_DEFINITIONS)[number]
> = Object.fromEntries(
  CATEGORY_DEFINITIONS.map((c) => [c.slug, c]),
) as Record<PulseCategory, (typeof CATEGORY_DEFINITIONS)[number]>;

export const TAG_GROUPS = [
  { key: "ecosystem", label: "Ecosystem" },
  { key: "domain", label: "Domain" },
  { key: "content_type", label: "Format" },
] as const;

export type TagGroup = (typeof TAG_GROUPS)[number]["key"];

export type FeedView = "feed" | "archive" | "bookmarks";

export interface TagDefinition {
  slug: string;
  label: string;
  tagGroup: TagGroup;
  sortOrder: number;
}

export interface PulseItem {
  id: string;
  title: string;
  summaryBullets: string[];
  sourceUrl: string;
  canonicalUrl: string;
  sourceName: string;
  externalId: string | null;
  category: PulseCategory;
  tags: string[];
  publishedAt: string;
  ingestedAt: string;
  effectiveAt: string;
  isBookmarked: boolean;
}

export interface FeedFilters {
  view: FeedView;
  category: PulseCategory | null;
  tags: string[];
  q: string;
}

export interface AuthViewer {
  id: string;
  email: string;
}

export interface FeedCounts {
  feedTotal: number;
  archiveTotal: number;
  bookmarksTotal: number;
  byCategory: Record<PulseCategory, number>;
}

export interface FeedResult {
  items: PulseItem[];
  tags: TagDefinition[];
  counts: FeedCounts;
  viewer: AuthViewer | null;
  dataSource: "supabase" | "seed";
  lastSyncedAt: string | null;
}
