import { defineConfig } from "tsup";

export default defineConfig([
  {
    entry: { background: "src/background.ts" },
    outDir: "dist",
    format: ["esm"],
    target: "es2022",
    noExternal: [/.*/],
    clean: false,
    sourcemap: true
  },
  {
    entry: { content: "src/content.ts" },
    outDir: "dist",
    format: ["iife"],
    outExtension: () => ({ js: ".js" }),
    target: "es2022",
    noExternal: [/.*/],
    clean: false,
    sourcemap: true
  }
]);
