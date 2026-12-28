"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import { sendRecording } from "@/lib/send-recording";
import type { SpeechError } from "@/lib/speech-errors";
import type { WordKey } from "@/lib/words";
import { useLanguage } from "./language";
import { Shell } from "./shell";
import { usePress } from "./use-press";
import { useRecorder } from "./use-recorder";

type Outcome = "notYet" | "works" | "fails";
const never = () => () => {};

/** Goes through the same steps as the Talk page and shows which one fails. Saves nothing. */
export function MicCheck() {
  const { language, t, say } = useLanguage();
  const [clip, setClip] = useState<{ url: string; type: string; size: number } | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [error, setError] = useState<SpeechError | null>(null);
  const [sending, setSending] = useState(false);
  const secure = useSyncExternalStore(never, () => window.isSecureContext, () => true);
  const support = useSyncExternalStore(never, () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices, () => true);

  useEffect(() => () => void (clip && URL.revokeObjectURL(clip.url)), [clip]);

  const recorder = useRecorder(async (blob) => {
    setClip({ url: URL.createObjectURL(blob), type: blob.type, size: blob.size });
    setSending(true);
    const reply = await sendRecording(blob, language);
    setSending(false);
    if ("error" in reply) setError(reply.error);
    else setHeard(reply.transcript);
  }, setError);

  const press = usePress({
    listening: recorder.phase === "listening",
    onTap() {
      if (recorder.phase === "listening") return recorder.stop();
      if (sending || recorder.phase === "starting") return;
      setClip(null);
      setHeard(null);
      setError(null);
      void recorder.start();
    },
    stop: recorder.stop,
    cancel: recorder.cancel,
  });

  const micFailed = error === "mic_blocked" || error === "mic_missing" || error === "mic_busy";
  const steps: [WordKey, Outcome][] = [
    ["mic_secure", secure ? "works" : "fails"],
    ["mic_support", support ? "works" : "fails"],
    ["mic_allowed", micFailed ? "fails" : clip || recorder.phase === "listening" || error ? "works" : "notYet"],
    ["mic_recorded", error === "silent" ? "fails" : clip ? "works" : error && !micFailed ? "fails" : "notYet"],
    ["mic_heard", heard !== null ? "works" : clip && error && error !== "silent" ? "fails" : "notYet"],
  ];

  return (
    <Shell page="settings" title={say("micTitle")} disabled={recorder.phase !== "idle" || sending}>
      <p>{say("micIntro")}</p>
      <button
        className={recorder.phase === "listening" ? "danger big hold level" : "primary big hold"}
        style={{ "--level": recorder.level } as CSSProperties}
        aria-disabled={sending || recorder.phase === "starting"}
        {...press}
      >
        {sending ? say("toWords") : recorder.phase === "listening" ? `${t.stop} (${recorder.seconds})` : recorder.phase === "starting" ? t.starting : t.start}
      </button>
      <ul className="owed checks" aria-live="polite">
        {steps.map(([step, outcome]) => (
          <li key={step} data-outcome={outcome}>
            {say(step)}
            <strong className="owes">{say(outcome)}</strong>
          </li>
        ))}
      </ul>
      {error && (
        <p className="notice" role="alert">
          {t.errors[error]}
          {error === "mic_blocked" && <span className="line">{say("mic_allow")}</span>}
        </p>
      )}
      {heard !== null && (
        <p className="card">
          <span className="small">{t.iHeard}</span>
          <span className="transcript">{heard}</span>
        </p>
      )}
      {clip && (
        <section className="card">
          <h2>{t.yourRecording}</h2>
          {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
          <audio controls src={clip.url} />
          {/* For whoever helps her to find the fault. */}
          <p className="small">
            {clip.type || "?"}, {Math.ceil(clip.size / 1024)} KB
          </p>
        </section>
      )}
      <Link className="button" href="/" prefetch={false}>
        {t.talk}
      </Link>
    </Shell>
  );
}
