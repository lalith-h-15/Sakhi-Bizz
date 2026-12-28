"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_BYTES, MIN_MS, RECORDING_TYPES, recordingFileName, STOP_AFTER_MS, STOP_REPLY_MS } from "@/lib/audio";
import type { SpeechError } from "@/lib/speech-errors";

export type RecorderPhase = "idle" | "starting" | "listening";

/** Records one clip at a time and hands it over once. Always releases the mic. */
export function useRecorder(onClip: (clip: Blob) => void, onError: (error: SpeechError) => void) {
  const [phase, setPhase] = useState<RecorderPhase>("idle");
  const [seconds, setSeconds] = useState(0);
  // A ref, because two fast taps can both arrive before React re-renders.
  const phaseRef = useRef<RecorderPhase>("idle");
  const stopRef = useRef<() => void>(() => {});
  const discardRef = useRef<() => void>(() => {});
  const handlers = useRef({ onClip, onError });
  useEffect(() => {
    handlers.current = { onClip, onError };
  });

  const move = useCallback((next: RecorderPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const start = useCallback(async () => {
    if (phaseRef.current !== "idle") return;
    move("starting");
    setSeconds(0);

    let discarded = false;
    let stream: MediaStream | undefined;
    const release = () => stream?.getTracks().forEach((track) => track.stop());
    discardRef.current = () => {
      discarded = true;
      release();
    };

    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        throw new DOMException("No recorder", "NotSupportedError");
      }
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (discarded) return release();

      const mimeType = RECORDING_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
      if (!mimeType) {
        release();
        move("idle");
        handlers.current.onError("mic_missing");
        return;
      }
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
      const chunks: Blob[] = [];
      recorder.start();
      // Nothing below may throw, or the timers would outlive this recording.
      const startedAt = performance.now();
      let finished = false;
      let overdue: ReturnType<typeof setTimeout> | undefined;

      const stopRecorder = () => {
        if (finished || overdue) return;
        // Some browsers never report the end of a broken recording.
        overdue = setTimeout(() => finish("mic_missing"), STOP_REPLY_MS);
        try {
          if (recorder.state !== "inactive") recorder.stop();
        } catch {
          finish("mic_missing");
        }
      };
      const stopWhenHidden = () => {
        if (document.hidden) stopRecorder();
      };
      const ticker = setInterval(() => setSeconds(Math.floor((performance.now() - startedAt) / 1000)), 200);
      const limit = setTimeout(stopRecorder, STOP_AFTER_MS);

      /** Runs once per recording, however it ends. */
      const finish = (error?: SpeechError) => {
        if (finished) return;
        finished = true;
        const length = performance.now() - startedAt;
        clearInterval(ticker);
        clearTimeout(limit);
        clearTimeout(overdue);
        document.removeEventListener("visibilitychange", stopWhenHidden);
        release();
        move("idle");
        if (discarded) return;
        const clip = new Blob(chunks, { type: recorder.mimeType || mimeType });
        if (error) handlers.current.onError(error);
        else if (length < MIN_MS || clip.size === 0) handlers.current.onError("too_short");
        else if (clip.size > MAX_BYTES || !recordingFileName(clip.type)) handlers.current.onError("bad_audio");
        else handlers.current.onClip(clip);
      };
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onerror = () => finish("mic_missing");
      recorder.onstop = () => finish();
      stopRef.current = stopRecorder;
      discardRef.current = () => {
        discarded = true;
        finish();
      };
      document.addEventListener("visibilitychange", stopWhenHidden);
      move("listening");
    } catch (error) {
      release();
      if (discarded) return;
      move("idle");
      const name = error instanceof DOMException ? error.name : "";
      handlers.current.onError(name === "NotAllowedError" || name === "SecurityError" ? "mic_blocked" : "mic_missing");
    }
  }, [move]);

  const stop = useCallback(() => stopRef.current(), []);

  /** Gives up on a permission prompt. If she allows the mic later, it is released at once. */
  const cancelStart = useCallback(() => {
    if (phaseRef.current !== "starting") return;
    discardRef.current();
    move("idle");
  }, [move]);

  useEffect(
    () => () => {
      discardRef.current();
      phaseRef.current = "idle";
    },
    [],
  );

  return { phase, seconds, start, stop, cancelStart };
}
