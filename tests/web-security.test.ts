import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import nextConfig from "../next.config";
import { PulseCard } from "@/components/feed/PulseCard";
import { insertQuickAddPulseItem, toggleUserBookmark } from "@/lib/mutations/items";
import { getPulseFeed } from "@/lib/queries/feed";
import { createQuickAddItemSchema } from "@/lib/validators/item";
import { verifyCronSecretHeader } from "@/lib/utils/cron-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { FeedFilters, PulseItem } from "@/lib/types";

vi.mock("@/components/feed/BookmarkButton", () => ({ BookmarkButton: () => null }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const filters: FeedFilters = { q: "", category: null, tags: [], view: "feed" };
const input = { title: "<img src=x onerror=alert(1)>", sourceName: "Example",
  category: "social_buzz" as const, tags: [], summaryBullets: ["Test summary bullet one.", "Test summary bullet two."] };

function renderCard(sourceUrl: string) {
  const item: PulseItem = {
    ...input, id: "test", sourceUrl, canonicalUrl: sourceUrl, externalId: null,
    isBookmarked: false, publishedAt: "infinity", ingestedAt: "", effectiveAt: "",
  };
  return renderToStaticMarkup(createElement(PulseCard, { item, filters }));
}

it.each(["javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\tscript:alert(1)", "data:text/html,test",
  "//example.org", "/relative", "https://" ])("rejects %s at the Quick-Add and card boundaries", async sourceUrl => {
  const html = renderCard(sourceUrl);
  expect(html).toContain("&lt;img");
  expect(html).toContain("Unknown date");
  expect(html).not.toContain('target="_blank"');
  expect(html).not.toContain("Open source");
  expect(createQuickAddItemSchema([]).safeParse({
    ...input, sourceUrl, bulletOne: input.summaryBullets[0], bulletTwo: input.summaryBullets[1],
  }).success).toBe(false);
  await expect(insertQuickAddPulseItem({ ...input, sourceUrl })).rejects.toThrow("HTTP");
});

it.each(["http", "https"])("preserves both %s source links", scheme => {
  const href = scheme + "://example.org/article#section";
  expect(renderCard(href).split(`href="${href}"`)).toHaveLength(3);
});

it("fails closed on production seed access and cleartext Supabase configuration", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://example.org");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public");
  expect(isSupabaseConfigured()).toBe(false);
  await expect(getPulseFeed(filters)).rejects.toThrow("production");
  await expect(toggleUserBookmark("id")).rejects.toThrow("production");
  await expect(insertQuickAddPulseItem({ ...input, sourceUrl: "https://example.org/" })).rejects.toThrow("production");
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  expect(isSupabaseConfigured()).toBe(true);
});

it("accepts one exact bearer credential and rejects missing, ambiguous or malformed values", () => {
  vi.stubEnv("CRON_SECRET", "test-token");
  for (const header of [null, "", "Basic test-token", "Bearer", "Bearer ", "Bearer test-tokeN",
    "Bearer test-token ", "Bearer test-token, Bearer test-token", "Bearer test-token\n", "Bearer tést-token"]) {
    expect(verifyCronSecretHeader(header)).toBe(false);
  }
  expect(verifyCronSecretHeader("bearer test-token")).toBe(true);
  for (const badConfig of ["", "  ", "replace-with-32-byte-random-hex-secret"]) {
    vi.stubEnv("CRON_SECRET", badConfig);
    expect(verifyCronSecretHeader("Bearer " + badConfig)).toBe(false);
  }
});

it("sends the service key only in headers and refuses redirects on privileged requests", async () => {
  const key = "test-service-canary";
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example.org");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", key);
  const sends: Request[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo, init?: RequestInit) => {
    sends.push(new Request(input, init));
    return Response.json([]);
  });
  const result = await createSupabaseAdminClient().from("tag_catalog").select("slug");
  expect(result.error).toBeNull();
  expect(sends).toHaveLength(1);
  expect(sends[0]!.url).not.toContain(key);
  expect(sends[0]!.headers.get("apikey")).toBe(key);
  expect(sends[0]!.redirect).toBe("error");
});

it("applies DENY framing globally and SAMEORIGIN only to embedded /archify/* bundles", async () => {
  expect(await nextConfig.headers!()).toEqual([
    {
      source: "/:path*",
      headers: expect.arrayContaining([
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ]),
    },
    {
      source: "/archify/:path*",
      headers: [
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
      ],
    },
  ]);
});
