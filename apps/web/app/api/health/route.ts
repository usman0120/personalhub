import pkg from "../../../package.json";
import { NextResponse } from "next/server";
import { adminStatus } from "@/lib/firebase/admin";
import { ownerEmails } from "@/lib/api/server";
import { storageStatus } from "@/lib/storage/r2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ ok: true, version: pkg.version, time: new Date().toISOString(),
    // Booleans/counts only: enough to spot a misconfigured deploy without exposing values.
    config: {
      admin: adminStatus(),
      owners: ownerEmails().length,
      storage: storageStatus(),
      push: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ? "ok" : "NEXT_PUBLIC_FIREBASE_VAPID_KEY not set",
      cron: process.env.CRON_SECRET ? "ok" : "CRON_SECRET not set",
    } });
}
