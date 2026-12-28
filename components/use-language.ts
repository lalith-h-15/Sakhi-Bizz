"use client";

import { useCallback, useEffect, useState } from "react";
import { isLanguage, type Language } from "@/lib/languages";

const LANGUAGE_KEY = "sakhibiz-language";

/** Her language, remembered on this phone. */
export function useLanguage() {
  const [language, setLanguage] = useState<Language>("kn");

  useEffect(() => {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    // The server cannot read this, so the first render has to use the default.
    // oxlint-disable-next-line react/set-state-in-effect
    if (isLanguage(saved)) setLanguage(saved);
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const choose = useCallback((next: Language) => {
    setLanguage(next);
    localStorage.setItem(LANGUAGE_KEY, next);
  }, []);

  return [language, choose] as const;
}
