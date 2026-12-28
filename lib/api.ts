import "server-only";
import { cookies } from "next/headers";
import { isLanguage, LANGUAGE_COOKIE, type Language } from "./languages";
import { readBoundedBody } from "./bounded-body";
import { checkRateLimit } from "./rate-limit";
import { currentUserId } from "./supabase/server";

export const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Signed in, not too often, and an error never says more than its kind. */
export async function guarded(name: string, perMinute: number, work: () => Promise<Response>): Promise<Response> {
  try {
    const userId = await currentUserId();
    if (!userId) return fail("signed_out", 401);
    const limit = checkRateLimit(`${name}:${userId}`, perMinute, 60_000);
    if (!limit.ok) return Response.json({ error: "busy" }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });
    return await work();
  } catch (error) {
    console.error(`Route ${name} failed`, { name: error instanceof Error ? error.name : "unknown" });
    return fail("setup", 500);
  }
}

export async function readJson(request: Request, limit = 4_000): Promise<unknown> {
  const body = await readBoundedBody(request, limit);
  return body && new Response(body).json().catch(() => null);
}

export async function chosenLanguage(): Promise<Language> {
  const saved = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  return isLanguage(saved) ? saved : "kn";
}

export function file(body: Buffer | string, type: "pdf" | "csv", name: string): Response {
  return new Response(typeof body === "string" ? body : new Uint8Array(body), {
    headers: {
      "Content-Type": type === "pdf" ? "application/pdf" : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.${type}"`,
      // Her records. Nothing on the way may keep a copy.
      "Cache-Control": "private, no-store",
    },
  });
}
