#!/usr/bin/env node
// Static county pages + share images for one site, written into the site's assembled public dir:
//
//   county/index.html                       states index
//   county/<st>/index.html                  counties in a state
//   county/<st>/<slug>/index.html           one page per county (all 3,144 in the Census reference)
//   og/<fips>.png, og/site.png              1200×630 Open Graph images (OG_IMAGES=0 skips them)
//   sitemap.xml (needs site.config.ts `url` or SITE_URL), robots.txt
//   feeds/all.xml, feeds/<id>.xml, feeds/<id>/<st>.xml   RSS 2.0 change feeds from data/changes/
//                                           (scripts/lib/feeds.mjs; absolute links need the URL too)
//
// Usage: node scripts/county-pages.mjs <site> <publicDir>   (scripts/site.mjs runs it after the
// data is copied and before Vite). Reads only local files: no network.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { importTs, loadSiteConfig } from "./lib/load-ts.mjs";
import {
  assignSlugs, builtLayers, mapLayerFor, renderCountyPage, renderRobots, renderSitemap, renderStatePage, renderStatesIndex, siteBaseUrl,
} from "./lib/county-pages.mjs";
import { buildFeeds } from "./lib/feeds.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [siteName, pubArg] = process.argv.slice(2);
if (!siteName || !pubArg) {
  console.error("Usage: node scripts/county-pages.mjs <site> <publicDir>");
  process.exit(1);
}
const pub = resolve(pubArg);
const site = await loadSiteConfig(join(root, "sites", siteName));
const { LAYERS, linksFor } = await importTs(join(root, "packages", "layers", "src", "index.ts"));
const baseUrl = siteBaseUrl(site);
const ogImages = process.env.OG_IMAGES !== "0";

// Layer data (only layers this site shows that are published).
const manifest = JSON.parse(readFileSync(join(root, "data", "manifest.json"), "utf8"));
const ids = builtLayers(site, manifest);
const layers = ids.map((id) => ({
  id,
  data: JSON.parse(readFileSync(join(root, "data", manifest.layers[id].file), "utf8")),
  legendNote: LAYERS[id]?.legendNote,
}));
const mapLayer = mapLayerFor(site, ids);
const main = layers.find((l) => l.id === mapLayer);
const others = layers.filter((l) => l !== main);
const links = linksFor(site.links);
const layerTitles = layers.map((l) => l.data.title);
// Change feeds: layers the app can show (in the registry) that have a change history.
const changesFile = (id) => join(root, "data", "changes", `${id}.json`);
const feedLayers = layers.filter((l) => LAYERS[l.id] && existsSync(changesFile(l.id)));
const feedIds = new Set(feedLayers.map((l) => l.id));

// Counties from the Census reference list (fips, name, full, st, state).
const ref = JSON.parse(readFileSync(join(root, "pipeline", "reference", "counties.json"), "utf8"));
const counties = ref.counties.map(([fips, name, full, st, state]) => ({ fips, name, full, st, state }));
const slugs = assignSlugs(counties);
// State licence basics (sourced per state); shown unless the site turns them off.
const stateLicenses = site.licenses === false ? {} : JSON.parse(readFileSync(join(root, "packages", "layers", "src", "state-licenses.json"), "utf8")).states;

const t0 = Date.now();
const outDir = join(pub, "county");
rmSync(outDir, { recursive: true, force: true });
const write = (rel, content) => {
  const file = join(pub, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

const byState = new Map();
for (const c of counties) {
  const slug = slugs.get(c.fips);
  write(`county/${c.st.toLowerCase()}/${slug}/index.html`, renderCountyPage({ site, county: c, layers, links, slug, mapLayer, baseUrl, ogImages, licenses: stateLicenses[c.st] ?? null, feedIds }));
  if (!byState.has(c.st)) byState.set(c.st, { st: c.st, state: c.state, counties: [] });
  byState.get(c.st).counties.push({ fips: c.fips, full: c.full, slug });
}
const states = [...byState.values()].sort((a, b) => a.state.localeCompare(b.state));
for (const s of states) {
  s.counties.sort((a, b) => a.full.localeCompare(b.full));
  write(`county/${s.st.toLowerCase()}/index.html`, renderStatePage({ site, st: s.st, state: s.state, counties: s.counties, mainLayer: main, layerTitles, baseUrl, ogImages }));
}
write("county/index.html", renderStatesIndex({ site, states: states.map((s) => ({ st: s.st, state: s.state, count: s.counties.length })), layerTitles, baseUrl, ogImages }));
console.log(`[${siteName}] county pages: ${counties.length} counties in ${states.length} states (${Date.now() - t0} ms)`);

// sitemap.xml + robots.txt
if (baseUrl) {
  const paths = ["", "county/", ...states.flatMap((s) => [`county/${s.st.toLowerCase()}/`, ...s.counties.map((c) => `county/${s.st.toLowerCase()}/${c.slug}/`)])];
  const lastmod = layers.map((l) => l.data.asOf).sort().at(-1);
  write("sitemap.xml", renderSitemap(baseUrl, paths, lastmod));
  console.log(`[${siteName}] sitemap.xml: ${paths.length} URLs at ${baseUrl}`);
} else {
  console.log(`[${siteName}] sitemap.xml skipped: set "url" in sites/${siteName}/site.config.ts (or SITE_URL) to write it and canonical links.`);
}
write("robots.txt", renderRobots(baseUrl));

// RSS feeds
rmSync(join(pub, "feeds"), { recursive: true, force: true });
const feedFiles = buildFeeds({
  site,
  layers: feedLayers.map((l) => ({ id: l.id, title: l.data.title, sources: l.data.sources, changes: JSON.parse(readFileSync(changesFile(l.id), "utf8")) })),
  states: states.map((s) => ({ st: s.st, state: s.state })),
  baseUrl,
  statePages: new Set(states.map((s) => s.st.toLowerCase())),
});
for (const [rel, xml] of Object.entries(feedFiles)) write(rel, xml);
console.log(`[${siteName}] feeds: ${Object.keys(feedFiles).length} RSS files for ${feedLayers.length} layer(s)`);
if (!baseUrl) console.warn(`[${siteName}] feeds use relative links (many feed readers need absolute ones): set "url" in sites/${siteName}/site.config.ts (or SITE_URL).`);

// Share images
if (ogImages) {
  const { countyOgSvg, siteOgSvg, renderPng } = await import("./lib/og-image.mjs");
  const t1 = Date.now();
  const ogDir = join(pub, "og");
  rmSync(ogDir, { recursive: true, force: true });
  mkdirSync(ogDir, { recursive: true });
  writeFileSync(join(ogDir, "site.png"), await renderPng(siteOgSvg({ site, layerTitles })));
  let bytes = 0;
  let maxBytes = 0;
  // renderAsync runs on libuv's thread pool (4 threads by default): keep that many in flight.
  const queue = [...counties];
  const worker = async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const png = await renderPng(countyOgSvg({ site, county: c, main, others }));
      writeFileSync(join(ogDir, `${c.fips}.png`), png);
      bytes += png.length;
      maxBytes = Math.max(maxBytes, png.length);
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.UV_THREADPOOL_SIZE) || 4 }, worker));
  const secs = ((Date.now() - t1) / 1000).toFixed(1);
  console.log(`[${siteName}] share images: ${counties.length + 1} PNGs in ${secs} s, avg ${Math.round(bytes / counties.length / 1024)} KB, max ${Math.round(maxBytes / 1024)} KB`);
} else {
  console.log(`[${siteName}] share images skipped (OG_IMAGES=0)`);
}
