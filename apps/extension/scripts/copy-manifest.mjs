import { copyFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcManifest = path.resolve(__dirname, "../public/manifest.json");
const destManifest = path.resolve(__dirname, "../dist/manifest.json");

copyFileSync(srcManifest, destManifest);
