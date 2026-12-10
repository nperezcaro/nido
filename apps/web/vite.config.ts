/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const serverUrl = `http://localhost:${process.env.SERVER_PORT ?? 3000}`;

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "script-defer",
      includeAssets: ["icons/*", "fonts/*"],
      manifest: {
        name: "Nido",
        short_name: "Nido",
        description: "Notas, tareas y el plan de comidas de la casa, para los dos.",
        lang: "es",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#fbf8f3",
        theme_color: "#fbf8f3",
        icons: [
          { src: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png", purpose: "any" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          { src: "/icons/icon-monochrome.svg", sizes: "any", type: "image/svg+xml", purpose: "monochrome" },
        ],
      },
      workbox: {
        // App shell only: the API is never cached (no offline mode in v1, PRD).
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/healthz/, /^\/readyz/],
      },
    }),
  ],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/api": serverUrl, "/healthz": serverUrl },
  },
  // `vite preview` (Playwright) talks to a real server the same way.
  preview: { proxy: { "/api": serverUrl, "/healthz": serverUrl } },
  build: { target: "es2023" },
  // jsdom renders take seconds when the integration containers run alongside; the default 5 s flakes.
  test: { testTimeout: 15_000 },
});
