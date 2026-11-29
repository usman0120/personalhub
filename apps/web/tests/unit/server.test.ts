import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { SEED_AREAS, type Settings } from "@personalhub/shared";
import { decryptSecret, encryptSecret, needsRotation } from "@/lib/crypto/keys";
import { isBlockedIp, SsrfError, vetUrl } from "@/lib/unfurl/safeFetch";
import { parseMetadata } from "@/lib/unfurl/parse";
import { parseActions } from "@/lib/ai/actions";
import { extractJson } from "@/lib/ai/providers";
import { presign } from "@/lib/storage/r2";

beforeAll(() => {
  process.env.KEY_ENCRYPTION_SECRET = randomBytes(32).toString("base64");
  process.env.KEY_ENCRYPTION_VERSION = "1";
});

describe("crypto (AES-256-GCM)", () => {
  it("round-trips and uses a fresh IV", () => {
    const a = encryptSecret("sk-my-secret-key");
    const b = encryptSecret("sk-my-secret-key");
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toContain("secret");
    expect(decryptSecret(a)).toBe("sk-my-secret-key");
    expect(needsRotation(a)).toBe(false);
  });
  it("detects tampering with ciphertext or auth tag", () => {
    const e = encryptSecret("hello world");
    const flipped = Buffer.from(e.ciphertext, "base64");
    flipped[0]! ^= 0xff;
    expect(() => decryptSecret({ ...e, ciphertext: flipped.toString("base64") })).toThrow();
    const tag = Buffer.from(e.authTag, "base64");
    tag[0]! ^= 0xff;
    expect(() => decryptSecret({ ...e, authTag: tag.toString("base64") })).toThrow();
  });
  it("supports versioned keys for rotation", () => {
    process.env.KEY_ENCRYPTION_SECRET_V0 = process.env.KEY_ENCRYPTION_SECRET;
    const old = encryptSecret("rotate me", 0);
    expect(needsRotation(old)).toBe(true);
    expect(decryptSecret(old)).toBe("rotate me");
  });
});

describe("SSRF guard", () => {
  it.each(["10.0.0.1", "172.16.5.4", "192.168.1.1", "127.0.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1"])(
    "blocks %s",
    (ip) => expect(isBlockedIp(ip)).toBe(true),
  );
  it.each(["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"])("allows %s", (ip) => expect(isBlockedIp(ip)).toBe(false));

  it("rejects bad schemes, ports, credentials and private hosts", async () => {
    await expect(vetUrl("ftp://example.com")).rejects.toBeInstanceOf(SsrfError);
    await expect(vetUrl("http://example.com:8080/")).rejects.toBeInstanceOf(SsrfError);
    await expect(vetUrl("http://user:pw@example.com/")).rejects.toBeInstanceOf(SsrfError);
    await expect(vetUrl("http://localhost/")).rejects.toBeInstanceOf(SsrfError);
    await expect(vetUrl("http://127.0.0.1/")).rejects.toBeInstanceOf(SsrfError);
    await expect(vetUrl("http://169.254.169.254/latest/meta-data")).rejects.toBeInstanceOf(SsrfError);
    await expect(vetUrl("http://[::1]/")).rejects.toBeInstanceOf(SsrfError);
    await expect(vetUrl("http://example.com/", { requireHttps: true })).rejects.toBeInstanceOf(SsrfError);
    await expect(vetUrl("not a url")).rejects.toBeInstanceOf(SsrfError);
  });
});

describe("metadata parser", () => {
  const html = `<html><head>
    <title>Fallback &amp; title</title>
    <meta property="og:title" content="Free for Developers">
    <meta name="description" content="Lists of free tiers">
    <meta property="og:site_name" content="free-for.dev">
    <meta property="og:image" content="/og.png">
    <link rel="icon" href="/favicon.svg">
    <link rel="canonical" href="https://free-for.dev/">
    <script type="application/ld+json">{"name":"LD name","description":"LD desc"}</script>
  </head></html>`;
  it("prefers OpenGraph, resolves relative URLs", () => {
    const r = parseMetadata(html, "https://free-for.dev/x");
    expect(r).toMatchObject({
      title: "Free for Developers", description: "Lists of free tiers", siteName: "free-for.dev",
      imageUrl: "https://free-for.dev/og.png", faviconUrl: "https://free-for.dev/favicon.svg", canonicalUrl: "https://free-for.dev/", status: "ok",
    });
  });
  it("falls back to <title> / JSON-LD and reports partial/failed", () => {
    expect(parseMetadata("<title>Only title</title>", "https://a.com").status).toBe("partial");
    expect(parseMetadata(`<script type="application/ld+json">{"name":"N","description":"D"}</script>`, "https://a.com")).toMatchObject({ title: "N", description: "D" });
    expect(parseMetadata("<p>nothing</p>", "https://a.com").status).toBe("failed");
  });
  it("ignores javascript: icons", () => {
    expect(parseMetadata(`<link rel="icon" href="javascript:alert(1)"><title>x</title>`, "https://a.com").faviconUrl).toBe("https://a.com/favicon.ico");
  });
});

