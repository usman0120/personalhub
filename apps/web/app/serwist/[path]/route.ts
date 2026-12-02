import { createSerwistRoute } from "@serwist/turbopack";

// Serves the compiled service worker at /serwist/sw.js (with Service-Worker-Allowed: /).
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  swSrc: "app/sw.ts",
  useNativeEsbuild: true,
  // v1.1.1 offline: the main screens (they render from the device cache) and the offline fallback are
  // precached on install, so an installed app opens offline even for screens not visited yet. The
  // revision follows the deployment, so each deploy refreshes them.
  additionalPrecacheEntries: ["/share", "/offline", "/", "/inbox", "/library", "/tasks", "/projects"].map((url) => ({
    url,
    revision: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.VERCEL_DEPLOYMENT_ID ?? "dev",
  })),
});
