import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";


/** Writes manifest.json with host_permissions and externally_connectable set to the hub origin. */
function manifest(HUB_ORIGIN: string, outDir: string): Plugin {
  return {
    name: "personalhub-manifest",
    closeBundle() {
      const tpl = JSON.parse(readFileSync(resolve(__dirname, "manifest.json"), "utf8"));
      tpl.host_permissions = [`${HUB_ORIGIN}/*`];
      tpl.externally_connectable = { matches: [`${HUB_ORIGIN}/*`] };
      mkdirSync(outDir, { recursive: true });
      writeFileSync(resolve(outDir, "manifest.json"), JSON.stringify(tpl, null, 2));
    },
  };
}

/** Production hub by default (one build for every browser); `npm run dev` (development mode) targets localhost. */
export default defineConfig(({ mode }) => {
  const HUB_ORIGIN = (process.env.HUB_ORIGIN ?? (mode === "development" ? "http://localhost:3000" : "https://personalhub-one.vercel.app")).replace(/\/$/, "");
  // EXT_OUT_DIR lets e2e build a localhost copy without touching the release build in dist/.
  const outDir = resolve(__dirname, process.env.EXT_OUT_DIR ?? "dist");
  return {
  root: resolve(__dirname, "src"),
  publicDir: resolve(__dirname, "public"),
  define: { __HUB_ORIGIN__: JSON.stringify(HUB_ORIGIN) },
  build: {
    outDir,
    emptyOutDir: true,
    target: "chrome120",
    modulePreload: false,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, "src/popup.html"),
        options: resolve(__dirname, "src/options.html"),
        background: resolve(__dirname, "src/background.ts"),
      },
      output: { entryFileNames: (c) => (c.name === "background" ? "background.js" : "assets/[name]-[hash].js") },
    },
  },
  plugins: [manifest(HUB_ORIGIN, outDir)],
  };
});
