import { MAX_BYTES, recordingFileName } from "@/lib/audio";
import { readBoundedBody } from "@/lib/bounded-body";
import { env } from "@/lib/env";
import { isLanguage } from "@/lib/languages";
import { checkRateLimit } from "@/lib/rate-limit";
import { transcribe } from "@/lib/sarvam";
import type { SpeechError } from "@/lib/speech-errors";
import { currentUserId } from "@/lib/supabase/server";

export const maxDuration = 30;
const MAX_REQUEST_BYTES = MAX_BYTES + 10_000;

function fail(error: SpeechError, status: number) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  try {
    const userId = await currentUserId();
    if (!userId) return fail("signed_out", 401);
    const limit = checkRateLimit(`transcribe:${userId}`, 30, 60_000);
    if (!limit.ok) {
      return Response.json({ error: "busy" }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });
    }

    const body = await readBoundedBody(request, MAX_REQUEST_BYTES);
    if (!body) return fail("bad_audio", 413);
    const contentType = request.headers.get("content-type") ?? "";
    const form = await new Response(body, { headers: { "content-type": contentType } }).formData().catch(() => null);
    const audio = form?.get("audio");
    const language = form?.get("language");
    if (!(audio instanceof File) || !isLanguage(language)) return fail("bad_audio", 400);

    const fileName = recordingFileName(audio.type);
    if (!fileName || audio.size === 0 || audio.size > MAX_BYTES) return fail("bad_audio", 400);

    const result = await transcribe({
      audio,
      fileName,
      language,
      apiKey: env("SARVAM_API_KEY"),
      baseUrl: process.env.SARVAM_BASE_URL,
    });
    return result.ok ? Response.json({ transcript: result.transcript }) : fail(result.error, 502);
  } catch (error) {
    console.error("Transcribe route failed", { name: error instanceof Error ? error.name : "unknown" });
    return fail("setup", 500);
  }
}
