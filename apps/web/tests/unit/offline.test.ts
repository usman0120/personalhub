import { describe, expect, it } from "vitest";
import type { Item } from "@personalhub/shared";
import { selectUnfurlSweep } from "@/lib/offline/sweep";

const NOW = 1_000_000;
const mk = (id: string, over: Record<string, unknown> = {}) =>
  ({ id, url: "https://x.test/" + id, isDeleted: false, unfurl: { status: "pending" }, capturedAt: 1, updatedAt: NOW - 60_000, ...over }) as unknown as Item;

describe("selectUnfurlSweep", () => {
  it("picks pending links without fetchedAt", () => {
    expect(selectUnfurlSweep([mk("a")], NOW).map((i) => i.id)).toEqual(["a"]);
  });
  it("skips notes, trashed, already-unfurled and finished items", () => {
    const items = [
      mk("note", { url: null }),
      mk("trash", { isDeleted: true }),
      mk("done", { unfurl: { status: "ok", fetchedAt: 5 } }),
      mk("failed", { unfurl: { status: "failed" } }),
    ];
    expect(selectUnfurlSweep(items, NOW)).toEqual([]);
  });
  it("skips items touched in the last 30 s (the capture flow is unfurling them)", () => {
    expect(selectUnfurlSweep([mk("fresh", { updatedAt: NOW - 5000 })], NOW)).toEqual([]);
  });
  it("caps at 10, oldest first", () => {
    const items = Array.from({ length: 15 }, (_, n) => mk(`i${n}`, { capturedAt: 100 - n }));
    const out = selectUnfurlSweep(items, NOW);
    expect(out).toHaveLength(10);
    expect(out[0]!.id).toBe("i14");
  });
});
