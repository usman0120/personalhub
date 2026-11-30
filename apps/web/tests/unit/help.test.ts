import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HELP_ALIASES, HELP_TOPICS, SETTINGS_HELP } from "@/lib/help/topics";

const DIR = path.join(__dirname, "../../content/help");
const files = readdirSync(DIR).filter((f) => f.endsWith(".md")).map((f) => f.replace(/\.md$/, ""));
const slugs = new Set(HELP_TOPICS.map((t) => t.slug));

describe("Help center content (v1.1 §7)", () => {
  it("every topic has a file and every file a topic", () => {
    expect([...slugs].sort()).toEqual([...files].sort());
  });
  it("aliases, settings links and in-text /help links all point at real topics", () => {
    for (const target of [...Object.values(HELP_ALIASES), ...Object.values(SETTINGS_HELP)]) expect(slugs.has(target), target).toBe(true);
    for (const f of files) {
      const body = readFileSync(path.join(DIR, `${f}.md`), "utf8");
      for (const m of body.matchAll(/\]\(\/help\/([a-z-]+)/g)) expect(slugs.has(m[1]!) || Boolean(HELP_ALIASES[m[1]!]), `${f} → ${m[1]}`).toBe(true);
    }
  });
  it("empty-state help links in the app point at real topics", () => {
    const appDir = path.join(__dirname, "../../app");
    const found: string[] = [];
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".tsx")) for (const m of readFileSync(p, "utf8").matchAll(/help="([a-z-]+)"/g)) found.push(m[1]!);
      }
    };
    walk(appDir);
    expect(found.length).toBeGreaterThan(5);
    for (const h of found) expect(slugs.has(h) || Boolean(HELP_ALIASES[h]), h).toBe(true);
  });
});
