"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { User } from "firebase/auth";
import {
  DEFAULT_SETTINGS, SEED_RULES, SettingsSchema, type Settings, type UserDoc,
} from "@personalhub/shared";
import { authReady, fsReady } from "@/lib/firebase/lazy";
import { ClientApiError, api } from "@/lib/api/client";
import { fromFs, toFs } from "@/lib/data/store";
import { purge, setUid, stores, tagStore, type TagDoc } from "@/lib/data/repos";
import { deleteConversation } from "@/lib/data/repos";

/**
 * "cached": a device that was verified before shows its cached data at once, while the Firebase SDK
 * loads and the session is re-checked in the background (v1.1.1). The shell treats it like "ready".
 */
type Status = "loading" | "cached" | "signedOut" | "rejected" | "mfa" | "ready";

export interface SecurityState {
  enabled: boolean;
  recoveryRemaining: number;
  reenrolRequired: boolean;
}
interface MeResponse {
  uid: string;
  session: { id: string; mfa: boolean; lastMfaAt: number | null } | null;
  mfa: SecurityState;
}

interface HubContext {
  status: Status;
  user: User | null;
  profile: UserDoc | null;
  settings: Settings;
  rejectedMessage: string | null;
  /** 2FA state from /api/me (null until loaded). */
  security: SecurityState | null;
  refreshSecurity: () => Promise<void>;
  /** Second step of sign-in when status is "mfa". */
  completeMfa: (input: { code?: string; recoveryCode?: string }) => Promise<void>;
  signOutNow: () => Promise<void>;
}

const Ctx = createContext<HubContext | null>(null);
const OWNER_OK_KEY = "ph-owner-ok";
const SID_KEY = "ph-sid";
const PROFILE_KEY = (uid: string) => `ph-profile:${uid}`;
const SECURITY_KEY = (uid: string) => `ph-security:${uid}`;

const ls = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* storage full or blocked: the cache is an optimisation only */
    }
  },
  del: (k: string) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

/** /api/me, retrying rate limits (a burst of requests is not a reason to sign the owner out). */
async function meWithRetry(attempts = 3): Promise<MeResponse> {
  for (let i = 1; ; i++) {
    try {
      return await api<MeResponse>("/api/me");
    } catch (e) {
      if (!(e instanceof ClientApiError && e.code === "RATE_LIMITED") || i >= attempts) throw e;
      await new Promise((r) => setTimeout(r, Math.min(5, e.retryAfter ?? 2) * 1000));
    }
  }
}

/**
 * Maps an /api/me failure to the message shown on sign-in, or null to keep going: offline, or still
 * rate-limited after retries (transient; the next request re-checks the session anyway).
 */
export function ownerRejection(e: unknown, emailVerified: boolean): string | null {
  if (e instanceof ClientApiError && (e.code === "NETWORK" || e.code === "RATE_LIMITED")) return null;
  if (e instanceof ClientApiError && (e.code === "FORBIDDEN" || e.code === "UNAUTHENTICATED")) {
    if (!emailVerified) return "Verify your email address first, then sign in again.";
    return e.code === "FORBIDDEN" ? "This PersonalHub belongs to someone else." : "Your session could not be verified. Sign in again.";
  }
  return `Could not verify your account: ${(e as Error).message}`;
}

