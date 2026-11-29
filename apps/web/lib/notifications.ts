"use client";

import { api } from "@/lib/api/client";
import { firebaseApp } from "@/lib/firebase/client";

export type PushSupport = "ok" | "unsupported" | "no-key" | "needs-install" | "denied";

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent);
const standalone = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** Whether this browser can receive web push right now (§4.1). */
export function pushSupport(): PushSupport {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("Notification" in window) || !("PushManager" in window)) {
    return isIos() && !standalone() ? "needs-install" : "unsupported";
  }
  if (!process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY) return "no-key";
  if (Notification.permission === "denied") return "denied";
  return "ok";
}

export function deviceLabel(): { name: string; platform: string } {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Device";
  return { name: `${browser} · ${os}${standalone() ? " (app)" : ""}`, platform: os };
}

/**
 * Asks for permission (only after the user's click), gets an FCM token bound to the existing Serwist
 * service worker and registers it with the server.
 */
export async function enablePushOnThisDevice(): Promise<string> {
  const support = pushSupport();
  if (support !== "ok") throw new Error(support === "needs-install" ? "On iPhone, add PersonalHub to the Home Screen first" : support === "no-key" ? "Push isn't configured on the server (VAPID key)" : support === "denied" ? "Notifications are blocked for this site in the browser settings" : "This browser can't receive notifications");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Permission was not granted");
  const registration = await navigator.serviceWorker.ready;
  const { getMessaging, getToken } = await import("firebase/messaging");
  const token = await getToken(getMessaging(firebaseApp()), { vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY, serviceWorkerRegistration: registration });
  const { id } = await api<{ id: string }>("/api/notifications/devices", { body: { token, ...deviceLabel() } });
  try {
    localStorage.setItem("ph-device-id", id);
  } catch {
    /* private mode */
  }
  return id;
}

export const thisDeviceId = () => {
  try {
    return localStorage.getItem("ph-device-id");
  } catch {
    return null;
  }
};
