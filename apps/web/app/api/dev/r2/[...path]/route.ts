import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";

/**
 * Development/e2e stand-in for R2's S3 API, used only when R2_ENDPOINT points here and the build is
 * not production. Objects live in memory. It checks that a presigned URL is present and unexpired,
 * but not the signature itself (the real presigner is unit-tested).
 */
const enabled = () => process.env.NODE_ENV !== "production" && Boolean(process.env.R2_ENDPOINT);
const store: Map<string, { body: Uint8Array; type: string }> =
  ((globalThis as { __fakeR2?: Map<string, { body: Uint8Array; type: string }> }).__fakeR2 ??= new Map());

function check(req: NextRequest, path: string[]) {
  if (!enabled()) return { error: new NextResponse(null, { status: 404 }) };
  const q = req.nextUrl.searchParams;
  const date = q.get("X-Amz-Date") ?? "";
  const expires = Number(q.get("X-Amz-Expires") ?? 0);
  const signedAt = Date.parse(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${date.slice(9, 11)}:${date.slice(11, 13)}:${date.slice(13, 15)}Z`);
  if (!q.get("X-Amz-Signature") || !signedAt || Date.now() > signedAt + expires * 1000) {
    return { error: new NextResponse("AccessDenied", { status: 403 }) };
  }
  return { key: path.join("/") };
}

type Ctx = { params: Promise<{ path: string[] }> };

export async function PUT(req: NextRequest, { params }: Ctx) {
  const c = check(req, (await params).path);
  if (c.error) return c.error;
  store.set(c.key!, { body: new Uint8Array(await req.arrayBuffer()), type: req.headers.get("content-type") ?? "application/octet-stream" });
  return new NextResponse(null, { status: 200, headers: { ETag: '"dev"' } });
}

export async function GET(req: NextRequest, { params }: Ctx) {
  const c = check(req, (await params).path);
  if (c.error) return c.error;
  const o = store.get(c.key!);
  if (!o) return new NextResponse("NoSuchKey", { status: 404 });
  return new NextResponse(Buffer.from(o.body), { headers: { "content-type": o.type, "content-length": String(o.body.byteLength) } });
}

export async function HEAD(req: NextRequest, { params }: Ctx) {
  const c = check(req, (await params).path);
  if (c.error) return c.error;
  const o = store.get(c.key!);
  return new NextResponse(null, { status: o ? 200 : 404, headers: o ? { "content-length": String(o.body.byteLength), "content-type": o.type } : {} });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const c = check(req, (await params).path);
  if (c.error) return c.error;
  store.delete(c.key!);
  return new NextResponse(null, { status: 204 });
}
