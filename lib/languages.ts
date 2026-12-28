export const LANGUAGES = ["kn", "hi", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

export const SARVAM_CODE: Record<Language, string> = { kn: "kn-IN", hi: "hi-IN", en: "en-IN" };
export const LANGUAGE_NAME: Record<Language, string> = { kn: "ಕನ್ನಡ", hi: "हिन्दी", en: "English" };

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.includes(value as Language);
}

/** Holds only which language she chose. */
export const LANGUAGE_COOKIE = "sakhibiz-language";
