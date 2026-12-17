export interface ParsedFeedEntry {
  id: string | null;
  title: string;
  link: string;
  publishedAt: string | null;
  summary: string;
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  "#39": "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  hellip: "…",
};

export function decodeXmlText(raw: string): string {
  const withoutCdata = raw.replace(
    /<!\[CDATA\[([\s\S]*?)\]\]>/gi,
    (_match, inner: string) => inner,
  );

  // Strip HTML/XML markup inside descriptions/titles
  const withoutTags = withoutCdata
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");

  const decoded = withoutTags.replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z0-9]+);/g,
    (full, entity: string) => {
      if (entity.startsWith("#x") || entity.startsWith("#X")) {
        const codePoint = Number.parseInt(entity.slice(2), 16);
        return Number.isFinite(codePoint) && codePoint > 0
          ? String.fromCodePoint(codePoint)
          : full;
      }
      if (entity.startsWith("#")) {
        const codePoint = Number.parseInt(entity.slice(1), 10);
        return Number.isFinite(codePoint) && codePoint > 0
          ? String.fromCodePoint(codePoint)
          : full;
      }
      return NAMED_HTML_ENTITIES[entity] ?? full;
    },
  );

  return decoded.replace(/\s+/g, " ").trim();
}

function extractFirstTagInner(xmlBlock: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(
      `<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`,
      "i",
    );
    const match = regex.exec(xmlBlock);
    if (match?.[1] !== undefined) {
      return match[1].trim();
    }
  }
  return "";
}

function extractAtomHref(entryBlock: string): string {
  const linkTags = entryBlock.match(/<link\b[^>]*\/?>/gi) ?? [];
  let fallbackHref = "";

  for (const tag of linkTags) {
    const hrefMatch = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (!hrefMatch?.[1]) continue;

    const href = hrefMatch[1].trim();
    const relMatch = /\brel\s*=\s*["']([^"']+)["']/i.exec(tag);
    const rel = relMatch?.[1]?.toLowerCase() ?? "alternate";

    if (rel === "alternate") {
      return href;
    }
    if (rel !== "self" && rel !== "enclosure" && !fallbackHref) {
      fallbackHref = href;
    }
  }

  return fallbackHref;
}

function resolveFeedUrl(rawLink: string, feedBaseUrl: string): string {
  const cleaned = decodeXmlText(rawLink);
  if (!cleaned) return "";
  try {
    return new URL(cleaned, feedBaseUrl).toString();
  } catch {
    return "";
  }
}

function normalizeFeedDate(rawDate: string): string | null {
  const cleaned = decodeXmlText(rawDate);
  if (!cleaned) return null;
  const parsed = new Date(cleaned);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString();
}

/**
 * Parses both RSS 2.0 (`<item>`) and Atom 1.0 (`<entry>`) XML documents safely
 * without external XML libraries or XXE surface.
 */
export function parseXmlFeed(
  xml: string,
  feedBaseUrl: string,
): ParsedFeedEntry[] {
  const entries: ParsedFeedEntry[] = [];

  const rssItemMatches = Array.from(
    xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi),
  );

  if (rssItemMatches.length > 0) {
    for (const match of rssItemMatches) {
      const block = match[1] ?? "";
      const title = decodeXmlText(extractFirstTagInner(block, ["title"]));
      const rawLink =
        extractFirstTagInner(block, ["link"]) || extractAtomHref(block);
      const link = resolveFeedUrl(rawLink, feedBaseUrl);

      if (!title || !link) continue;

      const rawGuid = decodeXmlText(extractFirstTagInner(block, ["guid"]));
      const publishedAt = normalizeFeedDate(
        extractFirstTagInner(block, ["pubDate", "dc:date", "published"]),
      );
      const summary = decodeXmlText(
        extractFirstTagInner(block, ["description", "content:encoded", "summary"]),
      );

      entries.push({
        id: rawGuid || null,
        title,
        link,
        publishedAt,
        summary,
      });
    }
    return entries;
  }

  const atomEntryMatches = Array.from(
    xml.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi),
  );

  for (const match of atomEntryMatches) {
    const block = match[1] ?? "";
    const title = decodeXmlText(extractFirstTagInner(block, ["title"]));
    const rawHref =
      extractAtomHref(block) || extractFirstTagInner(block, ["link"]);
    const link = resolveFeedUrl(rawHref, feedBaseUrl);

    if (!title || !link) continue;

    const id = decodeXmlText(extractFirstTagInner(block, ["id"])) || null;
    const publishedAt = normalizeFeedDate(
      extractFirstTagInner(block, ["published", "updated", "dc:date"]),
    );
    const summary = decodeXmlText(
      extractFirstTagInner(block, ["summary", "content"]),
    );

    entries.push({
      id,
      title,
      link,
      publishedAt,
      summary,
    });
  }

  return entries;
}
