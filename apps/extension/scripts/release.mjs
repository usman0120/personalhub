#!/usr/bin/env node
// Zips dist/ into release/personalhub-extension-<version>.zip and publishes a copy for the hub's
// "Download extension" button (apps/web/public/extension/personalhub-extension.zip).
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";

const root = resolve(fileURLToPath(import.meta.url), "../..");
const dist = join(root, "dist");
const manifest = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8"));
if (!manifest.key) throw new Error("manifest.key missing: the extension ID would not be stable");

const files = {};
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files[relative(dist, p).split("\\").join("/")] = readFileSync(p);
  }
};
walk(dist);
const zip = zipSync(files, { level: 9, mtime: new Date("2026-01-01") });

mkdirSync(join(root, "release"), { recursive: true });
const out = join(root, "release", `personalhub-extension-${manifest.version}.zip`);
writeFileSync(out, zip);
const pub = join(root, "..", "web", "public", "extension");
mkdirSync(pub, { recursive: true });
writeFileSync(join(pub, "personalhub-extension.zip"), zip);
writeFileSync(join(pub, "version.json"), JSON.stringify({ version: manifest.version, hub: manifest.host_permissions?.[0] ?? null }) + "\n");
console.log(`${relative(root, out)} · ${(zip.length / 1024).toFixed(0)} KB · ${Object.keys(files).length} files`);
