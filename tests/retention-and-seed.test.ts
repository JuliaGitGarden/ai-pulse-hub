import { describe, expect, it } from "vitest";
import { POST as cleanupPost } from "@/app/api/cron/cleanup/route";
import {
  addSeedPulseItem,
  querySeedFeed,
  toggleSeedBookmark,
} from "@/lib/seed-store";
import {
  classifyLifecycleBucket,
  DAY_MS,
  isEligibleForPurge,
} from "@/lib/utils/lifecycle";
import { parseFeedFilters } from "@/lib/validators/feed-filter";

describe("60-day lifecycle and multi-user retention rules", () => {
  const fixedNow = new Date("2026-12-17T12:00:00.000Z");

  it("classifies <= 14d into feed, 15-60d into archive, and > 60d into expired", () => {
    const day14 = new Date(fixedNow.getTime() - 14 * DAY_MS);
    const day15 = new Date(fixedNow.getTime() - 15 * DAY_MS);
    const day60 = new Date(fixedNow.getTime() - 60 * DAY_MS);
    const day61 = new Date(fixedNow.getTime() - 61 * DAY_MS);

    expect(classifyLifecycleBucket(day14, day14, fixedNow)).toBe("feed");
    expect(classifyLifecycleBucket(day15, day15, fixedNow)).toBe("archive");
    expect(classifyLifecycleBucket(day60, day60, fixedNow)).toBe("archive");
    expect(classifyLifecycleBucket(day61, day61, fixedNow)).toBe("expired");
  });

  it("uses GREATEST(published_at, ingested_at) so newly ingested older gems stay in Main Feed", () => {
    const published40DaysAgo = new Date(fixedNow.getTime() - 40 * DAY_MS);
    const ingestedToday = new Date(fixedNow.getTime() - 1 * DAY_MS);

    expect(
      classifyLifecycleBucket(published40DaysAgo, ingestedToday, fixedNow),
    ).toBe("feed");
  });

  it("purges items > 60d ONLY when zero of the 4 users have bookmarked them", () => {
    const expiredDate = new Date(fixedNow.getTime() - 65 * DAY_MS);
    const archiveDate = new Date(fixedNow.getTime() - 35 * DAY_MS);

    expect(
      isEligibleForPurge(
        {
          publishedAt: expiredDate,
          ingestedAt: expiredDate,
          bookmarkUserIds: [],
        },
        fixedNow,
      ),
    ).toBe(true);

    expect(
      isEligibleForPurge(
        {
          publishedAt: expiredDate,
          ingestedAt: expiredDate,
          bookmarkUserIds: ["user-2-of-4"],
        },
        fixedNow,
      ),
    ).toBe(false);

    expect(
      isEligibleForPurge(
        {
          publishedAt: archiveDate,
          ingestedAt: archiveDate,
          bookmarkUserIds: [],
        },
        fixedNow,
      ),
    ).toBe(false);
  });
});

describe("seed store feed queries, tag catalog enforcement, and mutations", () => {
  it("filters by multi-tag AND intersection and lifecycle view", () => {
    const feedMcp = querySeedFeed(
      parseFeedFilters({ view: "feed", tags: "mcp,open-source" }),
    );
    expect(feedMcp.items.length).toBeGreaterThanOrEqual(1);
    expect(
      feedMcp.items.every(
        (item) =>
          item.tags.includes("mcp") && item.tags.includes("open-source"),
      ),
    ).toBe(true);

    const archive = querySeedFeed(parseFeedFilters({ view: "archive" }));
    expect(archive.items.length).toBeGreaterThanOrEqual(3);
  });

  it("preserves a >60-day bookmarked item in Bookmarks while keeping it out of Feed and Archive", () => {
    const feed = querySeedFeed(parseFeedFilters({ view: "feed" }));
    const archive = querySeedFeed(parseFeedFilters({ view: "archive" }));
    const bookmarks = querySeedFeed(parseFeedFilters({ view: "bookmarks" }));

    const agedBookmarkId = "11111111-1111-4111-8111-111111111111";
    expect(feed.items.some((i) => i.id === agedBookmarkId)).toBe(false);
    expect(archive.items.some((i) => i.id === agedBookmarkId)).toBe(false);
    expect(bookmarks.items.some((i) => i.id === agedBookmarkId)).toBe(true);
  });

  it("enforces tag_catalog membership and URL deduplication on mutations", () => {
    expect(() =>
      addSeedPulseItem({
        title: "Invalid Tag Test Item",
        sourceUrl: "https://example.com/unique-post-1",
        sourceName: "Example",
        category: "social_buzz",
        summaryBullets: [
          "First valid summary bullet for test.",
          "Second valid summary bullet for test.",
        ],
        tags: ["non-existent-rogue-tag"],
      }),
    ).toThrow(/tag_catalog/);

    const created = addSeedPulseItem({
      title: "Valid Quick-Add Item",
      sourceUrl: "https://example.com/new-mcp-post/?utm_source=test",
      sourceName: "Example Blog",
      category: "tools_mcps_skills",
      summaryBullets: [
        "Introduces a lightweight stateless MCP adapter.",
        "Reduces boilerplate for tool validation.",
      ],
      tags: ["mcp", "open-source"],
    });

    expect(created.canonicalUrl).toBe("https://example.com/new-mcp-post");

    // Duplicate canonical URL with different query tracking should be rejected
    expect(() =>
      addSeedPulseItem({
        title: "Duplicate Quick-Add Item",
        sourceUrl: "http://www.example.com/new-mcp-post#section",
        sourceName: "Example Blog",
        category: "tools_mcps_skills",
        summaryBullets: [
          "Duplicate bullet one text here.",
          "Duplicate bullet two text here.",
        ],
        tags: ["mcp"],
      }),
    ).toThrow(/canonical URL already exists/);

    const toggled = toggleSeedBookmark(created.id);
    expect(toggled.isBookmarked).toBe(true);
  });
});

describe("POST /api/cron/cleanup security guard", () => {
  it("rejects missing or invalid CRON_SECRET bearer tokens with 401", async () => {
    process.env.CRON_SECRET = "a-real-test-cron-secret-value-12345";

    const missingRes = await cleanupPost(
      new Request("http://localhost:3000/api/cron/cleanup", { method: "POST" }),
    );
    expect(missingRes.status).toBe(401);

    const wrongRes = await cleanupPost(
      new Request("http://localhost:3000/api/cron/cleanup", {
        method: "POST",
        headers: { authorization: "Bearer wrong-token" },
      }),
    );
    expect(wrongRes.status).toBe(401);
  });

  it("rejects the default .env.example placeholder CRON_SECRET even if matched", async () => {
    process.env.CRON_SECRET = "replace-with-32-byte-random-hex-secret";

    const placeholderRes = await cleanupPost(
      new Request("http://localhost:3000/api/cron/cleanup", {
        method: "POST",
        headers: {
          authorization: "Bearer replace-with-32-byte-random-hex-secret",
        },
      }),
    );
    expect(placeholderRes.status).toBe(401);
  });
});

