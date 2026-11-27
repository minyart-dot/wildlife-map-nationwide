#!/usr/bin/env node
// Download the boundary PMTiles (built by .github/workflows/tiles.yml and published as a
// GitHub Release asset) into <site>/public/tiles/ so it ships as a static file on Cloudflare Pages.
//
// Usage: node scripts/fetch-tiles.mjs <siteDir>
// Skips the download when the file is already present (local dev, or a cached build).
// Set TILES_LOCAL=/path/to/file.pmtiles to copy a local file instead (offline testing).
import { createWriteStream, existsSync, mkdirSync, statSync, copyFileSync, readFileSync, renameSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const here = dirname(fileURLToPath(import.meta.url));
const conf = JSON.parse(readFileSync(join(here, "..", "tiles", "tiles.json"), "utf8"));
const siteDir = resolve(process.argv[2] ?? ".");
const outDir = join(siteDir, "public", "tiles");
const outFile = join(outDir, conf.file);

mkdirSync(outDir, { recursive: true });

function checkSize(path) {
  const size = statSync(path).size;
  if (size > conf.maxBytes) {
    console.error(`${conf.file} is ${size} bytes, over the Cloudflare Pages per-file limit (${conf.maxBytes}).`);
    process.exit(1);
  }
  console.log(`Tiles ready: ${path} (${size} bytes)`);
}

if (process.env.TILES_LOCAL) {
  copyFileSync(process.env.TILES_LOCAL, outFile);
  checkSize(outFile);
} else if (existsSync(outFile)) {
  checkSize(outFile);
} else {
  const url = `https://github.com/${conf.repo}/releases/download/${conf.releaseTag}/${conf.file}`;
  console.log(`Downloading ${url}`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) {
    console.error(
      `Could not download boundary tiles (HTTP ${res.status}).\n` +
        `Run the "Build boundary tiles" GitHub Action first, or set TILES_LOCAL to a local .pmtiles file.`
    );
    process.exit(1);
  }
  const tmp = outFile + ".part";
  await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));
  renameSync(tmp, outFile);
  checkSize(outFile);
}
