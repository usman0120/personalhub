import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "X-Frame-Options", value: "DENY" },
];

const nextConfig: NextConfig = {
  transpilePackages: ["@personalhub/shared"],
  poweredByHeader: false,
  // Help topics are read from content/help at request time (pages render per request for the CSP
  // nonce); make sure the files ship with the server functions.
  outputFileTracingIncludes: {
    "/help": ["./content/help/**/*"],
    "/help/[slug]": ["./content/help/**/*"],
  },
  experimental: {
    // Every page is dynamic (the proxy's per-request CSP nonce), and the router doesn't reuse dynamic
    // payloads by default, so each tab switch was a server round trip (Vercel iad1). Pages are client
    // components with no server data, so their payload can be reused for minutes.
    staleTimes: { dynamic: 300, static: 300 },
  },
  serverExternalPackages: ["firebase-admin"],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  // Browsers request /favicon.ico regardless of <link rel="icon">; serve the app icon instead of a 404.
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/icons/192.png" }];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default withSerwist(nextConfig);
