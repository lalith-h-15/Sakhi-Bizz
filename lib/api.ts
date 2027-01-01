import "server-only";
import { cookies, headers } from "next/headers";
import { resolveTrustedClientIp } from "./client-ip";
import { isLanguage, LANGUAGE_COOKIE, type Language } from "./languages";
import { readBoundedBody } from "./bounded-body";
import { checkRateLimit } from "./rate-limit";
import { currentUserId } from "./supabase/server";
import { isVisitor } from "./public-demo";

export const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Signed in, not too often, and an error never says more than its kind. */
export async function guarded(name: string, perMinute: number, work: () => Promise<Response>, { visitorMayRead = false } = {}): Promise<Response> {
  try {
    const userId = await currentUserId();
    // A visitor of the public sample may only fetch what a route explicitly opens to them.
    const visitor = !userId && (await isVisitor());
    if (visitor && !visitorMayRead) return fail("demo_readonly", 403);
    if (!userId && !visitor) return fail("signed_out", 401);
    // All visitors share the sample account, so its limit is wider.
    const limit = checkRateLimit(`${name}:${userId ?? "visitor"}`, visitor ? perMinute * 5 : perMinute, 60_000);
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
  // As on the pages: a visitor of the sample who has not chosen gets English.
  return isLanguage(saved) ? saved : (await isVisitor()) ? "en" : "kn";
}

export function documentResponse(found: { type: string; base64: string }): Response {
  return new Response(new Uint8Array(Buffer.from(found.base64, "base64")), {
    headers: {
      "Content-Type": found.type,
      // Saved, never opened inside the app, because the app did not make this file.
      "Content-Disposition": `attachment; filename="sakhibiz-document.${found.type.split("/")[1]!.replace("jpeg", "jpg")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

const TYPES = { pdf: "application/pdf", csv: "text/csv; charset=utf-8", json: "application/json; charset=utf-8" };
export function file(body: Buffer | string, type: keyof typeof TYPES, name: string): Response {
  return new Response(typeof body === "string" ? body : new Uint8Array(body), {
    headers: {
      "Content-Type": TYPES[type],
      "Content-Disposition": `attachment; filename="${name}.${type}"`,
      // Her records. Nothing on the way may keep a copy.
      "Cache-Control": "private, no-store",
    },
  });
}

/** For the public pages, where nobody is signed in: a limit per address if it can be trusted, and one for everybody. */
export async function openToAll(name: string, work: () => Promise<Response>): Promise<Response> {
  if (await tooManyVisitors(name)) return Response.json({ error: "busy" }, { status: 429, headers: { "Retry-After": "60" } });
  try {
    return await work();
  } catch (error) {
    console.error(`Route ${name} failed`, { name: error instanceof Error ? error.name : "unknown" });
    return fail("setup", 500);
  }
}
export async function tooManyVisitors(name: string): Promise<boolean> {
  const address = resolveTrustedClientIp(await headers());
  return (address !== null && !checkRateLimit(`${name}:${address}`, 30, 60_000).ok) || !checkRateLimit(`${name}:all`, 300, 60_000).ok;
}

/** Where the app can be reached from outside, for the code on a passport. */
export async function publicAddress(): Promise<string> {
  const set = process.env.APP_URL?.trim() || process.env.RENDER_EXTERNAL_URL?.trim();
  if (set) return new URL(set).origin;
  const store = await headers();
  const host = store.get("host") ?? "localhost:3000";
  return `${/^(localhost|127\.)/.test(host) ? "http" : "https"}://${host}`;
}
