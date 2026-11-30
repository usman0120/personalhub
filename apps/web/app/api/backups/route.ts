import { z } from "zod";
import { ok, readJson, route } from "@/lib/api/server";
import { backupsEnabled, backupUrl, listBackups, runBackup } from "@/lib/server/backup";

export const runtime = "nodejs";
export const maxDuration = 60;

/** GET /api/backups → the automatic R2 backups (§8.3), newest first. */
export const GET = route(["idToken"], async (req, auth) =>
  ok(req, { enabled: backupsEnabled(), backups: await listBackups(auth.uid) }));

const Input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("run") }),
  z.object({ action: z.literal("url"), key: z.string().min(1).max(300) }),
]);

/** POST { action: "run" } backs up now · { action: "url", key } → a 5-minute download URL. */
export const POST = route(["idToken"], async (req, auth) => {
  const input = await readJson(req, Input, 1_000);
  if (input.action === "run") return ok(req, { backup: await runBackup(auth.uid) });
  return ok(req, { url: await backupUrl(auth.uid, input.key) });
});
