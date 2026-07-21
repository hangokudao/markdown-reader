import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  build: {
    emptyOutDir: true,
    outDir: "dist",
    rollupOptions: {
      input: resolve(import.meta.dirname, "src/background.ts"),
      output: {
        entryFileNames: "background.js",
      },
    },
  },
  test: {
    environment: "jsdom",
    environmentOptions: {
      jsdom: {
        url: "https://github.com/example/project",
      },
    },
  },
});
