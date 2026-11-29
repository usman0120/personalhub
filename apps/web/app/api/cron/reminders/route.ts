import { type NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/server";
import { ownerUids, requireCron, sendReminders } from "@/lib/server/cron";

export const runtime = "nodejs";

/**
 * Exact-time reminders for an optional external trigger every few minutes (CRON_SECRET). Not scheduled
 * by default: without it, reminders go out with the daily run and while the app is open.
 */
export async function GET(req: NextRequest) {
  try {
    requireCron(req);
    let sent = 0;
    for (const uid of await ownerUids()) sent += await sendReminders(uid);
    return NextResponse.json({ ok: true, data: { sent } });
  } catch (err) {
    return errorResponse(req, err);
  }
}
