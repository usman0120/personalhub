import { AiWriteInput, ExtractResultSchema, WriteResultSchema } from "@personalhub/shared";
import { fail, ok, readJson, route } from "@/lib/api/server";
import { loadItem, loadSettings } from "@/lib/server/items";
import { EXTRACT_SYSTEM } from "@/lib/ai/prompts";
import { runJsonTask } from "@/lib/ai/run";

export const runtime = "nodejs";
export const maxDuration = 30;

const INSTRUCTIONS = {
  improve: "Improve the writing: fix grammar, spelling and flow. Keep the meaning, tone, language and Markdown structure.",
  shorten: "Make it shorter (about half) while keeping every important fact. Keep the language and Markdown.",
  professional: "Rewrite in a clear, professional tone suitable for clients or employers. Keep facts and Markdown.",
  translate: "Translate: if the text is mainly English, translate it to Urdu (Urdu script); otherwise translate it to English. Keep Markdown, names, URLs and numbers.",
  reply: "Draft a short reply or cover note the user could send about this, based on the item's context and the text. Polite, specific, under 180 words. Do not invent qualifications; use placeholders like [your skill] when unsure.",
} as const;

/**
 * Writing help (§6.5). Returns a proposal only — the client shows a diff and the user accepts or
 * discards; nothing is written here. "tasks" returns extracted tasks instead of text.
 */
export const POST = route(["idToken"], async (req, auth) => {
  const input = await readJson(req, AiWriteInput, 40_000);
  const [item, settings] = await Promise.all([loadItem(auth.uid, input.itemId), loadSettings(auth.uid)]);
  if (!item || item.isDeleted) throw fail("NOT_FOUND", "Item not found");
  const area = settings.areas.find((a) => a.id === item.areaId);
  if (area && !area.aiAllowed) throw fail("FORBIDDEN", `AI is off for the "${area.name}" area`);
  if (!settings.ai.enabled) throw fail("AI_NOT_CONFIGURED", "AI is turned off in Settings");

  if (input.action === "tasks") {
    const { data } = await runJsonTask<{ tasks: Array<{ title: string; due?: string }> }>(auth.uid, settings, "extract", (m) => ({
      model: m, system: EXTRACT_SYSTEM, user: [{ type: "text", text: `Today: ${new Date().toISOString().slice(0, 10)}\n\n${input.text}` }],
      schema: ExtractResultSchema, maxTokens: 600, timeoutMs: 20000,
    }));
    return ok(req, { tasks: data.tasks });
  }

  const context = input.action === "reply"
    ? `Item: ${item.title}${item.opportunity ? ` (opportunity: ${JSON.stringify({ organisation: item.opportunity.organisation, type: item.opportunity.type })})` : ""}\n${settings.ai.profile ? `About the user: ${settings.ai.profile}\n` : ""}`
    : "";
  const { data } = await runJsonTask<{ text: string }>(auth.uid, settings, "summarize", (m) => ({
    model: m,
    system: `You help edit notes in a personal knowledge hub. ${INSTRUCTIONS[input.action as keyof typeof INSTRUCTIONS]} Output JSON {"text": "..."} only, with the full rewritten text.`,
    user: [{ type: "text", text: `${context}Text:\n${input.text}` }],
    schema: WriteResultSchema,
    maxTokens: 2000,
    timeoutMs: 25000,
  }));
  return ok(req, { text: data.text });
});
