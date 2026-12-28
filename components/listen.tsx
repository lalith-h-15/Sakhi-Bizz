"use client";

import { useEffect, useState } from "react";
import { SARVAM_CODE } from "@/lib/languages";
import { Icon } from "./icons";
import { useLanguage } from "./language";

/** Reads the screen aloud with the phone's own voice. Not shown when the phone has no voice for her language. */
export function Listen({ text }: { text: string }) {
  const { language, say } = useLanguage();
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);

  useEffect(() => {
    const speech = window.speechSynthesis;
    if (!speech) return;
    const find = () => setVoice(speech.getVoices().find(({ lang }) => lang.replace("_", "-").toLowerCase().startsWith(language)) ?? null);
    find();
    speech.addEventListener("voiceschanged", find);
    return () => {
      speech.removeEventListener("voiceschanged", find);
      speech.cancel();
    };
  }, [language]);

  if (!voice) return null;
  return (
    <button
      type="button"
      className="quiet"
      onClick={() => {
        const words = new SpeechSynthesisUtterance(text);
        words.voice = voice;
        words.lang = SARVAM_CODE[language];
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(words);
      }}
    >
      <Icon name="sound" /> {say("listen")}
    </button>
  );
}
