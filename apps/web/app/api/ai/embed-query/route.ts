import { EmbedQueryInput } from "@personalhub/shared";
import { fail, ok, readJson, route } from "@/lib/api/server";
import { loadSettings } from "@/lib/server/items";
import { embedQuery } from "@/lib/ai/embed";

export const runtime = "nodejs";

/** Vector for a search/Assistant query; similarity is computed on the client (§6.3). */
export const POST = route(["idToken"], async (req, auth) => {
  const { text, kind } = await readJson(req, EmbedQueryInput);
  const settings = await loadSettings(auth.uid);
  if (!settings.ai.enabled) throw fail("AI_NOT_CONFIGURED", "AI is turned off in Settings");
  return ok(req, { vector: await embedQuery(auth.uid, settings, text, kind) });
});
