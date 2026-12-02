import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { HELP_TOPICS, type HelpTopic } from "./topics";

export interface HelpSection { topic: string; topicTitle: string; heading: string; anchor: string; text: string }

const DIR = path.join(process.cwd(), "content", "help");

export const anchorOf = (heading: string) =>
  heading.toLowerCase().replace(/[`*_]/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

const bodies = new Map<string, string>();
/** Markdown body of a topic (read once per server instance, then served from memory). */
export function helpBody(slug: string): string {
  let body = bodies.get(slug);
  if (body === undefined) {
    body = readFileSync(path.join(DIR, `${slug}.md`), "utf8");
    bodies.set(slug, body);
  }
  return body;
}

/** `##` headings of a topic, for "On this page". */
export function helpHeadings(body: string): Array<{ heading: string; anchor: string }> {
  return [...body.matchAll(/^## (.+)$/gm)].map((m) => ({ heading: m[1]!.trim(), anchor: anchorOf(m[1]!.trim()) }));
}

/** Every topic split at `##` headings: the search index for the Help center (MiniSearch, client). */
let sectionsCache: HelpSection[] | null = null;
export function helpSections(topics: HelpTopic[] = HELP_TOPICS): HelpSection[] {
  if (topics === HELP_TOPICS && sectionsCache) return sectionsCache;
  const out: HelpSection[] = [];
  for (const t of topics) {
    const body = helpBody(t.slug);
    const parts = body.split(/^## /m);
    out.push({ topic: t.slug, topicTitle: t.title, heading: t.title, anchor: "", text: `${t.summary}\n${parts[0] ?? ""}` });
    for (const part of parts.slice(1)) {
      const [heading = "", ...rest] = part.split("\n");
      out.push({ topic: t.slug, topicTitle: t.title, heading: heading.trim(), anchor: anchorOf(heading.trim()), text: rest.join("\n") });
    }
  }
  if (topics === HELP_TOPICS) sectionsCache = out;
  return out;
}
