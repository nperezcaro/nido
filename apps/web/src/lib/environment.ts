// Theme (light/dark) and density (touch) on <html>, per the design system: `.dark` selects the dark tokens and
// data-density="touch" switches components to 44px targets and 16px text on coarse pointers.

export type ThemePreference = "system" | "light" | "dark";
export type Theme = "light" | "dark";

export function resolveTheme(preference: ThemePreference, prefersDark: boolean): Theme {
  if (preference === "system") return prefersDark ? "dark" : "light";
  return preference;
}

export function applyTheme(doc: Document, theme: Theme): void {
  doc.documentElement.classList.toggle("dark", theme === "dark");
}

export function applyDensity(doc: Document, coarsePointer: boolean): void {
  if (coarsePointer) doc.documentElement.dataset.density = "touch";
  else delete doc.documentElement.dataset.density;
}

/** Follows the OS for theme ("system") and pointer type; returns a function that stops following. */
export function watchEnvironment(win: Window, preference: () => ThemePreference): () => void {
  const dark = win.matchMedia("(prefers-color-scheme: dark)");
  const coarse = win.matchMedia("(pointer: coarse)");
  const update = () => {
    applyTheme(win.document, resolveTheme(preference(), dark.matches));
    applyDensity(win.document, coarse.matches);
  };
  update();
  dark.addEventListener("change", update);
  coarse.addEventListener("change", update);
  return () => {
    dark.removeEventListener("change", update);
    coarse.removeEventListener("change", update);
  };
}
