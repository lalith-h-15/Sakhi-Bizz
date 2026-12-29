import { plainType, recordingFileName } from "./audio";
import type { Language } from "./languages";
import { patientFetch } from "./patient-fetch";
import { isSpeechError, type SpeechError } from "./speech-errors";
import { isSilent, toWav } from "./wav";

/** Sends one recording. If its format is refused, converts it on the phone and sends it once more. */
export async function sendRecording(clip: Blob, language: Language): Promise<{ transcript: string } | { error: SpeechError }> {
  if (!navigator.onLine) return { error: "offline" };
  // A muted or covered microphone still makes a file. A speech service may even invent words for it.
  if (await isSilent(clip)) return { error: "silent" };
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
    const { response, body } = await patientFetch("/api/transcribe", { method: "POST", body: form }, 50_000);
    if (body && typeof body === "object") {
      if (response.ok && "transcript" in body && typeof body.transcript === "string") return { transcript: body.transcript };
      if ("error" in body && isSpeechError(body.error)) return { error: body.error };
    }
    return { error: "unavailable" };
  } catch (error) {
    // Waiting too long is not the same as having no internet.
    return { error: error instanceof DOMException && error.name === "TimeoutError" ? "unavailable" : "offline" };
  }
}
