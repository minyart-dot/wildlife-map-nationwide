#!/usr/bin/env node
// Copy /data into <publicDir>/data so it ships as static files:
//   data/manifest.json        -> public/data/manifest.json   (short cache: it names the current files)
//   data/<id>.<hash>.json     -> public/data/layers/...      (cached a year: hash in the name)
// Usage: node scripts/copy-data.mjs <publicDir>
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = join(here, "..", "data");
const out = join(resolve(process.argv[2] ?? "."), "data");

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "layers"), { recursive: true });
const manifest = JSON.parse(readFileSync(join(dataDir, "manifest.json"), "utf8"));
for (const entry of Object.values(manifest.layers)) copyFileSync(join(dataDir, entry.file), join(out, "layers", entry.file));
copyFileSync(join(dataDir, "manifest.json"), join(out, "manifest.json"));
// Latest refresh report per layer, for /admin.html.
if (existsSync(join(dataDir, "review"))) cpSync(join(dataDir, "review"), join(out, "review"), { recursive: true });
console.log(`Copied ${Object.keys(manifest.layers).length} layer file(s) to ${out}`);
