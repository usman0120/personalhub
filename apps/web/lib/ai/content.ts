import "server-only";
import { createHash } from "node:crypto";
import type { Item } from "@personalhub/shared";
import { safeFetch } from "@/lib/unfurl/safeFetch";
import { presign, r2Configured, storageDriver } from "@/lib/storage/r2";
import { filesCol } from "@/lib/server/files";

const ARTICLE_MAX = 15_000;
const PDF_MAX = 8_000;
const LOGIN_WALLED = new Set(["instagram", "tiktok", "facebook", "linkedin"]);

/** Readable article text from HTML (Mozilla Readability on a linkedom DOM). Pure: testable offline. */
export async function extractArticle(html: string, url: string): Promise<{ title: string; text: string } | null> {
  const [{ parseHTML }, { Readability }] = await Promise.all([import("linkedom"), import("@mozilla/readability")]);
  const { document } = parseHTML(html);
  // linkedom has no documentURI/baseURI resolution; Readability only needs it for relative links.
  Object.defineProperty(document, "documentURI", { value: url, configurable: true });
  const article = new Readability(document as unknown as Document, { charThreshold: 200 }).parse();
  const text = (article?.textContent ?? "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return text.length >= 200 ? { title: article?.title?.trim() ?? "", text: text.slice(0, ARTICLE_MAX) } : null;
}

/** Fetches a public page through the SSRF guard and extracts its article text (§6.2). */
export async function readArticle(item: Item): Promise<string | null> {
  if (!item.url || LOGIN_WALLED.has(item.platform) || item.unfurl.status === "blocked") return null;
  try {
    const res = await safeFetch(item.url, { timeoutMs: 6000, maxBytes: 2_000_000 });
    if (res.status >= 400 || !/html/i.test(res.contentType)) return null;
    return (await extractArticle(res.body, res.url))?.text ?? null;
  } catch {
    return null;
  }
}

/** Text of the first pages of an R2-stored PDF (unpdf, serverless-safe). */
export async function pdfText(bytes: Uint8Array, maxPages = 5): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const pages = Math.min(pdf.numPages, maxPages);
  const { text } = await extractText(pdf, { mergePages: false });
  return (Array.isArray(text) ? text.slice(0, pages).join("\n\n") : String(text)).replace(/\s+\n/g, "\n").trim().slice(0, PDF_MAX);
}

async function fetchR2(key: string, maxBytes: number): Promise<Uint8Array | null> {
  const res = await fetch(presign("GET", key, 120));
  if (!res.ok) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  return buf.byteLength <= maxBytes ? buf : null;
}

export interface AttachmentContent { pdfText: string; image: { base64: string; mime: string; fileId: string } | null }

/** PDF text and the first image of an item's R2 attachments (for Smart capture). */
export async function readAttachments(uid: string, item: Item): Promise<AttachmentContent> {
  const out: AttachmentContent = { pdfText: "", image: null };
  if (storageDriver() !== "r2" || !r2Configured() || !item.attachments?.length) return out;
  const snaps = await filesCol(uid).where("itemId", "==", item.id).limit(10).get();
  for (const d of snaps.docs) {
    const f = d.data() as { key: string; thumbKey: string | null; mime: string; kind: string; status: string; ocrText?: string };
    if (f.status !== "ready") continue;
    if (f.kind === "pdf" && out.pdfText.length < PDF_MAX) {
      const bytes = await fetchR2(f.key, 15 * 1024 * 1024).catch(() => null);
      if (bytes) out.pdfText += `${await pdfText(bytes).catch(() => "")}\n\n`;
    } else if (f.kind === "image" && !out.image && !f.ocrText && !item.image?.ocrText) {
      // Vision reads the 2560 px version; ~4 MB cap keeps the request inside provider limits.
      const bytes = await fetchR2(f.key, 4 * 1024 * 1024).catch(() => null);
      if (bytes) out.image = { base64: Buffer.from(bytes).toString("base64"), mime: f.mime, fileId: d.id };
    }
  }
  out.pdfText = out.pdfText.trim().slice(0, PDF_MAX);
  return out;
}

/** Hash of everything Smart capture reads, so unchanged items are never re-processed (§6.8). */
export const contentHash = (...parts: Array<string | null | undefined>) =>
  createHash("sha256").update(parts.map((p) => p ?? "").join("\u0000")).digest("hex").slice(0, 32);
