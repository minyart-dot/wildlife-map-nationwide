#!/usr/bin/env node
// Build, run or preview one site (or all of them).
//   npm run dev                      default site, dev server
//   npm run dev -- hunting           hunting site
//   npm run build -- ranch           build sites/ranch/dist
//   npm run build:all                build every site
//   SITE=ranch npm run build         same as "npm run build -- ranch" (handy in Cloudflare Pages)
//
// Before Vite runs, it assembles sites/<site>/.public from the shared template's public files,
// the site's own public/ folder, its sponsors.json, the boundary tiles + search index, the layer
// data, and the static county pages + share images (scripts/county-pages.mjs; OG_IMAGES=0 skips
// the images, and `dev` skips them unless OG_IMAGES=1).
import { cpSync, existsSync, readdirSync, rmSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sitesDir = join(root, "sites");
const [cmd = "build", arg] = process.argv.slice(2);
const allSites = readdirSync(sitesDir).filter((d) => !d.startsWith("_") && !d.startsWith(".") && existsSync(join(sitesDir, d, "site.config.ts")));
const sites = arg === "--all" ? allSites : [arg || process.env.SITE || "default"];

const run = (bin, args, env = {}) => {
  const r = spawnSync(bin, args, { stdio: "inherit", cwd: root, env: { ...process.env, ...env } });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

for (const site of sites) {
  if (!allSites.includes(site)) {
    console.error(`Unknown site "${site}". Sites: ${allSites.join(", ")}`);
    process.exit(1);
  }
  const siteDir = join(sitesDir, site);
  const pub = join(siteDir, ".public");
  console.log(`\n=== ${site} ===`);

  if (cmd !== "preview") {
    rmSync(pub, { recursive: true, force: true });
    mkdirSync(pub, { recursive: true });
    cpSync(join(sitesDir, "_template", "public"), pub, { recursive: true });
    const own = join(siteDir, "public");
    if (existsSync(own) && statSync(own).isDirectory()) cpSync(own, pub, { recursive: true });
    // Sponsor slots (optional per site). Always write the file so the app's fetch never 404s.
    const sponsors = join(siteDir, "sponsors.json");
    if (existsSync(sponsors)) cpSync(sponsors, join(pub, "sponsors.json"));
    else writeFileSync(join(pub, "sponsors.json"), '{ "sponsors": [] }\n');
    run(process.execPath, [join(root, "scripts", "fetch-tiles.mjs"), pub]);
    run(process.execPath, [join(root, "scripts", "copy-data.mjs"), pub]);
    const og = process.env.OG_IMAGES ?? (cmd === "dev" ? "0" : "1");
    run(process.execPath, [join(root, "scripts", "county-pages.mjs"), site, pub], { OG_IMAGES: og });
  }

  const vite = join(root, "node_modules", ".bin", "vite");
  const config = ["--config", join(sitesDir, "vite.config.ts")];
  if (cmd === "dev") run(vite, ["serve", ...config], { SITE: site });
  else if (cmd === "preview") run(vite, ["preview", ...config, "--port", process.env.PORT || "4173"], { SITE: site });
  else {
    run(vite, ["build", ...config], { SITE: site });
    checkFileCount(site, join(siteDir, "dist"));
  }
}

/** Cloudflare Pages (free plan) allows 20,000 files per deployment: warn well before that. */
function checkFileCount(site, dir) {
  const count = (d) => readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(join(d, e.name)) : 1), 0);
  const n = count(dir);
  const LIMIT = 20000;
  const WARN = 15000;
  if (n > WARN) console.warn(`\n[${site}] WARNING: ${n} files in ${dir}. Cloudflare Pages allows ${LIMIT} per deployment on the free plan. Set OG_IMAGES=0 or move large file sets to R2.`);
  else console.log(`[${site}] ${n} files in dist (Cloudflare Pages free-plan limit: ${LIMIT})`);
}
