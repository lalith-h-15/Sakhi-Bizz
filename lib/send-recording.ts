import { recordingFileName } from "./audio";
import type { Language } from "./languages";
import { isSpeechError, type SpeechError } from "./speech-errors";

export async function sendRecording(
  clip: Blob,
  language: Language,
): Promise<{ transcript: string } | { error: SpeechError }> {
  const form = new FormData();
  form.append("audio", clip, recordingFileName(clip.type) ?? "recording");
  form.append("language", language);
  try {
    const response = await fetch("/api/transcribe", { method: "POST", body: form, signal: AbortSignal.timeout(35_000) });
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
