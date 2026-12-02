"use client";

import type { ApiResult, ErrorCode } from "@personalhub/shared";
import { authReady } from "@/lib/firebase/lazy";

export class ClientApiError extends Error {
  constructor(public code: ErrorCode | "NETWORK", message: string, public retryAfter?: number, public stepUp = false) {
    super(message);
  }
}

export async function authHeader(): Promise<Record<string, string>> {
  // The Auth SDK is loaded lazily (lib/firebase/lazy.ts); it's already loaded once anyone is signed in.
  const { auth } = await authReady();
  // Auth restores the signed-in user asynchronously; wait for it instead of reporting "not signed in".
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) throw new ClientApiError("UNAUTHENTICATED", "Not signed in");
  return { authorization: `Bearer ${await user.getIdToken()}` };
}

type StepUpHandler = () => Promise<string | null>;
let stepUpHandler: StepUpHandler | null = null;
/** Registered by the app shell: asks for an authenticator code (null = cancelled). */
export const setStepUpHandler = (h: StepUpHandler | null) => {
  stepUpHandler = h;
};

/**
 * Calls a route handler with the Firebase ID token and unwraps the `{ ok, data }` envelope.
 * A sensitive route answering MFA_REQUIRED (stepUp) prompts for a 2FA code once, then retries.
 */
export async function api<T>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  try {
    return await rawApi<T>(path, init);
  } catch (e) {
    if (!(e instanceof ClientApiError && e.stepUp && stepUpHandler)) throw e;
    const code = await stepUpHandler();
    if (!code) throw new ClientApiError("MFA_REQUIRED", "Cancelled: a 2FA code is required for this action");
    await rawApi("/api/auth/mfa/stepup", { body: { code } });
    return rawApi<T>(path, init);
  }
}

/** Confirms a fresh 2FA code (prompting if needed) before a client-side sensitive action. */
export const ensureRecent2fa = (purpose?: "export") => api<{ fresh: boolean }>("/api/auth/mfa/stepup", { body: purpose ? { purpose } : {} });

async function rawApi<T>(path: string, init: { method?: string; body?: unknown; form?: FormData }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? (init.body || init.form ? "POST" : "GET"),
      headers: { ...(await authHeader()), ...(init.body ? { "content-type": "application/json" } : {}) },
      body: init.form ?? (init.body ? JSON.stringify(init.body) : undefined),
    });
  } catch {
    throw new ClientApiError("NETWORK", "You appear to be offline");
  }
  let json: ApiResult<T>;
  try {
    json = await res.json();
  } catch {
    throw new ClientApiError("INTERNAL", `Unexpected response (${res.status})`);
  }
  if (!json.ok) {
    const details = json.error.details as { retryAfter?: number; stepUp?: boolean } | undefined;
    throw new ClientApiError(json.error.code, json.error.message, details?.retryAfter, Boolean(details?.stepUp));
  }
  return json.data;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
