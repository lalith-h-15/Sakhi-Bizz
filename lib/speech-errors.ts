export const SPEECH_ERRORS = [
  "mic_blocked",
  "mic_missing",
  "mic_busy",
  "record_failed",
  "too_short",
  "silent",
  "bad_audio",
  "no_speech",
  "busy",
  "no_credit",
  "setup",
  "unavailable",
  "offline",
  "signed_out",
] as const;
export type SpeechError = (typeof SPEECH_ERRORS)[number];

export function isSpeechError(value: unknown): value is SpeechError {
  return SPEECH_ERRORS.includes(value as SpeechError);
}