describe("assistant action parsing", () => {
  const settings = { areas: SEED_AREAS } as Pick<Settings, "areas">;
  it("splits text and validated actions, drops unknown areas and invalid payloads", () => {
    const reply = 'Here you go.\n```actions\n[{"type":"create_item","payload":{"title":"free-for.dev","url":"https://free-for.dev","areaId":"dev-resources"}},{"type":"create_task","payload":{"title":"Read it","due":"2026-11-20"}},{"type":"create_item","payload":{"title":"X","areaId":"nope"}},{"type":"delete_everything","payload":{}},{"type":"create_project","payload":{}}]\n```';
    const { text, actions } = parseActions(reply, settings);
    expect(text).toBe("Here you go.");
    expect(actions.map((a) => a.type)).toEqual(["create_item", "create_task", "create_item"]);
    expect(actions[0]!.payload.areaId).toBe("dev-resources");
    expect(actions[2]!.payload.areaId).toBeUndefined();
  });
  it("handles replies without actions or with broken JSON", () => {
    expect(parseActions("Just text", settings)).toEqual({ text: "Just text", actions: [] });
    expect(parseActions("T\n```actions\n[broken", settings).actions).toEqual([]);
  });
  it("extractJson tolerates fences and prose", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Sure! {"a":2} hope that helps')).toEqual({ a: 2 });
    expect(() => extractJson("no json")).toThrow();
  });
});