async function seedUser(user: User) {
  const { sdk, db } = await fsReady();
  const { doc, getDoc, serverTimestamp, setDoc, writeBatch } = sdk;
  const userRef = doc(db, "users", user.uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) return;
  await setDoc(userRef, {
    email: user.email,
    displayName: user.displayName ?? user.email?.split("@")[0] ?? "Owner",
    ...(user.photoURL ? { photoURL: user.photoURL } : {}),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Karachi",
    settings: toFs(DEFAULT_SETTINGS),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  const batch = writeBatch(db);
  for (const { id, ...rule } of SEED_RULES) {
    batch.set(doc(db, "users", user.uid, "rules", id), { ...rule, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  }
  await batch.commit();
}

/** Client-side maintenance on app open: purge trash > 30 days, keep 50 latest conversations. */
function maintenance() {
  const cutoff = Date.now() - 30 * 86_400_000;
  for (const name of ["items", "projects", "tasks", "accounts"] as const) {
    for (const d of stores[name].all()) {
      if (d.isDeleted && d.deletedAt && d.deletedAt < cutoff) void purge(name, d.id).catch(() => {});
    }
  }
  const convs = [...stores.conversations.all()].sort((a, b) => b.updatedAt - a.updatedAt);
  for (const c of convs.slice(50)) void deleteConversation(c.id).catch(() => {});
}

const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export function HubProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserDoc | null>(null);
  const [rejectedMessage, setRejected] = useState<string | null>(null);
  const [security, setSecurity] = useState<SecurityState | null>(null);

  const bootRef = useRef<((u: User | null) => Promise<void>) | null>(null);

  useEffect(() => {
    let cleanup: Array<() => void> = [];
    let gen = 0;
    let disposed = false;
    let unsubAuth: (() => void) | null = null;

    // 1) Instant start from this device's cache (no Firebase SDK needed): a uid that passed the owner
    //    check before shows its cached profile and data immediately.
    const hint = ls.get(OWNER_OK_KEY);
    if (hint) {
      setUid(hint);
      const cachedProfile = ls.get(PROFILE_KEY(hint));
      if (cachedProfile) {
        try {
          setProfile(JSON.parse(cachedProfile) as UserDoc);
        } catch {
          /* ignore a corrupt cache */
        }
      }
      // Only what the main screens render; search vectors and chats load with live sync.
      const cachedSecurity = ls.get(SECURITY_KEY(hint));
      if (cachedSecurity) {
        try {
          setSecurity(JSON.parse(cachedSecurity) as SecurityState);
        } catch {
          /* ignore */
        }
      }
      for (const store of [stores.items, stores.projects, stores.tasks, stores.accounts, stores.rules]) void store.loadCache(hint);
      setStatus("cached");
    }

    const stop = () => {
      cleanup.forEach((f) => f());
      cleanup = [];
      Object.values(stores).forEach((s) => s.stop());
    };
    const forget = () => {
      ls.del(OWNER_OK_KEY);
      ls.del(SID_KEY);
    };
    const reject = async (message: string) => {
      gen++;
      stop();
      forget();
      setRejected(message);
      setStatus("rejected");
      const { sdk, auth } = await authReady();
      await sdk.signOut(auth);
    };

    const boot = async (u: User | null) => {
      const my = ++gen;
      const stale = () => my !== gen;
      stop();
      if (!u) {
        if (hint) forget();
        setUid(null);
        setUser(null);
        setProfile(null);
        setSecurity(null);
        setStatus((s) => (s === "rejected" ? s : "signedOut"));
        return;
      }
      const { sdk: authSdk, auth } = await authReady();

      // v1.1 §2: data needs a hub session (custom-token claim `sid`). A first-factor sign-in asks the
      // server for one: issued directly before 2FA is enrolled, otherwise after the authenticator code.
      // Offline with an expired token, getIdTokenResult() can't refresh: a device that passed the owner
      // check before keeps working from its cache with the last known session (it re-checks online).
      let sid: string | null = null;
      try {
        const claims = (await u.getIdTokenResult()).claims;
        sid = typeof claims.sid === "string" ? claims.sid : null;
      } catch {
        if (!(ls.get(OWNER_OK_KEY) === u.uid && ls.get(SID_KEY))) {
          if (!stale()) await reject("You are offline. Connect to the internet to finish signing in.");
          return;
        }
        sid = ls.get(SID_KEY);
      }
      if (stale()) return;
      if (!sid) {
        setStatus("loading");
        try {
          const r = await api<{ customToken?: string; mfaRequired?: boolean; active?: boolean }>("/api/auth/session", { body: {} });
          if (stale()) return;
          if (r.customToken) {
            await authSdk.signInWithCustomToken(auth, r.customToken);
            return void boot(auth.currentUser);
          }
          setUser(u);
          setStatus("mfa");
        } catch (e) {
          if (!stale()) await reject(ownerRejection(e, u.emailVerified) ?? "You are offline. Connect to the internet to finish signing in.");
        }
        return;
      }

      // Owner check (server allow-list) + session check. A previous successful check for this uid lets
      // the app render straight from the cache while /api/me runs in the background (§8.1).
      const check = (offline() ? Promise.reject(new ClientApiError("NETWORK", "offline")) : meWithRetry()).then(
        (me) => {
          setSecurity(me.mfa);
          ls.set(SECURITY_KEY(u.uid), JSON.stringify(me.mfa));
          if (!me.session) return "This device was signed out. Sign in again.";
          ls.set(OWNER_OK_KEY, u.uid);
          ls.set(SID_KEY, sid!);
          return null;
        },
        (e: unknown) => ownerRejection(e, u.emailVerified),
      );
      const trusted = ls.get(OWNER_OK_KEY) === u.uid;
      if (trusted) {
        void check.then((msg) => {
          if (msg && !stale()) void reject(msg);
        });
      } else {
        const msg = await check;
        if (stale()) return;
        if (msg) return void reject(msg);
      }
      setUid(u.uid);
      setUser(u);
      if (!trusted) {
        try {
          await seedUser(u);
        } catch {
          /* offline first run: seeding retried next time */
        }
        if (stale()) return;
      }
      const { sdk, db } = await fsReady();
      if (stale()) return;
      const { collection, doc, onSnapshot } = sdk;
      // Revoked from another device (Settings > Security): leave right away instead of on the next request.
      cleanup.push(
        onSnapshot(doc(db, "sessions", sid), (snap) => {
          if (snap.exists() && snap.data().revoked === true) void reject("This device was signed out from another device.");
        }, () => {}),
      );
      cleanup.push(
        onSnapshot(doc(db, "users", u.uid), (snap) => {
          if (snap.exists()) {
            const p = fromFs<UserDoc>(snap.data({ serverTimestamps: "estimate" }));
            setProfile(p);
            ls.set(PROFILE_KEY(u.uid), JSON.stringify(p));
          }
          setStatus("ready");
        }, () => setStatus("ready")),
      );
      cleanup.push(
        onSnapshot(collection(db, "users", u.uid, "tags"), (snap) => {
          for (const ch of snap.docChanges()) {
            if (ch.type === "removed") tagStore.localRemove(ch.doc.id);
            else {
              const d = fromFs<Omit<TagDoc, "id" | "slug">>(ch.doc.data({ serverTimestamps: "estimate" }));
              tagStore.local(ch.doc.id, { ...d, slug: ch.doc.id });
            }
          }
          tagStore.loaded = true;
        }),
      );
      for (const [name, store] of Object.entries(stores)) void store.start(u.uid, `users/${u.uid}/${name}`);
      const t = setTimeout(maintenance, 8000);
      cleanup.push(() => clearTimeout(t));
      setStatus((s) => (s === "loading" || s === "signedOut" ? "loading" : s));
    };
    bootRef.current = boot;

    // 2) Load Firebase Auth after the first paint and verify the session. Note: signInWithCustomToken
    //    for the same uid does not re-fire the listener, so boot() is also called directly after it.
    void authReady().then(({ sdk, auth }) => {
      if (disposed) return;
      unsubAuth = sdk.onAuthStateChanged(auth, (u: User | null) => void boot(u));
    });
    return () => {
      disposed = true;
      gen++;
      unsubAuth?.();
      stop();
    };
  }, []);

  const completeMfa = useCallback(async (input: { code?: string; recoveryCode?: string }) => {
    const r = await api<{ customToken: string; reenrol: boolean }>("/api/auth/mfa/verify", { body: input });
    const { sdk, auth } = await authReady();
    await sdk.signInWithCustomToken(auth, r.customToken);
    await bootRef.current?.(auth.currentUser);
  }, []);

  const settings = useMemo<Settings>(() => {
    const raw = profile?.settings;
    if (!raw) return DEFAULT_SETTINGS;
    const merged = { ...DEFAULT_SETTINGS, ...raw, ai: { ...DEFAULT_SETTINGS.ai, ...raw.ai } };
    const parsed = SettingsSchema.safeParse(merged);
    return parsed.success ? parsed.data : (merged as Settings);
  }, [profile]);

  const value: HubContext = {
    status,
    user,
    profile,
    settings,
    rejectedMessage,
    security,
    refreshSecurity: async () => {
      const mfa = (await api<MeResponse>("/api/me")).mfa;
      setSecurity(mfa);
      if (user) ls.set(SECURITY_KEY(user.uid), JSON.stringify(mfa));
    },
    completeMfa,
    signOutNow: async () => {
      setRejected(null);
      // End this device's hub session on the server too (best effort).
      const sid = user ? (await user.getIdTokenResult().catch(() => null))?.claims.sid : null;
      if (typeof sid === "string") await api("/api/auth/sessions", { body: { sid } }).catch(() => {});
      if (user) {
        await Promise.all(Object.values(stores).map((s) => s.clear(user.uid)));
        ls.del(PROFILE_KEY(user.uid));
        ls.del(SECURITY_KEY(user.uid));
      }
      ls.del(OWNER_OK_KEY);
      ls.del(SID_KEY);
      const { sdk, auth } = await authReady();
      await sdk.signOut(auth);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useHub(): HubContext {
  const c = useContext(Ctx);
  if (!c) throw new Error("useHub outside HubProvider");
  return c;
}

export const useSettings = () => useHub().settings;
