import { z } from "zod";
import { AI_PROVIDER_TYPES, AI_TASKS, FILE_LIMITS, FILE_MIME_ALLOW, LIMITS, TOKEN_SCOPES } from "../constants";

export const ERROR_CODES = [
  "UNAUTHENTICATED", "FORBIDDEN", "INVALID_INPUT", "NOT_FOUND", "RATE_LIMITED",
  "UPSTREAM_ERROR", "AI_NOT_CONFIGURED", "MFA_REQUIRED", "INTERNAL",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export type ApiOk<T> = { ok: true; data: T };
export type ApiErr = { ok: false; error: { code: ErrorCode; message: string; details?: unknown } };
export type ApiResult<T> = ApiOk<T> | ApiErr;

export const CaptureInput = z
  .object({
    url: z.string().max(LIMITS.url).optional(),
    title: z.string().max(LIMITS.title).optional(),
    text: z.string().max(LIMITS.note).optional(),
    selection: z.string().max(LIMITS.selection).optional(),
    note: z.string().max(LIMITS.note).optional(),
    kind: z.enum(["link", "note", "idea"]).optional(),
    areaId: z.string().max(64).optional(),
    tags: z.array(z.string().max(40)).max(LIMITS.tags).optional(),
    source: z.enum(["extension", "share", "api", "web"]),
    faviconUrl: z.string().max(LIMITS.url).optional(),
    description: z.string().max(LIMITS.description).optional(),
    runUnfurl: z.boolean().optional(),
    runAi: z.boolean().optional(),
  })
  .refine((v) => Boolean(v.url?.trim() || v.text?.trim()), {
    message: "Provide at least a url or text",
  });
export type CaptureInput = z.infer<typeof CaptureInput>;
export type CaptureOutput = { itemId: string; duplicateOf?: string; status: "inbox" | "active" };

export const UnfurlInput = z.union([
  z.object({ itemId: z.string().min(1).max(128) }),
  z.object({ url: z.string().url().max(LIMITS.url) }),
]);
export type UnfurlResult = {
  title?: string;
  description?: string;
  siteName?: string;
  imageUrl?: string;
  faviconUrl?: string;
  canonicalUrl?: string;
  status: "ok" | "partial" | "blocked" | "failed";
};

export const AiSuggestInput = z.object({ itemId: z.string().min(1).max(128), force: z.boolean().optional() });
export const AiVisionInput = z.object({
  image: z.string().max(2_100_000),
  mime: z.enum(["image/webp", "image/png", "image/jpeg"]).default("image/webp"),
  hint: z.string().max(500).optional(),
});
export const VisionResultSchema = z.object({
  ocrText: z.string().max(5000),
  description: z.string().max(600),
  suggestedTitle: z.string().max(120),
});
export type VisionResult = z.infer<typeof VisionResultSchema>;
export const AiChatInput = z.object({
  conversationId: z.string().max(128).optional(),
  message: z.string().min(1).max(8000),
  contextItemIds: z.array(z.string().max(128)).max(12).optional(),
});
export const ApplyActionInput = z.object({
  conversationId: z.string().min(1).max(128),
  messageId: z.string().min(1).max(128),
  actionId: z.string().min(1).max(64),
  edits: z.record(z.string(), z.unknown()).optional(),
  dismiss: z.boolean().optional(),
});
export const AiTestInput = z
  .object({ providerId: z.string().min(1).max(64).optional(), model: z.string().max(120).optional(), task: z.enum(AI_TASKS).optional() })
  .refine((v) => v.providerId || v.task, "providerId or task is required");
export const AiKeyInput = z.object({
  providerId: z.string().regex(/^[a-z0-9-]{1,40}$/),
  type: z.enum(AI_PROVIDER_TYPES),
  label: z.string().min(1).max(60),
  apiKey: z.string().min(8).max(400),
  baseUrl: z.string().url().max(500).optional(),
});
export const CreateTokenInput = z.object({
  name: z.string().min(1).max(60),
  scopes: z.array(z.enum(TOKEN_SCOPES)).min(1),
});
export const ExtractResultSchema = z.object({
  tasks: z.array(z.object({ title: z.string().max(200), due: z.string().optional() })).max(10),
});

export const ImportEntrySchema = z.object({
  url: z.string(),
  title: z.string(),
  folderPath: z.array(z.string()),
  addDate: z.number().optional(),
});
export type ImportEntry = z.infer<typeof ImportEntrySchema>;

// v1.1 security (section 2)
export const MfaCodeInput = z
  .object({ code: z.string().max(12).optional(), recoveryCode: z.string().max(24).optional() })
  .refine((v) => v.code || v.recoveryCode, "code or recoveryCode is required");
export const MfaStepUpInput = z.object({ code: z.string().max(12).optional(), purpose: z.enum(["export"]).optional() });
export const RevokeSessionsInput = z.union([
  z.object({ sid: z.string().min(8).max(64) }),
  z.object({ scope: z.enum(["others", "all"]) }),
]);
export const SessionInfoSchema = z.object({
  id: z.string(),
  current: z.boolean(),
  deviceName: z.string(),
  browser: z.string(),
  os: z.string(),
  city: z.string().nullable(),
  country: z.string().nullable(),
  method: z.enum(["google", "password", "recovery", "custom"]),
  mfa: z.boolean(),
  createdAt: z.number(),
  lastSeenAt: z.number(),
});
export type SessionInfo = z.infer<typeof SessionInfoSchema>;

// v1.1 files (section 3)
export const FileUploadInput = z.object({
  itemId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  name: z.string().min(1).max(200),
  mime: z.enum(FILE_MIME_ALLOW),
  bytes: z.number().int().positive().max(FILE_LIMITS.maxBytes),
  originalBytes: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  width: z.number().int().positive().max(20000).optional(),
  height: z.number().int().positive().max(20000).optional(),
  /** Size of the 480 px WebP thumbnail the client will also upload (images only). */
  thumbBytes: z.number().int().positive().max(2 * 1024 * 1024).optional(),
});
export const FileCompleteInput = z.object({ fileId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) });

// v1.1 §6.3 semantic memory
export const EmbedItemsInput = z.object({ itemIds: z.array(z.string().min(1).max(128)).min(1).max(20) });
export const EmbedQueryInput = z.object({
  text: z.string().min(1).max(2000),
  /** "document" compares like-for-like with stored item vectors (duplicate checks). */
  kind: z.enum(["query", "document"]).optional(),
});

// v1.1 §6.5 writing help
export const WRITE_ACTIONS = ["improve", "shorten", "professional", "translate", "tasks", "reply"] as const;
export const AiWriteInput = z.object({
  itemId: z.string().min(1).max(128),
  action: z.enum(WRITE_ACTIONS),
  text: z.string().min(1).max(8000),
});
export const WriteResultSchema = z.object({ text: z.string().max(12000) });

// v1.1 §6.7 digest
export const AiDigestInput = z.object({ period: z.enum(["day", "week"]) });
