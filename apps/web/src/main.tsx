// Entry: language (signed in: the user's; signed out: the one chosen here or the browser's), theme and density
// from the OS (and later the user's setting), then the router.
import "./styles/globals.css";
import { isLocale, type Locale, pickLocale } from "@nido/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { meQuery } from "./api/me.ts";
import { createI18n, storedLocale, storeLocale } from "./i18n.ts";
import { type ThemePreference, watchEnvironment } from "./lib/environment.ts";
import { createAppRouter } from "./router.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("#root element missing from index.html");

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
const initial = storedLocale(window.localStorage) ?? pickLocale(navigator.languages);
const i18n = await createI18n(initial);
document.documentElement.lang = initial;

const setLanguage = (locale: Locale) => {
  void i18n.changeLanguage(locale);
  document.documentElement.lang = locale;
};
const changeLanguage = (locale: Locale) => {
  storeLocale(window.localStorage, locale);
  setLanguage(locale);
};

let themePreference: ThemePreference = "system";
const stopWatching = watchEnvironment(window, () => themePreference);

// Signed in: the user's own language and theme win.
queryClient.getQueryCache().subscribe((event) => {
  if (event.query.queryKey[0] !== meQuery.queryKey[0]) return;
  const me = queryClient.getQueryData(meQuery.queryKey);
  if (!me) return;
  if (isLocale(me.user.locale) && me.user.locale !== i18n.language) setLanguage(me.user.locale);
  if (me.user.theme !== themePreference) {
    themePreference = me.user.theme;
    stopWatching();
    watchEnvironment(window, () => themePreference);
  }
});

const router = createAppRouter({ queryClient, changeLanguage });

createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>
  </StrictMode>,
);
