import { SaxesParser } from "saxes";
import { parseHttpUrl } from "@/lib/utils/url-normalizer";

export interface ParsedFeedEntry {
  id: string | null;
  title: string;
  link: string;
  publishedAt: string | null;
  summary: string;
}

export const MAX_FEED_BYTES = 4 * 1024 * 1024;
const MAX_FIELD_CHARS = 8192;
const entities: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…",
};

export function decodeXmlText(raw: string): string {
  return raw.slice(0, MAX_FIELD_CHARS)
    .replace(/<(script|style)\b[^<>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
    .replace(/<[^<>]*>?/g, " ")
    .replace(/&(#x[\da-f]{1,6}|#\d{1,7}|[a-z]{1,8});/gi, (whole, entity: string) => {
      if (!entity.startsWith("#")) return Object.hasOwn(entities, entity) ? entities[entity]! : whole;
      const hex = entity[1]?.toLowerCase() === "x";
      const code = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code) : "�";
    })
    .replace(/\s+/g, " ").trim();
}

export function parseXmlFeed(xml: string, feedBaseUrl: string): ParsedFeedEntry[] {
  if (xml.length > MAX_FEED_BYTES) throw new Error("Feed exceeds size limit.");
  const entries: ParsedFeedEntry[] = [];
  const parser = new SaxesParser();
  let depth = 0;
  let entryDepth = 0;
  const fields = new Map<string, string>();
  let field = "";
  let value = "";
  let alternate = "";
  let fallback = "";

  parser.on("doctype", () => { throw new Error("Feed DTDs are unsupported."); });
  parser.on("opentag", ({ name, attributes }) => {
    depth++;
    if (depth > 64) throw new Error("Feed nesting exceeds limit.");
    const tag = name.toLowerCase();
    if (!entryDepth && (tag === "entry" || tag === "item")) {
      entryDepth = depth;
      fields.clear();
      alternate = fallback = "";
    } else if (entryDepth && depth === entryDepth + 1) {
      field = tag;
      value = "";
      if (tag === "link" && attributes.href) {
        const rel = attributes.rel?.toLowerCase() ?? "alternate";
        if (rel === "alternate") alternate ||= attributes.href;
        else if (rel !== "self" && rel !== "enclosure") fallback ||= attributes.href;
      }
    } else if (field && value.length < MAX_FIELD_CHARS) {
      value += " ";
    }
  });

  function append(text: string) {
    if (field && value.length < MAX_FIELD_CHARS) {
      value += text.slice(0, MAX_FIELD_CHARS - value.length);
    }
  }
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", () => {
    if (entryDepth && depth === entryDepth + 1) {
      if (!fields.has(field)) fields.set(field, value);
      field = "";
    } else if (depth === entryDepth) {
      const first = (...keys: string[]) => keys.map(k => fields.get(k)).find(Boolean) ?? "";
      const title = decodeXmlText(first("title"));
      const link = (alternate || first("link") || fallback).trim();
      const resolved = link && link.length <= 2048 ? URL.parse(link, feedBaseUrl) : null;
      const safeLink = resolved && parseHttpUrl(resolved.href);
      if (title && safeLink && entries.length < 256) {
        const date = Date.parse(first("pubdate", "published", "updated", "dc:date"));
        entries.push({
          id: first("guid", "id") || null,
          title,
          link: safeLink.href,
          publishedAt: Number.isFinite(date) ? new Date(date).toISOString() : null,
          summary: decodeXmlText(first("description", "summary", "content:encoded", "content")),
        });
      }
      entryDepth = 0;
    }
    depth--;
  });

  parser.write(xml).close();
  return entries;
}
