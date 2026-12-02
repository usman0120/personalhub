/// <reference lib="webworker" />
import { createStore, set } from "idb-keyval";
import {
  NetworkFirst, NetworkOnly, Serwist, StaleWhileRevalidate, type PrecacheEntry, type SerwistGlobalConfig,
} from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}
declare const self: ServiceWorkerGlobalScope;

const shareStore = createStore("personalhub-share", "queue");

// Web Share Target: store the payload in IndexedDB, then hand off to /share.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "POST" || url.pathname !== "/share-target") return;
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const payload = {
          id: crypto.randomUUID(),
          receivedAt: Date.now(),
          title: String(form.get("title") ?? ""),
          text: String(form.get("text") ?? ""),
          url: String(form.get("url") ?? ""),
          files: form.getAll("files").filter((f): f is File => f instanceof File).slice(0, 5),
        };
        await set(payload.id, payload, shareStore);
        return Response.redirect(`/share?id=${payload.id}`, 303);
      } catch {
        return Response.redirect("/share", 303);
      }
    })(),
  );
});

// v1.1 §4: FCM delivers data-only web pushes; render them here (no Firebase SDK in the worker).
self.addEventListener("push", (event) => {
  let d: { title?: string; body?: string; link?: string; tag?: string } = {};
  try {
    const raw = event.data?.json() as { data?: typeof d } & typeof d;
    d = raw?.data ?? raw ?? {};
  } catch {
    d = { body: event.data?.text() };
  }
  event.waitUntil(
    self.registration.showNotification(d.title || "PersonalHub", {
      body: d.body ?? "",
      icon: "/icons/192.png",
      badge: "/icons/192.png",
      tag: d.tag || undefined,
      data: { link: d.link || "/" },
    }),
  );
});

// Clicking opens the exact screen, reusing an open window when there is one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = new URL((event.notification.data?.link as string) || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const win = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (win) {
        await win.focus();
        return void (await win.navigate(link).catch(() => self.clients.openWindow(link)));
      }
      await self.clients.openWindow(link);
    })(),
  );
});

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  // Offline and not cached: show /offline (precached) instead of the browser's error page.
  fallbacks: {
    entries: [{ url: "/offline", matcher: ({ request }) => request.destination === "document" }],
  },
  runtimeCaching: [
    { matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/api/"), handler: new NetworkOnly() },
    { matcher: ({ request }) => request.mode === "navigate", handler: new NetworkFirst({ cacheName: "pages", networkTimeoutSeconds: 4 }) },
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")),
      handler: new StaleWhileRevalidate({ cacheName: "static" }),
    },
    {
      matcher: ({ request, sameOrigin }) => sameOrigin && (request.headers.get("RSC") === "1" || request.destination === "script" || request.destination === "style"),
      handler: new StaleWhileRevalidate({ cacheName: "assets" }),
    },
  ],
});

serwist.addEventListeners();
