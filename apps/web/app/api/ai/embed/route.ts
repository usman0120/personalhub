import { EmbedItemsInput } from "@personalhub/shared";
import { ok, readJson, route } from "@/lib/api/server";
import { loadItem, loadSettings } from "@/lib/server/items";
import { embedItems } from "@/lib/ai/embed";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Embeds up to 20 items whose text changed (hash-checked; AI-off areas skipped and cleared). */
export const POST = route(["idToken"], async (req, auth) => {
  const { itemIds } = await readJson(req, EmbedItemsInput);
  const settings = await loadSettings(auth.uid);
  if (!settings.ai.enabled) return ok(req, { embedded: 0, skipped: itemIds.length, removed: 0 });
  const items = (await Promise.all(itemIds.map((id) => loadItem(auth.uid, id)))).filter((i) => i !== null);
  return ok(req, await embedItems(auth.uid, settings, items));
});
