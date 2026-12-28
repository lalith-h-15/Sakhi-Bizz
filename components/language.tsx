"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { isLanguage, LANGUAGE_COOKIE, type Language } from "@/lib/languages";
import { STRINGS } from "@/lib/strings";
import { words } from "@/lib/words";

const LanguageContext = createContext<{ language: Language; choose: (next: Language) => void }>({ language: "kn", choose: () => {} });

/** Her language, remembered on this phone. The server reads the cookie, so pages and files already come in it. */
export function LanguageProvider({ initial, children }: { initial: Language | null; children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(initial ?? "kn");

  const choose = useCallback((next: Language) => {
    setLanguage(next);
    localStorage.setItem(LANGUAGE_COOKIE, next);
    document.cookie = `${LANGUAGE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }, []);
  useEffect(() => {
    // Phones that chose a language before there was a cookie.
    const saved = localStorage.getItem(LANGUAGE_COOKIE);
    // oxlint-disable-next-line react/set-state-in-effect
    if (initial === null && isLanguage(saved)) choose(saved);
  }, [initial, choose]);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  return <LanguageContext value={{ language, choose }}>{children}</LanguageContext>;
}

export function useLanguage() {
  const { language, choose } = useContext(LanguageContext);
  return { language, choose, t: STRINGS[language], say: words(language) };
}
