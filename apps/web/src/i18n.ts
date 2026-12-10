// i18next with ICU MessageFormat over the generated catalogs (packages/i18n). Keys are `screen.camelCase`.
import { type Locale, resources } from "@nido/i18n";
import i18next, { type i18n } from "i18next";
import ICU from "i18next-icu";
import { initReactI18next } from "react-i18next";

export async function createI18n(locale: Locale): Promise<i18n> {
  const instance = i18next.createInstance();
  await instance
    .use(ICU)
    .use(initReactI18next)
    .init({
      resources,
      lng: locale,
      fallbackLng: false,
      supportedLngs: ["es", "en"],
      interpolation: { escapeValue: false }, // React escapes
      returnNull: false,
    });
  return instance;
}

const STORAGE_KEY = "nido.locale";

/** The language chosen on the sign-in page before signing in (a per-device convenience). */
export function storedLocale(storage: Storage | undefined): Locale | null {
  try {
    const value = storage?.getItem(STORAGE_KEY);
    return value === "es" || value === "en" ? value : null;
  } catch {
    return null;
  }
}

export function storeLocale(storage: Storage | undefined, locale: Locale): void {
  try {
    storage?.setItem(STORAGE_KEY, locale);
  } catch {
    // private mode or storage disabled: the choice just isn't remembered
  }
}
