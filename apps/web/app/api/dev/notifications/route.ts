import { NextResponse } from "next/server";
import { devNotifications } from "@/lib/server/notify";

export const runtime = "nodejs";

/** Development/e2e only: pushes recorded by the log driver (emulators). 404 in production. */
export function GET() {
  if (process.env.NODE_ENV === "production") return new NextResponse(null, { status: 404 });
  return NextResponse.json({ ok: true, data: devNotifications() });
}
