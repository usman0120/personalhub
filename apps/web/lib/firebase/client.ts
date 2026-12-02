"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { browserLocalPersistence, connectAuthEmulator, getAuth, initializeAuth, type Auth } from "firebase/auth";
import {
  connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  getFirestore, type Firestore,
} from "firebase/firestore";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "demo-key",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "demo-personalhub.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "demo-personalhub",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "demo-app",
  // FCM needs the sender id (= project number), which is the second segment of a web appId "1:<n>:web:<h>".
  messagingSenderId: (process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "").split(":")[1] || undefined,
};

export const useEmulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "1";

let app: FirebaseApp | undefined;
let auth: Auth | undefined;
let db: Firestore | undefined;

export function firebaseApp(): FirebaseApp {
  if (!app) app = getApps().length ? getApp() : initializeApp(config);
  return app;
}

export function firebaseAuth(): Auth {
  if (!auth) {
    // initializeAuth without a popupRedirectResolver: Google's gapi helper loads only when the sign-in
    // page asks for a popup (it passes browserPopupRedirectResolver). Persistence is unchanged.
    try {
      auth = initializeAuth(firebaseApp(), { persistence: browserLocalPersistence });
    } catch {
      auth = getAuth(firebaseApp());
    }
    if (useEmulators) connectAuthEmulator(auth, "http://127.0.0.1:9199", { disableWarnings: true });
  }
  return auth;
}

export function firestore(): Firestore {
  if (!db) {
    try {
      db = initializeFirestore(firebaseApp(), {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
        ignoreUndefinedProperties: true,
      });
    } catch {
      db = getFirestore(firebaseApp());
    }
    if (useEmulators) connectFirestoreEmulator(db, "127.0.0.1", 8180);
  }
  return db;
}
