import type { AiProviderType, AiSettings, TaskModel } from "./schemas/entities";

type Task = keyof AiSettings["taskModels"];
type Provider = AiSettings["providers"][number];

/** Default model ids per provider type and task. Only providers with a stable free model get defaults. */
const DEFAULT_MODELS: Partial<Record<AiProviderType, Partial<Record<Task, string>> & { any: string }>> = {
  gemini: { any: "gemini-flash-latest", classify: "gemini-flash-lite-latest", embed: "gemini-embedding-001" },
  groq: { any: "llama-3.3-70b-versatile", classify: "llama-3.1-8b-instant" },
};

/** Which provider types to try, in order, for a task's smart default (§6.1). */
const PREFERENCE: Record<Task, AiProviderType[]> = {
  classify: ["gemini", "groq"],
  summarize: ["gemini", "groq"],
  extract: ["gemini", "groq"],
  vision: ["gemini"],
  chat: ["groq", "gemini"],
  embed: ["gemini"],
};

export interface ResolvedTaskModel {
  providerId: string;
  model: string;
  /** "explicit": chosen in Settings; "classify": inherited from classify; "auto": smart default. */
  source: "explicit" | "classify" | "auto";
  fallback: { providerId: string; model: string } | null;
}

const defaultModel = (type: AiProviderType, task: Task) => {
  const d = DEFAULT_MODELS[type];
  return d ? (d[task] ?? d.any) : undefined;
};

function autoPick(providers: Provider[], task: Task, exclude?: string): { providerId: string; model: string } | null {
  for (const type of PREFERENCE[task]) {
    const p = providers.find((x) => x.type === type && x.hasKey && x.id !== exclude);
    const model = p && defaultModel(type, task);
    if (p && model) return { providerId: p.id, model };
  }
  return null;
}

/**
 * Resolves the provider + model for a task: explicit choice → classify's choice (text tasks only) →
 * smart default. Fallback is the explicit fallback, else a smart default on a different provider.
 * Returns null when nothing can serve the task ("Needs a model").
 */
export function resolveTaskModel(ai: Pick<AiSettings, "providers" | "taskModels">, task: Task): ResolvedTaskModel | null {
  const usable = (tm: TaskModel) => Boolean(tm && tm.model && ai.providers.some((p) => p.id === tm.providerId));
  const own = ai.taskModels[task];
  const inherit = task === "summarize" || task === "extract" ? ai.taskModels.classify : null;
  let base: Omit<ResolvedTaskModel, "fallback"> | null = null;
  let explicitFallback: { providerId: string; model: string } | null = null;
  if (usable(own)) {
    base = { providerId: own!.providerId, model: own!.model, source: "explicit" };
    if (own!.fallbackProviderId && own!.fallbackModel) explicitFallback = { providerId: own!.fallbackProviderId, model: own!.fallbackModel };
  } else if (usable(inherit)) {
    base = { providerId: inherit!.providerId, model: inherit!.model, source: "classify" };
  } else {
    const pick = autoPick(ai.providers, task);
    if (pick) base = { ...pick, source: "auto" };
  }
  if (!base) return null;
  return { ...base, fallback: explicitFallback ?? autoPick(ai.providers, task, base.providerId) };
}
