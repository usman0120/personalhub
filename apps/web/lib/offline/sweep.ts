import type { Item } from "@personalhub/shared";

/** Links captured while offline are never unfurled by the capture flow: pick up to `max` of them. */
export function selectUnfurlSweep(items: readonly Item[], now = Date.now(), max = 10, minAgeMs = 30_000): Item[] {
  return items
    .filter((i) => !i.isDeleted && Boolean(i.url) && (!i.unfurl || i.unfurl.status === "pending") && !i.unfurl?.fetchedAt && now - i.updatedAt > minAgeMs)
    .sort((a, b) => a.capturedAt - b.capturedAt)
    .slice(0, max);
}
