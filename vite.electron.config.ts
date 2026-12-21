import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import path from "node:path";

// Standalone Vite config used ONLY for the Electron SPA build.
// The main web app still uses the TanStack Start config in vite.config.ts.
export default defineConfig({
  base: "./", // file:// requires relative paths
  root: path.resolve(__dirname, "electron-app"),
  plugins: [react(), tailwindcss(), tsconfigPaths()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    outDir: path.resolve(__dirname, "dist-electron"),
    emptyOutDir: true,
    // Windows runs the page in WebView2 (Chromium); macOS 13+ runs it in the system WebKit, which needs the older syntax and -webkit- prefixes.
    target: ["chrome120", "safari16.4"],
  },
});
