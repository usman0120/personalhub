import { fail, ok, route } from "@/lib/api/server";
import { loadSettings } from "@/lib/server/items";
import { providerById } from "@/lib/ai/run";

export const runtime = "nodejs";

/** GET /api/ai/models?providerId=… → model ids the stored key can use (feeds the model picker). */
export const GET = route(["idToken"], async (req, auth) => {
  const providerId = new URL(req.url).searchParams.get("providerId")?.slice(0, 64);
  if (!providerId) throw fail("INVALID_INPUT", "providerId is required");
  const settings = await loadSettings(auth.uid);
  const provider = await providerById(auth.uid, settings, providerId);
  return ok(req, { models: await provider.listModels() });
});
