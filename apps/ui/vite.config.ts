import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: "apps/ui",
  base: "./",
  plugins: [react()],
  build: {
    assetsInlineLimit: 0,
    outDir: "../../dist/ui",
    emptyOutDir: true,
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8765",
        changeOrigin: false,
      },
    },
  },
  test: {
    projects: [
      { extends: true, test: { name: "physics", include: ["src/locopilot/physics.test.ts"],
        sequence: { groupOrder: 0 }, fileParallelism: false } },
      { extends: true, test: { name: "ui", exclude: ["**/node_modules/**", "src/locopilot/physics.test.ts"],
        sequence: { groupOrder: 1 } } },
    ],
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
  },
});