describe("R2 presigning", () => {
  it("produces a SigV4 query-signed URL scoped to the bucket", () => {
    Object.assign(process.env, { R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "AKID", R2_SECRET_ACCESS_KEY: "secret", R2_BUCKET: "hub" });
    const url = new URL(presign("PUT", "u/uid1/item/a b.webp", 300, new Date("2026-11-19T00:00:00Z")));
    expect(url.host).toBe("acc.r2.cloudflarestorage.com");
    expect(url.pathname).toBe("/hub/u/uid1/item/a%20b.webp");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-Credential")).toBe("AKID/20261119/auto/s3/aws4_request");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("admin env normalisation", async () => {
  const { normalizePrivateKey, unquote } = await import("@/lib/firebase/admin");
  const b64 = "QUJD".repeat(20); // 80 chars, so the rebuilt PEM wraps at 64
  const body = `-----BEGIN PRIVATE KEY-----\n${b64.slice(0, 64)}\n${b64.slice(64)}\n-----END PRIVATE KEY-----\n`;
  const escaped = body.replace(/\n/g, "\\n");
  it("rebuilds the PEM from literal \\n, real newlines, spaces and pasted quotes", () => {
    expect(escaped).toContain("\\n");
    expect(normalizePrivateKey(escaped)).toBe(body);
    expect(normalizePrivateKey(body)).toBe(body);
    expect(normalizePrivateKey(`"${escaped}"`)).toBe(body);
    expect(normalizePrivateKey(body.trimEnd())).toBe(body);
    expect(normalizePrivateKey(body.replace(/\n/g, " "))).toBe(body);
    expect(normalizePrivateKey(body.replace(/\n/g, "\r\n"))).toBe(body);
    expect(normalizePrivateKey(`-----BEGIN PRIVATE KEY----- ${b64} -----END PRIVATE KEY-----`)).toBe(body);
    expect(normalizePrivateKey("")).toBeUndefined();
  });
  it("strips one pair of wrapping quotes", () => {
    expect(unquote(' "a@b.co" ')).toBe("a@b.co");
    expect(unquote("'x'")).toBe("x");
    expect(unquote('"x')).toBe('"x');
  });
});

describe("AI provider transient errors", () => {
  it("retries a 503 and succeeds; reports 'busy' when it persists", async () => {
    const { gemini } = await import("@/lib/ai/providers");
    const { vi } = await import("vitest");
    const ok = () => new Response("{}", { status: 200 });
    const busy = () => new Response("{}", { status: 503 });
    const f = vi.fn().mockResolvedValueOnce(busy()).mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", f);
    await expect(gemini("g", "k").ping("m")).resolves.toHaveProperty("latencyMs");
    expect(f).toHaveBeenCalledTimes(2);
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => busy()));
    await expect(gemini("g", "k").ping("m")).rejects.toThrow(/busy/);
    vi.unstubAllGlobals();
  }, 15000);
  it("retries a 429 with a short retry-after, not a long one", async () => {
    const { gemini } = await import("@/lib/ai/providers");
    const { vi } = await import("vitest");
    const limited = (s: string) => new Response("{}", { status: 429, headers: { "retry-after": s } });
    const f = vi.fn().mockResolvedValueOnce(limited("1")).mockResolvedValueOnce(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", f);
    await expect(gemini("g", "k").ping("m")).resolves.toHaveProperty("latencyMs");
    expect(f).toHaveBeenCalledTimes(2);
    const g = vi.fn().mockImplementation(async () => limited("30"));
    vi.stubGlobal("fetch", g);
    await expect(gemini("g", "k").ping("m")).rejects.toThrow(/rate limiting/);
    expect(g).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  }, 15000);
});

describe("2FA primitives (v1.1 §2)", () => {
  it("accepts the current TOTP step ±1, rejects wrong codes and replays", async () => {
    const { generateSync } = await import("otplib");
    const { checkTotp, newTotpSecret } = await import("@/lib/server/security");
    const secret = newTotpSecret();
    const now = Math.floor(Date.now() / 1000);
    const step = checkTotp(secret, generateSync({ secret }));
    expect(step).toBeGreaterThan(0);
    expect(checkTotp(secret, generateSync({ secret, epoch: now - 30 }))).not.toBeNull();
    expect(checkTotp(secret, generateSync({ secret, epoch: now - 120 }))).toBeNull();
    expect(checkTotp(secret, "12345")).toBeNull();
    expect(checkTotp(secret, generateSync({ secret }), step!)).toBeNull(); // replay of the same step
  });
  it("recovery codes are unique, readable and hashed case/format-insensitively", async () => {
    const { generateRecoveryCodes, hashRecoveryCode } = await import("@/lib/server/security");
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[a-z2-9]{5}-[a-z2-9]{5}$/);
    expect(hashRecoveryCode(codes[0]!)).toBe(hashRecoveryCode(` ${codes[0]!.toUpperCase().replace("-", " ")} `));
    expect(hashRecoveryCode(codes[0]!)).not.toContain(codes[0]!.slice(0, 5));
  });
  it("device info parses UA and Vercel geo headers, storing only an IP hash", async () => {
    const { deviceInfo } = await import("@/lib/server/security");
    const req = new Request("https://x", {
      headers: {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
        "x-vercel-ip-city": "Lahore", "x-vercel-ip-country": "PK", "x-forwarded-for": "203.0.113.9, 10.0.0.1",
      },
    });
    const d = deviceInfo(req);
    expect(d).toMatchObject({ deviceName: "Chrome · Windows", city: "Lahore", country: "PK" });
    expect(d.ipHash).toHaveLength(32);
    expect(JSON.stringify(d)).not.toContain("203.0.113.9");
  });
});

