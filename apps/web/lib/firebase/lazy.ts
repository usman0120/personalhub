"use client";

/**
 * Lazy access to the Firebase SDK (v1.1.1 performance). The SDK is ~640 KB and dominated mobile
 * startup, so nothing on the critical path imports `firebase/*` statically: the shell and cached data
 * render first, and these loaders fetch the SDK in a separate chunk on first use.
 *
 * Rule: modules reachable from the app layout must use these loaders (or `import type`) only.
 */
import type { Auth } from "firebase/auth";
import type { Firestore } from "firebase/firestore";

export type FirestoreSdk = typeof import("firebase/firestore");
export type AuthSdk = typeof import("firebase/auth");

type FsBundle = { sdk: FirestoreSdk; db: Firestore };
type AuthBundle = { sdk: AuthSdk; auth: Auth };

let fsPromise: Promise<FsBundle> | null = null;
let fsLoaded: FsBundle | null = null;
let authPromise: Promise<AuthBundle> | null = null;
let authLoaded: AuthBundle | null = null;
const fsWaiters = new Set<(b: FsBundle) => void>();

/** Loads Firestore (SDK + configured instance with the persistent cache). */
export function fsReady(): Promise<FsBundle> {
  fsPromise ??= Promise.all([import("firebase/firestore"), import("./client")]).then(([sdk, client]) => {
    fsLoaded = { sdk, db: client.firestore() };
    for (const w of fsWaiters) w(fsLoaded);
    fsWaiters.clear();
    return fsLoaded;
  });
  return fsPromise;
}

/** Loads Firebase Auth (SDK + configured instance). */
export function authReady(): Promise<AuthBundle> {
  authPromise ??= Promise.all([import("firebase/auth"), import("./client")]).then(([sdk, client]) => {
    authLoaded = { sdk, auth: client.firebaseAuth() };
    return authLoaded;
  });
  return authPromise;
}

/** The loaded Firestore bundle, or null when it hasn't loaded yet (no network work is triggered). */
export const fsIfLoaded = (): FsBundle | null => fsLoaded;
/** The loaded Auth bundle, or null. */
export const authIfLoaded = (): AuthBundle | null => authLoaded;

/** Calls `fn` once Firestore has loaded (immediately if it already has). */
export function onFsLoaded(fn: (b: FsBundle) => void) {
  if (fsLoaded) fn(fsLoaded);
  else fsWaiters.add(fn);
}

/** Firestore-style auto id (20 chars), generated locally so ids never wait for the SDK. */
export function autoId(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(40));
  let id = "";
  for (let i = 0; i < bytes.length && id.length < 20; i++) if (bytes[i]! < 248) id += chars[bytes[i]! % 62];
  return id.length === 20 ? id : autoId();
}
