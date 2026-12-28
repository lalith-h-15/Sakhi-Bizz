import { missingSettings } from "@/lib/env";

export const dynamic = "force-dynamic";

/** For the hosting service: the app runs and has its settings. Says nothing about records or keys. */
export function GET() {
  const ready = missingSettings().length === 0;
  return Response.json({ ok: ready }, { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
