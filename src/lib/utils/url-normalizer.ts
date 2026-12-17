const TRACKING_QUERY_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "ref",
  "ref_src",
  "ref_url",
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "si",
  "feature",
]);

/**
 * Normalizes an external URL into a deterministic canonical form for deduplication.
 * - Enforces http/https protocols
 * - Lowercases scheme and hostname, strips leading `www.` and default ports
 * - Upgrades known http links to https when standard, removes URL fragments (#...)
 * - Strips common tracking query parameters and sorts remaining query keys
 * - Canonicalizes GitHub repo URLs (strips `.git` suffix and trailing slashes)
 */
export function normalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("URL cannot be empty.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
  }

  // Upgrade http -> https except localhost / loopback for local testing
  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const isLocal =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.endsWith(".local");
  parsed.protocol = isLocal ? parsed.protocol : "https:";
  parsed.hostname = hostname;

  // Strip default ports
  if (
    (parsed.protocol === "https:" && parsed.port === "443") ||
    (parsed.protocol === "http:" && parsed.port === "80")
  ) {
    parsed.port = "";
  }

  // Remove hash fragments (#readme, #section, etc.)
  parsed.hash = "";

  // Collapse duplicate slashes and remove trailing slash (except root "/")
  let pathname = parsed.pathname.replace(/\/{2,}/g, "/");
  if (pathname.length > 1) {
    pathname = pathname.replace(/\/+$/, "");
  }

  // Canonicalize GitHub repository paths (`owner/repo.git` -> `owner/repo`, lowercase owner/repo on 2-segment repo root)
  if (hostname === "github.com") {
    pathname = pathname.replace(/\.git$/i, "");
    const segments = pathname.split("/").filter(Boolean);
    if (segments.length === 2) {
      pathname = `/${segments[0].toLowerCase()}/${segments[1].toLowerCase()}`;
    }
  }

  parsed.pathname = pathname;

  // Remove tracking params and sort remaining parameters deterministically
  const keptEntries: [string, string][] = [];
  parsed.searchParams.forEach((value, key) => {
    const lowerKey = key.toLowerCase();
    if (!TRACKING_QUERY_PARAMS.has(lowerKey) && !lowerKey.startsWith("utm_")) {
      keptEntries.push([key, value]);
    }
  });

  keptEntries.sort(([aKey, aVal], [bKey, bVal]) =>
    aKey === bKey ? aVal.localeCompare(bVal) : aKey.localeCompare(bKey),
  );

  parsed.search = "";
  for (const [key, value] of keptEntries) {
    parsed.searchParams.append(key, value);
  }

  // Omit trailing slash on bare root origin (`https://example.com/` -> `https://example.com`)
  const serialized = parsed.toString();
  if (parsed.pathname === "/" && !parsed.search) {
    return serialized.replace(/\/$/, "");
  }

  return serialized;
}

/**
 * Deduplicates candidate items in-memory by normalized canonical URL, preserving first-seen order.
 */
export function deduplicateByUrl<T extends { sourceUrl: string }>(
  candidates: readonly T[],
): Array<T & { canonicalUrl: string }> {
  const seen = new Set<string>();
  const unique: Array<T & { canonicalUrl: string }> = [];

  for (const item of candidates) {
    const canonicalUrl = normalizeUrl(item.sourceUrl);
    if (!seen.has(canonicalUrl)) {
      seen.add(canonicalUrl);
      unique.push({ ...item, canonicalUrl });
    }
  }

  return unique;
}