describe("files: compression decisions and keys (v1.1 §3)", () => {
  it("picks a strategy per type and keeps originals unless ≥10% smaller", async () => {
    const { strategyFor, worthIt, fitWithin } = await import("@personalhub/shared/files");
    expect(strategyFor("image/jpeg")).toBe("photo");
    expect(strategyFor("image/png")).toBe("graphic");
    expect(strategyFor("image/gif")).toBe("asis");
    expect(strategyFor("image/svg+xml")).toBe("asis");
    expect(strategyFor("application/pdf")).toBe("asis");
    expect(worthIt(1000, 900)).toBe(true);
    expect(worthIt(1000, 901)).toBe(false);
    expect(fitWithin(4000, 3000, 2560)).toEqual({ width: 2560, height: 1920 });
    expect(fitWithin(800, 600, 2560)).toEqual({ width: 800, height: 600 });
  });
  it("SSIM is 1 for identical images and drops for blurred text", async () => {
    const { ssim } = await import("@personalhub/shared/files");
    const w = 32, h = 32;
    const sharp = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const v = (i % w) % 4 < 2 ? 0 : 255; // thin vertical "text" strokes
      sharp.set([v, v, v, 255], i * 4);
    }
    expect(ssim(sharp, sharp, w, h)).toBeCloseTo(1, 5);
    const flat = new Uint8ClampedArray(w * h * 4).fill(128);
    for (let i = 3; i < flat.length; i += 4) flat[i] = 255;
    expect(ssim(sharp, flat, w, h)).toBeLessThan(0.5);
  });
  it("object keys are server-chosen and namespaced by uid and month", async () => {
    const { objectKeys } = await import("@/lib/server/files");
    const k = objectKeys("u1", "abc", "image/webp", true, new Date(Date.UTC(2026, 10, 29)));
    expect(k).toEqual({ key: "u/u1/2026/11/abc.webp", thumbKey: "u/u1/2026/11/abc-thumb.webp" });
    expect(objectKeys("u1", "abc", "application/pdf", false, new Date(Date.UTC(2026, 0, 2))).key).toBe("u/u1/2026/01/abc.pdf");
  });
  it("only allows the listed file types, 25 MB max", async () => {
    const { FileUploadInput, fileKindOf } = await import("@personalhub/shared");
    const base = { itemId: "i1", name: "a", bytes: 10, originalBytes: 10, sha256: "a".repeat(64) };
    expect(FileUploadInput.safeParse({ ...base, mime: "application/pdf" }).success).toBe(true);
    expect(FileUploadInput.safeParse({ ...base, mime: "application/x-msdownload" }).success).toBe(false);
    expect(FileUploadInput.safeParse({ ...base, mime: "image/png", bytes: 26 * 1024 * 1024 }).success).toBe(false);
    expect(fileKindOf("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe("document");
    expect(fileKindOf("text/markdown")).toBe("document");
  });
});

describe("extension (v1.1 §5)", () => {
  it("the fixed EXTENSION_ID is derived from manifest.json's key", async () => {
    const { readFileSync } = await import("node:fs");
    const { createHash } = await import("node:crypto");
    const { resolve } = await import("node:path");
    const { EXTENSION_ID } = await import("@personalhub/shared");
    const m = JSON.parse(readFileSync(resolve(__dirname, "../../../extension/manifest.json"), "utf8"));
    const hex = createHash("sha256").update(Buffer.from(m.key, "base64")).digest("hex").slice(0, 32);
    expect([...hex].map((h) => String.fromCharCode(97 + parseInt(h, 16))).join("")).toBe(EXTENSION_ID);
    expect(m.externally_connectable.matches).toEqual(["https://personalhub-one.vercel.app/*"]);
  });
});

describe("storage env tolerance", () => {
  it("accepts quoted/padded/uppercase values and reports what is missing", async () => {
    const { storageDriver, r2Configured, storageStatus } = await import("@/lib/storage/r2");
    const keep = { ...process.env };
    Object.assign(process.env, { STORAGE_DRIVER: ' "R2" ', R2_ACCOUNT_ID: "'acc'", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "", R2_BUCKET: "b" });
    expect(storageDriver()).toBe("r2");
    expect(r2Configured()).toBe(false);
    expect(storageStatus()).toBe("missing R2_SECRET_ACCESS_KEY");
    process.env.STORAGE_DRIVER = "none";
    expect(storageStatus()).toMatch(/expected r2/);
    process.env = keep;
  });
});

describe("Smart capture (v1.1 §6.2)", () => {
  const settings = (over: Record<string, unknown> = {}) => ({
    areas: SEED_AREAS, ai: { autoApply: { enabled: true, fields: ["tags", "areaId", "description", "notes"], minConfidence: 0.75 }, ...over },
  }) as unknown as Settings;
  const item = (over: Record<string, unknown> = {}) => ({
    id: "i1", kind: "link", title: "free-for.dev", note: "My own thoughts.", tags: ["web"], areaId: null, description: null,
    ai: { status: "none" }, rulesApplied: [], ...over,
  }) as never;

  it("writes a labelled AI notes section and replaces it on re-run, keeping the user's text", async () => {
    const { mergeAiNotes } = await import("@personalhub/shared");
    const once = mergeAiNotes("My own thoughts.", ["Point A", "Point B"]);
    expect(once).toBe("My own thoughts.\n\n## AI notes\n- Point A\n- Point B\n");
    const twice = mergeAiNotes(`${once}\n## Later\nmine`, ["Point C"]);
    expect(twice).toBe("My own thoughts.\n\n## AI notes\n- Point C\n## Later\nmine");
    const { stripAiNotes } = await import("@/lib/ai/suggest");
    expect(stripAiNotes(once)).toBe("My own thoughts.");
  });

  it("auto-applies content always, classification only when confident, and records undo values", async () => {
    const { autoApplyPatch } = await import("@/lib/ai/suggest");
    const s = { tags: ["free-tier"], areaId: "dev-resources", description: "Free tiers list", keyPoints: ["A"], confidence: 0.9 };
    const r = autoApplyPatch(item(), s, settings())!;
    expect(r.applied).toEqual(["area", "tags", "description", "notes"]);
    expect(r.undo).toEqual({ areaId: null, tags: ["web"], description: null, note: "My own thoughts." });
    expect(r.patch.tags).toEqual(["web", "free-tier"]);
    const low = autoApplyPatch(item(), { ...s, confidence: 0.3 }, settings())!;
    expect(low.applied).toEqual(["description", "notes"]);
    expect(autoApplyPatch(item(), s, settings({ autoApply: { enabled: false, fields: [], minConfidence: 0.75 } }))).toBeNull();
  });

  it("extracts readable article text and ignores boilerplate", async () => {
    const { extractArticle } = await import("@/lib/ai/content");
    const para = "Free hosting tiers let students deploy real projects without a credit card. ".repeat(8);
    const html = `<html><head><title>Guide</title></head><body><nav>Home About Login</nav><article><h1>Free hosting</h1><p>${para}</p><p>${para}</p></article><footer>© 2026</footer></body></html>`;
    const a = await extractArticle(html, "https://example.com/guide");
    expect(a?.text).toContain("Free hosting tiers let students deploy");
    expect(a?.text).not.toContain("Home About Login");
    expect(await extractArticle("<html><body><p>tiny</p></body></html>", "https://x.test")).toBeNull();
  });

  it("reads text from a PDF", async () => {
    const { pdfText } = await import("@/lib/ai/content");
    const stream = "BT /F1 18 Tf 72 720 Td (Internship deadline 15 December) Tj ET";
    const objs = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ];
    let pdf = "%PDF-1.4\n";
    const offsets: number[] = [];
    objs.forEach((o, i) => {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
    });
    const xref = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
    pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    expect(await pdfText(new TextEncoder().encode(pdf))).toContain("Internship deadline 15 December");
  }, 20000);
});

