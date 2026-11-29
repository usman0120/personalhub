import { type NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/server";
import { dailyRun, ownerUids, requireCron } from "@/lib/server/cron";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Vercel Cron, once a day (vercel.json: 03:00 UTC = 08:00 Pakistan time): due reminders, renewal
 * alerts, the daily briefing and (Sundays) the weekly review. Protected by CRON_SECRET.
 */
export async function GET(req: NextRequest) {
  try {
    requireCron(req);
    const results: Record<string, unknown> = {};
    for (const uid of await ownerUids()) results[uid.slice(0, 6)] = await dailyRun(uid);
    return NextResponse.json({ ok: true, data: results });
  } catch (err) {
    return errorResponse(req, err);
  }
}
