import { AiTestInput } from "@personalhub/shared";
import { fail, ok, readJson, route } from "@/lib/api/server";
import { loadSettings } from "@/lib/server/items";
import { providerById, resolveTask } from "@/lib/ai/run";

export const runtime = "nodejs";

/** Tests one provider ({providerId, model?}) or one task's resolved model ({task}) with a 1-token request. */
export const POST = route(["idToken"], async (req, auth) => {
  const input = await readJson(req, AiTestInput);
  const settings = await loadSettings(auth.uid);
  if (input.task) {
    const { provider, model } = await resolveTask(auth.uid, settings, input.task);
    const { latencyMs } = await provider.ping(model);
    return ok(req, { ok: true, latencyMs, model, providerId: provider.id });
  }
  const providerId = input.providerId!;
  const provider = await providerById(auth.uid, settings, providerId);
  const model =
    input.model ||
    Object.values(settings.ai.taskModels).find((t) => t?.providerId === providerId)?.model;
  if (!model) throw fail("INVALID_INPUT", "Enter a model name to test");
  const { latencyMs } = await provider.ping(model);
  return ok(req, { ok: true, latencyMs, model, providerId });
});
