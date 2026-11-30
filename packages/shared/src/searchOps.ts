import { ITEM_KINDS } from "./constants";
import type { Item } from "./schemas/entities";

/**
 * Library search operators (v1.1 §8.4). Everything that isn't an operator stays free text.
 *   tag:career  kind:link (or type:link)  area:dev  domain:github.com  is:pinned|inbox|archived|unread
 *   has:files|note|url|image  before:2026-11-01  after:2026-10-01  -tag:x (exclude)
 * Area matches by id or by name (case-insensitive, spaces as hyphens).
 */
export interface SearchOps {
  text: string;
  tags: string[];
  notTags: string[];
  kinds: Item["kind"][];
  areas: string[];
  domains: string[];
  is: string[];
  has: string[];
  before?: number;
  after?: number;
}

const KNOWN = new Set(["tag", "kind", "type", "area", "domain", "is", "has", "before", "after"]);

export function parseSearchOps(q: string): SearchOps {
  const ops: SearchOps = { text: "", tags: [], notTags: [], kinds: [], areas: [], domains: [], is: [], has: [] };
  const free: string[] = [];
  for (const raw of q.match(/(?:[^\s"]+|"[^"]*")+/g) ?? []) {
    const m = /^(-?)([a-z]+):(.+)$/i.exec(raw);
    const key = m?.[2]?.toLowerCase();
    if (!m || !key || !KNOWN.has(key)) {
      free.push(raw);
      continue;
    }
    const neg = m[1] === "-";
    const value = m[3]!.replace(/^"|"$/g, "").toLowerCase();
    if (key === "tag") (neg ? ops.notTags : ops.tags).push(value.replace(/^#/, ""));
    else if (key === "kind" || key === "type") {
      if ((ITEM_KINDS as readonly string[]).includes(value)) ops.kinds.push(value as Item["kind"]);
    } else if (key === "area") ops.areas.push(value.replace(/\s+/g, "-"));
    else if (key === "domain") ops.domains.push(value.replace(/^www\./, ""));
    else if (key === "is") ops.is.push(value);
    else if (key === "has") ops.has.push(value === "file" || value === "attachment" || value === "attachments" ? "files" : value);
    else {
      const t = Date.parse(value);
      if (!Number.isNaN(t)) {
        if (key === "before") ops.before = t;
        else ops.after = t;
      } else free.push(raw);
    }
  }
  ops.text = free.join(" ").trim();
  return ops;
}

export const hasOps = (o: SearchOps) =>
  Boolean(o.tags.length || o.notTags.length || o.kinds.length || o.areas.length || o.domains.length || o.is.length || o.has.length || o.before || o.after);

/** True when the item satisfies every operator. `areaName` resolves an area id to its display name. */
export function matchesOps(i: Item, o: SearchOps, areaName: (id: string) => string | undefined = () => undefined): boolean {
  if (o.tags.length && !o.tags.every((t) => i.tags.includes(t))) return false;
  if (o.notTags.some((t) => i.tags.includes(t))) return false;
  if (o.kinds.length && !o.kinds.includes(i.kind)) return false;
  if (o.areas.length) {
    const name = i.areaId ? (areaName(i.areaId) ?? "").toLowerCase().replace(/\s+/g, "-") : "";
    if (!o.areas.some((a) => a === i.areaId?.toLowerCase() || (name && name === a) || (name && name.startsWith(a)))) return false;
  }
  if (o.domains.length && !o.domains.some((d) => (i.domain ?? "").toLowerCase().replace(/^www\./, "").endsWith(d))) return false;
  for (const s of o.is) {
    if (s === "pinned" && !i.pinned) return false;
    if ((s === "inbox" || s === "unread") && i.status !== "inbox") return false;
    if (s === "archived" && i.status !== "archived") return false;
  }
  for (const h of o.has) {
    if (h === "files" && !i.attachments?.length) return false;
    if (h === "note" && !i.note.trim()) return false;
    if (h === "url" && !i.url) return false;
    if (h === "image" && !(i.image || i.imageUrl || i.kind === "image")) return false;
  }
  if (o.before && i.capturedAt >= o.before) return false;
  if (o.after && i.capturedAt < o.after) return false;
  return true;
}
