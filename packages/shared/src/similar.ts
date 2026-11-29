/** v1.1 §6.3/§6.6: client-side semantic search over stored unit vectors (no vector database). */

/** Dot product of unit vectors = cosine similarity. */
export function cosine(a: number[], b: number[]): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i]! * b[i]!;
  return s;
}

export function topK<T extends { id: string; vector: number[] }>(query: number[], rows: T[], k: number, opts: { exclude?: string; min?: number } = {}) {
  const scored: Array<{ id: string; score: number }> = [];
  for (const r of rows) {
    if (r.id === opts.exclude || !r.vector?.length) continue;
    const score = cosine(query, r.vector);
    if (score >= (opts.min ?? -1)) scored.push({ id: r.id, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, k);
}

/**
 * Hybrid retrieval: reciprocal-rank fusion of keyword (MiniSearch) and semantic result lists.
 * Robust to the different score scales; items found by both rank highest.
 */
export function rrfMerge(lists: string[][], k: number, c = 60): string[] {
  const score = new Map<string, number>();
  for (const list of lists) list.forEach((id, rank) => score.set(id, (score.get(id) ?? 0) + 1 / (c + rank + 1)));
  return [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, k).map(([id]) => id);
}
