/** What she sees. */
export const MAX_SECONDS = 30;
/** Sarvam rejects audio over 30 s, and recorders run slightly long, so stop just before. */
export const STOP_AFTER_MS = 29_500;
export const MIN_MS = 600;
/** How long the browser gets to hand over a finished recording. */
export const STOP_REPLY_MS = 3_000;
/** 30 s of speech is about 0.2 MB. This leaves room for phones that ignore the bitrate hint. */
export const MAX_BYTES = 3 * 1024 * 1024;

/** In order of preference. Android Chrome uses the first, iPhone Safari the mp4. */
export const RECORDING_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

const EXTENSION: Record<string, string> = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg" };

/** File name for an accepted recording type, or null when we do not accept it. */
export function recordingFileName(mimeType: string): string | null {
  const base = mimeType.split(";")[0]!.trim().toLowerCase();
  const extension = EXTENSION[base];
  return extension ? `recording.${extension}` : null;
}
