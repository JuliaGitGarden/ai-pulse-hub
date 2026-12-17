import { describe, expect, it } from "vitest";
import { deduplicateByUrl, normalizeUrl } from "@/lib/utils/url-normalizer";

describe("normalizeUrl", () => {
  it("strips tracking parameters while keeping meaningful sorted query keys", () => {
    const raw =
      "http://www.News.YCombinator.com/item/?utm_source=newsletter&id=43910284&fbclid=xyz123#comment-1";
    expect(normalizeUrl(raw)).toBe(
      "https://news.ycombinator.com/item?id=43910284",
    );
  });

  it("canonicalizes GitHub repository URLs across casing, .git suffix, and trailing slashes", () => {
    expect(
      normalizeUrl("https://www.github.com/ModelContextProtocol/Servers.git/"),
    ).toBe("https://github.com/modelcontextprotocol/servers");

    expect(
      normalizeUrl("http://github.com/modelcontextprotocol/servers#readme"),
    ).toBe("https://github.com/modelcontextprotocol/servers");
  });

  it("rejects empty or non-http(s) URLs", () => {
    expect(() => normalizeUrl("")).toThrow();
    expect(() => normalizeUrl("javascript:alert(1)")).toThrow();
  });
});

describe("deduplicateByUrl", () => {
  it("removes duplicate items whose URLs differ only by tracking params or slashes", () => {
    const candidates = [
      {
        title: "First Seen",
        sourceUrl: "https://openai.com/index/responses-api/?utm_medium=social",
      },
      {
        title: "Duplicate Copy",
        sourceUrl: "http://www.openai.com/index/responses-api#top",
      },
      {
        title: "Distinct Item",
        sourceUrl: "https://anthropic.com/research/agents",
      },
    ];

    const deduped = deduplicateByUrl(candidates);
    expect(deduped).toHaveLength(2);
    expect(deduped[0]?.title).toBe("First Seen");
    expect(deduped[0]?.canonicalUrl).toBe(
      "https://openai.com/index/responses-api",
    );
    expect(deduped[1]?.title).toBe("Distinct Item");
  });
});
