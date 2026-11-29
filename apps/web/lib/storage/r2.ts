import "server-only";
import { createHash, createHmac } from "node:crypto";

/** Env value with surrounding quotes/whitespace removed (values pasted into Vercel often carry them). */
const env = (name: string) => process.env[name]?.trim().replace(/^(['"])([\s\S]*)\1$/, "$2").trim() || undefined;
const R2_VARS = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"] as const;

/** Storage adapter. `none` stores no binaries; `r2` presigns S3-compatible URLs (SigV4, no SDK). */
export const storageDriver = () => (env("STORAGE_DRIVER")?.toLowerCase() === "r2" ? "r2" : "none");

export function r2Configured(): boolean {
  return R2_VARS.every((v) => env(v));
}

/** For /api/health: which part is missing, never the values. */
export function storageStatus(): string {
  if (storageDriver() !== "r2") return process.env.STORAGE_DRIVER ? `STORAGE_DRIVER is "${env("STORAGE_DRIVER")?.slice(0, 10)}", expected r2` : "STORAGE_DRIVER not set";
  const missing = R2_VARS.filter((v) => !env(v));
  return missing.length ? `missing ${missing.join(", ")}` : "r2 ok";
}

const hmac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data).digest();
const sha = (data: string) => createHash("sha256").update(data).digest("hex");
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * R2's S3 endpoint. `R2_ENDPOINT` (e.g. http://localhost:3000/api/dev/r2) overrides it for local
 * development and e2e only; it is ignored in production builds.
 */
function endpoint(): { origin: string; host: string } {
  const dev = process.env.NODE_ENV !== "production" ? process.env.R2_ENDPOINT : undefined;
  if (dev) {
    const u = new URL(dev);
    return { origin: dev.replace(/\/$/, ""), host: u.host };
  }
  const host = `${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`;
  return { origin: `https://${host}`, host };
}

export function presign(method: "GET" | "PUT" | "DELETE" | "HEAD", key: string, expiresSec: number, now = new Date()): string {
  const { origin, host } = endpoint();
  const region = "auto";
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const scope = `${date}/${region}/s3/aws4_request`;
  const path = `/${env("R2_BUCKET")}/${key.split("/").map(enc).join("/")}`;
  const query: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${env("R2_ACCESS_KEY_ID")}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expiresSec),
    "X-Amz-SignedHeaders": "host",
  };
  const qs = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(query[k]!)}`).join("&");
  const canonical = [method, path, qs, `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha(canonical)].join("\n");
  const kDate = hmac(`AWS4${env("R2_SECRET_ACCESS_KEY")}`, date);
  const kSigning = hmac(hmac(hmac(kDate, region), "s3"), "aws4_request");
  const signature = createHmac("sha256", kSigning).update(toSign).digest("hex");
  return `${origin}${path}?${qs}&X-Amz-Signature=${signature}`;
}

/** Object size via HEAD, or null when it doesn't exist. */
export async function headObject(key: string): Promise<number | null> {
  const res = await fetch(presign("HEAD", key, 60), { method: "HEAD" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 HEAD failed (${res.status})`);
  return Number(res.headers.get("content-length") ?? 0);
}

export async function deleteObject(key: string): Promise<void> {
  const res = await fetch(presign("DELETE", key, 60), { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE failed (${res.status})`);
}
