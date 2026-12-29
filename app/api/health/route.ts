import { databaseState } from "@/lib/database-state";
import { missingSettings } from "@/lib/env";
import { canSign } from "@/lib/passport-sign";

export const dynamic = "force-dynamic";

/**
 * For the hosting service: the app runs and has its settings. Says nothing about records or keys.
 * With `?full=1` it also names the published commit whether the database fits it, and whether passports can be signed. That never changes the status,
 * so a slow database cannot make the hosting service restart a working app.
 */
export async function GET(request: Request) {
  const ready = missingSettings().length === 0;
  const full = new URL(request.url).searchParams.has("full");
  const more = full && { version: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? "local", database: ready ? await databaseState() : "unreachable", signedPassports: canSign() };
  return Response.json({ ok: ready, ...more }, { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