describe("semantic memory (v1.1 §6.3)", () => {
  it("cosine top-k and reciprocal-rank fusion", async () => {
    const { topK, rrfMerge } = await import("@personalhub/shared");
    const rows = [{ id: "a", vector: [1, 0] }, { id: "b", vector: [0.6, 0.8] }, { id: "c", vector: [0, 1] }];
    expect(topK([1, 0], rows, 2).map((r) => r.id)).toEqual(["a", "b"]);
    expect(topK([1, 0], rows, 3, { exclude: "a", min: 0.5 }).map((r) => r.id)).toEqual(["b"]);
    expect(rrfMerge([["x", "y", "z"], ["y", "w"]], 3)).toEqual(["y", "x", "w"]);
  });
  it("mock embeddings make word-sharing items similar and are unit length", async () => {
    const { mockProvider } = await import("@/lib/ai/providers");
    const { cosine } = await import("@personalhub/shared");
    const { vectors } = await mockProvider().embed!(["free hosting for students", "student free hosting tiers", "pakistan cricket score"], "m", "document");
    expect(Math.hypot(...vectors[0]!)).toBeCloseTo(1, 2);
    expect(cosine(vectors[0]!, vectors[1]!)).toBeGreaterThan(cosine(vectors[0]!, vectors[2]!));
  });
  it("embedding text skips nothing the user wrote but never includes accounts", async () => {
    const { embedText } = await import("@/lib/ai/embed");
    const t = embedText({ title: "T", description: "D", tags: ["x"], note: "Mine\n\n## AI notes\n- k", domain: "a.com", image: undefined } as never);
    expect(t).toContain("Mine");
    expect(t).toContain("## AI notes");
    expect(t).toContain("Tags: x");
  });
});
