/** kebab-case slug used for tag ids: "Free Tier!" → "free-tier". */
export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function truncate(value: string | null | undefined, max: number): string {
  if (!value) return "";
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/** Dedupes and slugifies a list of tags, preserving order. */
export function cleanTags(tags: Iterable<string>, max = 20): string[] {
  const out: string[] = [];
  for (const t of tags) {
    const s = slugify(t);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

/** Short id suitable for client-side ids (action ids, area ids). */
export function shortId(len = 10): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}


export const AI_NOTES_HEADING = "## AI notes";

/**
 * Writes key points into a clearly labelled "## AI notes" section of a Markdown note, replacing a
 * previous AI section (up to the next "## " heading) and leaving the user's own text untouched.
 */
export function mergeAiNotes(note: string, points: string[]): string {
  const block = `${AI_NOTES_HEADING}\n${points.map((p) => `- ${p.trim()}`).join("\n")}`;
  const start = note.indexOf(AI_NOTES_HEADING);
  if (start === -1) return note.trim() ? `${note.trimEnd()}\n\n${block}\n` : `${block}\n`;
  const rest = note.slice(start + AI_NOTES_HEADING.length);
  const next = rest.search(/\n## /);
  const after = next === -1 ? "\n" : rest.slice(next);
  return `${note.slice(0, start)}${block}${after}`;
}
