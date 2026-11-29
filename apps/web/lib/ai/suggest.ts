import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import {
  AI_NOTES_HEADING, cleanTags, mergeAiNotes, resolveTaskModel, SuggestionSchema, VisionResultSchema,
  type Item, type Settings, type Suggestion,
} from "@personalhub/shared";
import { adminDb } from "@/lib/firebase/admin";
import { fail, userRef } from "@/lib/api/server";
import { filesCol } from "@/lib/server/files";
import { CLASSIFY_SYSTEM, VISION_SYSTEM } from "./prompts";
import { contentHash, readArticle, readAttachments } from "./content";
import { clip, runJsonTask } from "./run";

/** The user's own note, without the AI-written section (so writing it never triggers a re-run). */
export const stripAiNotes = (note: string) => {
  const i = note.indexOf(AI_NOTES_HEADING);
  if (i === -1) return note;
  const rest = note.slice(i + AI_NOTES_HEADING.length);
  const next = rest.search(/\n## /);
  return (note.slice(0, i) + (next === -1 ? "" : rest.slice(next + 1))).trim();
};

export interface ExtraContent { article?: string | null; pdfText?: string; ocrText?: string }

export function buildClassifyInput(item: Item, settings: Settings, tagNames: string[], extra: ExtraContent = {}): string {
  const areas = settings.areas.filter((a) => !a.archived && a.aiAllowed).map((a) => ({ id: a.id, name: a.name }));
  const rulesSet: Record<string, unknown> = {};
  if (item.rulesApplied.length) {
    if (item.areaId) rulesSet.areaId = item.areaId;
    if (item.tags.length) rulesSet.tags = item.tags;
  }
  return [
    `Areas: ${JSON.stringify(areas)}`,
    `Existing tags (top 100 by use): ${JSON.stringify(tagNames.slice(0, 100))}`,
    `Already set by rules: ${JSON.stringify(rulesSet)}`,
    `Item: kind=${item.kind} platform=${item.platform} url=${clip(item.url, 500)} domain=${item.domain ?? ""}`,
    `title=${clip(item.title, 300)}`,
    `page description=${clip(item.description, 1000)}`,
    `user note=${clip(stripAiNotes(item.note), 4000)}`,
    `selected text=${clip(item.selection, 2000)}`,
    `image text (OCR)=${clip(extra.ocrText ?? item.image?.ocrText, 3000)}`,
    extra.article ? `article text=${clip(extra.article, 15000)}` : "",
    extra.pdfText ? `attached PDF text=${clip(extra.pdfText, 8000)}` : "",
  ].filter(Boolean).join("\n");
}

/** Drops area ids not in the list (or with AI off), normalises tags and key points. */
export function sanitizeSuggestion(s: Suggestion, settings: Settings): Suggestion {
  const areaIds = new Set(settings.areas.filter((a) => a.aiAllowed).map((a) => a.id));
  const out: Suggestion = { ...s };
  if (out.areaId && !areaIds.has(out.areaId)) delete out.areaId;
  if (out.tags) out.tags = cleanTags(out.tags, 6);
  if (out.keyPoints) out.keyPoints = out.keyPoints.map((p) => p.replace(/^[-*•\s]+/, "").trim()).filter(Boolean).slice(0, 5);
  return out;
}

export interface AutoApplied { patch: Record<string, unknown>; applied: string[]; undo: Record<string, unknown> }

/**
 * Smart capture apply rules (§6.2). Content fields (description, key-point notes) are written
 * whenever allowed; classification (area, tags, kind) only above the confidence threshold. Records
 * the previous values so the item can show "AI added: … · Undo".
 */
export function autoApplyPatch(item: Item, s: Suggestion, settings: Settings): AutoApplied | null {
  const aa = settings.ai.autoApply;
  if (!aa.enabled) return null;
  const confident = s.confidence >= aa.minConfidence;
  const patch: Record<string, unknown> = {};
  const undo: Record<string, unknown> = {};
  const set = (field: keyof Item, value: unknown, label: string) => {
    undo[field] = item[field] ?? null;
    patch[field] = value;
    applied.push(label);
  };
  const applied: string[] = [];
  if (confident && aa.fields.includes("areaId") && s.areaId && s.areaId !== item.areaId) set("areaId", s.areaId, "area");
  if (confident && aa.fields.includes("tags") && s.tags?.length) {
    const tags = cleanTags([...item.tags, ...s.tags]);
    if (tags.length !== item.tags.length) set("tags", tags, "tags");
  }
  if (confident && aa.fields.includes("kind") && s.kind && s.kind !== item.kind) set("kind", s.kind, "kind");
  if (aa.fields.includes("description") && s.description && !item.description) set("description", s.description, "description");
  if (aa.fields.includes("notes") && s.keyPoints?.length) set("note", mergeAiNotes(item.note, s.keyPoints), "notes");
  return applied.length ? { patch, applied, undo } : null;
}

/** Reads the first unread image attachment with the vision model and stores its text on the file. */
async function readImageText(uid: string, settings: Settings, image: { base64: string; mime: string; fileId: string }): Promise<string> {
  if (!resolveTaskModel(settings.ai, "vision") && process.env.AI_MOCK !== "1") return "";
  const { data } = await runJsonTask<{ ocrText: string; description: string; suggestedTitle: string }>(uid, settings, "vision", (m) => ({
    model: m,
    system: VISION_SYSTEM,
    user: [{ type: "image", base64: image.base64, mime: image.mime }, { type: "text", text: "Read this screenshot." }],
    schema: VisionResultSchema,
    maxTokens: 1200,
    timeoutMs: 25000,
  }));
  await filesCol(uid).doc(image.fileId).update({ ocrText: data.ocrText.slice(0, 3000) }).catch(() => {});
  return data.ocrText;
}

/**
 * Smart capture (§6.2): reads the content (article text, attached PDFs, the first image), makes ONE
 * structured call, writes allowed fields directly and leaves the rest as suggestions. Results are
 * cached by content hash, so the same content is never processed twice unless forced.
 */
export async function suggestForItem(uid: string, item: Item, settings: Settings, opts: { force?: boolean } = {}) {
  const area = settings.areas.find((a) => a.id === item.areaId);
  if (area && !area.aiAllowed) throw fail("FORBIDDEN", `AI is off for the "${area.name}" area`);
  const itemRef = userRef(uid).collection("items").doc(item.id);
  try {
    const [tagsSnap, article, att] = await Promise.all([
      userRef(uid).collection("tags").orderBy("lastUsedAt", "desc").limit(100).get(),
      item.kind === "link" ? readArticle(item) : Promise.resolve(null),
      readAttachments(uid, item),
    ]);
    const ocrText = att.image ? await readImageText(uid, settings, att.image).catch(() => "") : undefined;
    const hash = contentHash(item.title, item.url, stripAiNotes(item.note), item.selection, item.description, article, att.pdfText, ocrText ?? item.image?.ocrText);
    if (!opts.force && item.ai.sourceHash === hash && (item.ai.status === "suggested" || item.ai.status === "accepted")) {
      return { cached: true, suggestion: item.ai.suggestion, autoApplied: Boolean(item.ai.appliedFields?.length), appliedFields: item.ai.appliedFields ?? [] };
    }

    const input = buildClassifyInput(item, settings, tagsSnap.docs.map((d) => d.id), { article, pdfText: att.pdfText, ocrText });
    const long = input.length > 2500;
    const { data, provider, model } = await runJsonTask<Suggestion>(uid, settings, long ? "summarize" : "classify", (m) => ({
      model: m,
      system: CLASSIFY_SYSTEM,
      user: [{ type: "text", text: input }],
      schema: SuggestionSchema,
      maxTokens: long ? 1100 : 600,
      timeoutMs: 20000,
    }));
    const suggestion = sanitizeSuggestion(data, settings);
    const auto = autoApplyPatch(item, suggestion, settings);
    const { summary, ...rest } = suggestion;
    await itemRef.update({
      ...(auto?.patch ?? {}),
      ...(ocrText && item.image ? { image: { ...item.image, ocrText: ocrText.slice(0, 3000) } } : {}),
      ai: {
        status: auto ? "accepted" : "suggested",
        suggestion: rest,
        ...(summary ? { summary } : item.ai.summary ? { summary: item.ai.summary } : {}),
        ...(auto ? { appliedFields: auto.applied, undo: auto.undo } : {}),
        sourceHash: hash,
        provider, model, updatedAt: FieldValue.serverTimestamp(),
      },
      updatedAt: FieldValue.serverTimestamp(),
    });
    // Keep semantic memory fresh (§6.3); best-effort, never fails the suggestion.
    const fresh = { ...item, ...(auto?.patch ?? {}) } as Item;
    // (awaited: a serverless function may stop as soon as the response is sent)
    await import("./embed").then(({ embedItems }) => embedItems(uid, settings, [fresh])).catch(() => {});
    return { suggestion: rest, summary, autoApplied: Boolean(auto), appliedFields: auto?.applied ?? [] };
  } catch (e) {
    await itemRef
      .update({ ai: { ...item.ai, status: "error", error: (e as Error).message.slice(0, 200), updatedAt: FieldValue.serverTimestamp() }, updatedAt: FieldValue.serverTimestamp() })
      .catch(() => {});
    throw e;
  }
}

export const itemsCol = (uid: string) => adminDb().collection("users").doc(uid).collection("items");
