import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command, isPreview, mode }) => ({
  build: { outDir: mode === "demo" ? "dist-demo" : "dist" },
  base: mode === "demo" ? "/frontend/" : command === "build" || isPreview ? "/foodkiosk/" : "/",
  plugins: [react()],
  server: {
    port: 5173
  },
  preview: {
    port: 4173
  }
}));
