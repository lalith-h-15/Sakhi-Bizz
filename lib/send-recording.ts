import { plainType, recordingFileName } from "./audio";
import type { Language } from "./languages";
import { isSpeechError, type SpeechError } from "./speech-errors";
import { toWav } from "./wav";

/** Sends one recording. If its format is refused, converts it on the phone and sends it once more. */
export async function sendRecording(clip: Blob, language: Language): Promise<{ transcript: string } | { error: SpeechError }> {
  if (!navigator.onLine) return { error: "offline" };
  const first = await upload(clip, language);
  if (!("error" in first) || first.error !== "bad_audio" || plainType(clip.type) === "audio/wav") return first;
  const wav = await toWav(clip);
  return wav ? upload(wav, language) : first;
}

async function upload(
  clip: Blob,
  language: Language,
): Promise<{ transcript: string } | { error: SpeechError }> {
  const form = new FormData();
  form.append("audio", clip, recordingFileName(clip.type) ?? "recording");
  form.append("language", language);
  try {
    const response = await fetch("/api/transcribe", { method: "POST", body: form, signal: AbortSignal.timeout(50_000) });
    const body: unknown = await response.json().catch(() => null);
    if (body && typeof body === "object") {
      if (response.ok && "transcript" in body && typeof body.transcript === "string") return { transcript: body.transcript };
      if ("error" in body && isSpeechError(body.error)) return { error: body.error };
    }
    return { error: "unavailable" };
  } catch {
    return { error: "offline" };
  }
}
