import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import svgr from "vite-plugin-svgr";

export default defineConfig({
  base: "./",
  plugins: [react(), svgr()],
  resolve: {
    dedupe: ["react", "react-dom", "@emotion/react", "@emotion/styled"],
  },
  build: {
    outDir: "build",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./vitest.case-fix.mjs", "./src/setupTests.ts"],
    css: true,
    testTimeout: 15000,
    include: ["src/**/*.{test,spec}.{ts,tsx,js,jsx}"],
  },
});
