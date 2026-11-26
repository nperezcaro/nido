import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const serverUrl = `http://localhost:${process.env.SERVER_PORT ?? 3000}`;

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/api": serverUrl, "/healthz": serverUrl },
  },
});
