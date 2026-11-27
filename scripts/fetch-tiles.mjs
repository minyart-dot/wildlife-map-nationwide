#!/usr/bin/env node
// Download the geo assets built by .github/workflows/tiles.yml (GitHub Release) and place them in
// <publicDir>/tiles/ as static files for Cloudflare Pages:
//
//   tiles/boundaries-<version>.pmtiles          county/state boundaries (range requests)
//   tiles/geo-<version>/counties.json            states + counties with bounding boxes
//   tiles/geo-<version>/places/<a-z|0>.json      towns, split by first letter of the name
//   tiles/geo-<version>/zips/<00-99>.json        ZIP points, split by first two digits
//
// Search files are split so a search only downloads one small chunk.
// The version is in every path, so all of it can be cached for a year.
//
// Usage: node scripts/fetch-tiles.mjs <publicDir>   (downloads are cached in <repo>/.geo-cache/)
// Offline/CI: TILES_LOCAL=<file.pmtiles> and GEO_LOCAL_DIR=<dir with the index files>.
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const here = dirname(fileURLToPath(import.meta.url));
const conf = JSON.parse(readFileSync(join(here, "..", "tiles", "tiles.json"), "utf8"));
const publicDir = resolve(process.argv[2] ?? ".");
// Local paths in env vars are relative to where `npm` was run (npm runs this script from the site folder).
const fromCwd = (p) => (p ? resolve(process.env.INIT_CWD ?? process.cwd(), p) : undefined);
const cache = join(here, "..", ".geo-cache", conf.version);
const pub = join(publicDir, "tiles");
mkdirSync(cache, { recursive: true });
mkdirSync(pub, { recursive: true });

async function obtain(name, localPath) {
  const dest = join(cache, name);
  if (localPath) {
    copyFileSync(localPath, dest);
    return dest;
  }
  if (existsSync(dest)) return dest;
  const url = `https://github.com/${conf.repo}/releases/download/${conf.releaseTag}/${name}`;
  console.log(`Downloading ${url}`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) {
    console.error(`Could not download ${name} (HTTP ${res.status}).\nRun the "Build boundary tiles" GitHub Action first, or set TILES_LOCAL / GEO_LOCAL_DIR.`);
    process.exit(1);
  }
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest + ".part"));
  renameSync(dest + ".part", dest);
  return dest;
}

// Remove assets from older versions so they don't ship.
for (const f of readdirSync(pub)) {
  if ((f.startsWith("boundaries-") && f !== conf.file) || (f.startsWith("geo-") && f !== `geo-${conf.version}`)) {
    rmSync(join(pub, f), { recursive: true, force: true });
  }
}

// 1. Boundaries
const tiles = await obtain(conf.file, fromCwd(process.env.TILES_LOCAL));
const size = statSync(tiles).size;
if (size > conf.maxBytes) {
  console.error(`${conf.file} is ${size} bytes, over the Cloudflare Pages per-file limit (${conf.maxBytes}).`);
  process.exit(1);
}
copyFileSync(tiles, join(pub, conf.file));

// 2. Find-a-place index, split into chunks
const local = (f) => (process.env.GEO_LOCAL_DIR ? join(fromCwd(process.env.GEO_LOCAL_DIR), f) : undefined);
const geo = join(pub, `geo-${conf.version}`);
rmSync(geo, { recursive: true, force: true });
mkdirSync(join(geo, "places"), { recursive: true });
mkdirSync(join(geo, "zips"), { recursive: true });

copyFileSync(await obtain("counties-index.json", local("counties-index.json")), join(geo, "counties.json"));

/** Chunk key for a place name. Must match placeKey() in packages/core/src/find/geoData.ts. */
const placeKey = (name) => {
  const c = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()[0] ?? "";
  return c >= "a" && c <= "z" ? c : "0";
};

const places = JSON.parse(readFileSync(await obtain("places.json", local("places.json")), "utf8")).places;
const byLetter = new Map();
for (const p of places) {
  const k = placeKey(p[0]);
  if (!byLetter.has(k)) byLetter.set(k, []);
  byLetter.get(k).push(p);
}
for (const [k, list] of byLetter) {
  list.sort((a, b) => a[5] - b[5] || (b[6] ?? 0) - (a[6] ?? 0) || a[0].localeCompare(b[0]));
  writeFileSync(join(geo, "places", `${k}.json`), JSON.stringify({ places: list }));
}

const zips = JSON.parse(readFileSync(await obtain("zips.json", local("zips.json")), "utf8")).zips;
const byPrefix = new Map();
for (const z of zips) {
  const k = z[0].slice(0, 2);
  if (!byPrefix.has(k)) byPrefix.set(k, []);
  byPrefix.get(k).push(z);
}
for (const [k, list] of byPrefix) writeFileSync(join(geo, "zips", `${k}.json`), JSON.stringify({ zips: list.sort((a, b) => a[0].localeCompare(b[0])) }));

console.log(`Geo assets ready in ${pub}: ${conf.file} (${size} bytes), ${places.length} places in ${byLetter.size} files, ${zips.length} ZIPs in ${byPrefix.size} files`);
