import "server-only";
import { z } from "zod";
import { resolveBaseUrl, type ServiceRuntime } from "./base-url";
import { plainType } from "./audio";
import { SARVAM_CODE, type Language } from "./languages";
import type { SpeechError } from "./speech-errors";

// https://docs.sarvam.ai/api/speech-to-text/transcribe (checked 2026-12-26)
const DEFAULT_BASE_URL = "https://api.sarvam.ai";
const TIMEOUT_MS = 20_000;
/** One more try when the service says that it is down. It answers that quickly, so she does not wait long. */
const RETRY_WAIT_MS = 700;

export function resolveSarvamBaseUrl(override?: string, runtime?: ServiceRuntime): string | null {
  return resolveBaseUrl(DEFAULT_BASE_URL, override, runtime);
}

const responseSchema = z.object({
  transcript: z.string(),
  request_id: z.string().nullish(),
});

export type TranscribeResult = { ok: true; transcript: string } | { ok: false; error: SpeechError };

function errorForStatus(status: number): SpeechError {
  if (status === 400 || status === 413 || status === 422) return "bad_audio";
  if (status === 401 || status === 403) return "setup";
  if (status === 402) return "no_credit";
  if (status === 429) return "busy";
  return "unavailable";
}

/** Sarvam's own error code, such as invalid_api_key_error. Never the message, which could quote her. */
async function errorCode(response: Response): Promise<string> {
  const body = z.object({ error: z.object({ code: z.string().regex(/^\w{1,60}$/) }) }).safeParse(await response.json().catch(() => null));
  return body.success ? body.data.error.code : "none";
}

export async function transcribe(input: {
  audio: Blob;
  fileName: string;
  language: Language;
  apiKey: string;
  baseUrl?: string;
}): Promise<TranscribeResult> {
  const baseUrl = resolveSarvamBaseUrl(input.baseUrl);
  if (!baseUrl) {
    console.error("Sarvam speech-to-text endpoint override rejected");
    return { ok: false, error: "setup" };
  }

  const first = await attempt(baseUrl, input);
  if (first !== "down") return first;
  await new Promise((resolve) => setTimeout(resolve, RETRY_WAIT_MS));
  const second = await attempt(baseUrl, input);
  return second === "down" ? { ok: false, error: "unavailable" } : second;
}

async function attempt(baseUrl: string, input: { audio: Blob; fileName: string; language: Language; apiKey: string }): Promise<TranscribeResult | "down"> {
  const form = new FormData();
  // Chrome labels its recording "audio/webm;codecs=opus". The part after the semicolon must not be sent.
  const type = plainType(input.audio.type);
  form.append("file", input.audio.slice(0, input.audio.size, type), input.fileName);
  form.append("model", "saaras:v4");
  // codemix keeps English words in English, and writes spoken numbers as digits.
  form.append("mode", "codemix");
  form.append("language_code", SARVAM_CODE[input.language]);

  try {
    const response = await fetch(`${baseUrl}/speech-to-text`, {
      method: "POST",
      headers: { "api-subscription-key": input.apiKey },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error("Sarvam speech-to-text failed", { status: response.status, code: await errorCode(response), type, bytes: input.audio.size });
      if (response.status === 500 || response.status === 503) return "down";
      return { ok: false, error: errorForStatus(response.status) };
    }
    const parsed = responseSchema.safeParse(await response.json());
    if (!parsed.success) {
      console.error("Sarvam speech-to-text returned an unexpected shape");
      return { ok: false, error: "unavailable" };
    }
    const transcript = parsed.data.transcript.trim();
    return transcript ? { ok: true, transcript } : { ok: false, error: "no_speech" };
  } catch (error) {
    console.error("Sarvam speech-to-text unreachable", { name: error instanceof Error ? error.name : "unknown" });
    return { ok: false, error: "unavailable" };
  }
}
