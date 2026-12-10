// EN/ES catalogs generated from the string table (docs/design/nido-strings-round1.csv), for i18next + ICU.
import en from "./locales/en.json" with { type: "json" };
import es from "./locales/es.json" with { type: "json" };

export const SUPPORTED_LOCALES = ["es", "en"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const resources = {
  es: { translation: es },
  en: { translation: en },
} as const;

/** The first browser language Nido speaks; Spanish otherwise (PRD F1.9: first sign-in takes the browser's). */
export function pickLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const base = language.toLowerCase().split("-")[0];
    if (base === "es" || base === "en") return base;
  }
  return "es";
}

export function isLocale(value: unknown): value is Locale {
  return value === "es" || value === "en";
}
