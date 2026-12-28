"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_BYTES, MIN_MS, RECORDING_TYPES, STOP_AFTER_MS, STOP_REPLY_MS } from "@/lib/audio";
import type { SpeechError } from "@/lib/speech-errors";

export type RecorderPhase = "idle" | "starting" | "listening";

const BLOCKED = new Set(["NotAllowedError", "SecurityError", "PermissionDeniedError"]);

function micError(error: unknown): SpeechError {
  const name = error instanceof DOMException ? error.name : "";
  if (BLOCKED.has(name)) return "mic_blocked";
  // Another app, such as a call, is holding the microphone.
  if (name === "NotReadableError" || name === "AbortError") return "mic_busy";
  return "mic_missing";
}

/** Asks for clean speech. Phones that cannot do that get a second, plain request. */
async function openMic(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (error) {
    if (micError(error) !== "mic_missing" || (error instanceof DOMException && error.name === "NotFoundError")) throw error;
    return navigator.mediaDevices.getUserMedia({ audio: true });
  }
}

/** The best format this browser has. Without a known one, it may choose, and the clip is converted later. */
function openRecorder(stream: MediaStream): MediaRecorder {
  const mimeType = RECORDING_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  try {
    return new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 32_000 });
  } catch {
    return new MediaRecorder(stream);
  }
}

/** Shows that the microphone hears her. It never decides anything, because some phones report no level. */
function meter(stream: MediaStream, show: (level: number) => void): () => void {
  try {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const timer = setInterval(() => {
      // A finger that is still down does not count as a tap yet, so the browser may hold the sound meter back.
      if (context.state === "suspended") void context.resume().catch(() => {});
      analyser.getByteTimeDomainData(samples);
      let peak = 0;
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample - 128));
      show(Math.min(1, peak / 64));
    }, 100);
    return () => {
      clearInterval(timer);
      void context.close().catch(() => {});
    };
  } catch {
    return () => {};
  }
}

/** Records one clip at a time and hands it over once. Always releases the mic. */
export function useRecorder(onClip: (clip: Blob) => void, onError: (error: SpeechError) => void) {
  const [phase, setPhase] = useState<RecorderPhase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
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
    // The server may be asleep. It wakes up while she speaks.
    void fetch("/api/health", { cache: "no-store" }).catch(() => {});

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
      stream = await openMic();
      if (discarded) return release();

      const recorder = openRecorder(stream);
      const chunks: Blob[] = [];
      recorder.start();
      const stopMeter = meter(stream, setLevel);
      // Nothing below may throw, or the timers would outlive this recording.
      const startedAt = performance.now();
      let finished = false;
      let overdue: ReturnType<typeof setTimeout> | undefined;

      const stopRecorder = () => {
        if (finished || overdue) return;
        // Some browsers never report the end of a broken recording.
        overdue = setTimeout(() => finish("record_failed"), STOP_REPLY_MS);
        try {
          if (recorder.state !== "inactive") recorder.stop();
        } catch {
          finish("record_failed");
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
        stopMeter();
        setLevel(0);
        clearTimeout(limit);
        clearTimeout(overdue);
        document.removeEventListener("visibilitychange", stopWhenHidden);
        release();
        move("idle");
        if (discarded) return;
        const clip = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || "audio/webm" });
        // A broken end can still leave a good recording. It is not thrown away.
        if (error && clip.size === 0) handlers.current.onError(error);
        else if (length < MIN_MS || clip.size === 0) handlers.current.onError("too_short");
        else if (clip.size > MAX_BYTES) handlers.current.onError("bad_audio");
        else handlers.current.onClip(clip);
      };
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onerror = () => finish("record_failed");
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
      handlers.current.onError(micError(error));
    }
  }, [move]);

  const stop = useCallback(() => stopRef.current(), []);

  /** Gives up on a permission prompt. If she allows the mic later, it is released at once. */
  const cancelStart = useCallback(() => {
    if (phaseRef.current !== "starting") return;
    discardRef.current();
    move("idle");
  }, [move]);

  /** Throws away what is being recorded, for a touch that was not meant for the microphone. */
  const cancel = useCallback(() => {
    if (phaseRef.current === "idle") return;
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

  return { phase, seconds, level, start, stop, cancel, cancelStart };
}
