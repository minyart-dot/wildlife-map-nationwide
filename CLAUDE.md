# CLAUDE.md — Wildlife & Ag-Risk Map

Free, open, mobile-first web map of every U.S. county with switchable layers about wildlife,
pests/disease and land/risk. One shared core powers several branded static sites.

These rules apply to **every** session and every feature, including small experiments.

---

## 1. ZERO-COST RULE (non-negotiable — check every feature against it)

The site is free and open for anyone to use. Total running cost must stay at **$0/month** (apart
from an optional domain name, ~$10–15/year) even at **1,000,000 users per year** and through
traffic spikes. Nothing may cost money per visit, per click, per download or per user.

**Budget assumption to design against:** 1M users/year ≈ 85k/month ≈ 3k/day average, with spikes
of 50k users in a day (e.g., a news story about screwworm). Assume each visit loads the map, 2–3
layers and about 20 county taps.

### Allowed (free at that scale)
- **Cloudflare Pages** for the site itself. It must stay **100% static**: requests for static files
  are free and unlimited on every plan. Do NOT use Pages Functions or Workers on the visitor path,
  because they have daily request caps.
- **Cloudflare R2** for large files (boundary PMTiles if they outgrow Pages' 25 MiB per-file limit;
  PAD-US). Egress is free. The free tier includes 10 GB of storage and 10M reads/month. Put
  Cloudflare caching in front of R2 (needs a custom domain on Cloudflare — the `r2.dev` URL is
  rate-limited and uncached, so never use it on the visitor path) so most tile requests never hit
  R2, and keep files well under 10 GB.
- **OpenFreeMap** for the basemap (no key, no usage limits). The basemap URL is a single config
  value (`packages/core/src/config.ts`). If OpenFreeMap ever adds limits, switch to self-hosted
  Protomaps PMTiles on R2.
- **GitHub (public repo) + GitHub Actions** for the data pipeline. Both are free for public repos.
  GitHub Release assets are free and are used to hand built tiles to the site build.
- **Browser-side features:** the phone's own location (Geolocation API), localStorage for saved
  pins, and anything computed in the visitor's browser.

### Not allowed (these cost money per use or per user)
- Google Maps, Mapbox, Esri, MapTiler, or any map, tile or geocoding API billed per request.
- Paid address-search or geocoding APIs, and the public Nominatim server (its usage policy forbids
  app-scale traffic). Search uses a bundled ZIP → county lookup table and place-name lists built
  from Census data, shipped as static JSON.
- Servers, databases, serverless functions on the visitor path, user accounts or logins, email
  sending, or paid analytics. If analytics are wanted later, use Cloudflare Web Analytics (free).
- Hosts that bill for bandwidth overages (e.g., Netlify or Vercel free tiers cap bandwidth).
- Any SaaS free tier that starts billing when traffic grows.
- Calling agency APIs live from a visitor's browser. All data is pre-processed by the pipeline into
  static files.

### Cost gate — answer in writing BEFORE building any new feature (and in every phase summary)
1. What does this feature request from the network on each visit, and from whom?
2. Is every one of those requests static (served by Pages or R2 with caching) or computed in the
   browser?
3. At 1M users/year with 50k-user spike days, does it stay inside every free tier above, with at
   least **3× headroom**?
4. If an outside free service went away, what's the fallback?

If any answer fails, redesign the feature to be static or browser-side, or **stop and ask the
owner**.

### Keep payloads small (this is what keeps us inside the free tiers)
- County layer JSON gzipped and lazy-loaded per layer.
- Boundary tiles via PMTiles HTTP range requests.
- Long cache headers on all data files (`sites/*/public/_headers`); bust the cache with a version
  in the filename, never by short TTLs.

### Secrets and licensing
- **Never commit passwords, tokens or API keys.** The repo is public. If a pipeline job needs a
  key, store it in GitHub Actions Secrets.
- Code: MIT (`LICENSE`). Compiled data: CC BY 4.0 (`DATA_LICENSE`), crediting the original
  agencies listed in each layer's `sources`.

---

## 2. Data accuracy rules (accuracy matters more than coverage)

1. Every status carries a **source, a date and a confidence level**: `official` (agency county
   list), `regional` (agency describes a region; we assigned counties), or `state` (one status for
   the whole state). Show confidence in the details panel and use a visual cue (hatching or lighter
   tint) for anything less than `official`. Never rely on color alone.
2. **Never invent data.** When a source is missing, show "No data", not "None".
3. Keep **"absent" separate from "not reported"**. "No confirmed reports found" ≠ "absent".
4. Time-sensitive layers (screwworm, bird flu, drought) show an "as of" date in the legend; if data
   is older than its refresh interval, show a warning banner.
5. Point locations from news reports are **approximate** — label them so, never present as exact.
6. Rattlesnake and similar range layers are **range estimates, not sightings** — label them so.
7. Hunting rules: show the regulation year prominently; never present as legal advice.

---

## 3. Repo layout and conventions

```
/packages/core     React + MapLibre: map, layer engine (src/layers), legend, picker, details panel
/packages/layers   layer registry: src/<id>/config.ts per layer, listed in src/index.ts
/pipeline          layers/<id>.mjs build scripts, lib/ (county crosswalk, validate, write), test/
/data              generated: <id>.<hash>.json per layer + manifest.json (commit these)
/sites             _template/ (shared index.html, main.tsx, public/_headers), vite.config.ts (one config,
                   SITE env picks the site), <name>/site.config.ts (+ optional <name>/public/ for logo)
/tiles             build.sh + tiles.json: Census 1:500k -> PMTiles + find-a-place index (Gazetteer);
                   built in Actions, published as a GitHub Release, never committed
/scripts           build helpers: fetch-tiles.mjs (download + split geo assets), copy-data.mjs
```

- **Stack:** TypeScript, Vite, React 18, MapLibre GL 4, `pmtiles`. npm workspaces. Node 22 (`.nvmrc`).
- **Commands:** `npm run dev [-- <site>]`, `npm run build [-- <site>]`, `npm run build:all`,
  `npm run preview [-- <site>]` (all via `scripts/site.mjs`), `npm run typecheck`, `npm test`
  (pipeline tests + Vitest for `packages/core`), `npm run pipeline` (rebuild `/data`; CI fails if `/data` is out of date).
  For a local build without the release asset: `TILES_LOCAL=/path/to/file.pmtiles npm run build`.
- **Counties are keyed by 5-digit FIPS strings** (Census GEOID, e.g. `"48029"`). Never numbers
  (leading zeros). Boundary features carry `fips, name, full, st, state` (see `CountyProps`).
- **Boundaries:** Census `cb_<year>_us_county_500k` / `state_500k`, 50 states + DC. Since 2022
  Connecticut uses 9 planning regions (FIPS 09110–09190), not the 8 old counties; pipeline
  crosswalks must map old CT county data onto them (and flag it as lower confidence).
- **Tile versioning:** to rebuild tiles, bump `version`, `file` and `releaseTag` together in
  `tiles/tiles.json` and push; `.github/workflows/tiles.yml` publishes a new Release asset.
  Never overwrite an existing tile file name.
- **Layer data contract:** one JSON per layer (`id, title, group, asOf, refresh, description?,
  coverageNote?, categories[{code,label,color,pattern?}], counties{fips: {code, note?, confidence,
  source, updated}}, points[{lat,lon,label,date,confirmed,approx:true,source}], sources{key:
  {title,url,retrieved}}`). Types: `packages/core/src/layers/contract.ts`; checks:
  `pipeline/lib/validate.mjs`. The UI never has layer-specific code — a new layer = a pipeline
  script + `packages/layers/src/<id>/config.ts` (README "Adding a new layer").
- **County name → FIPS:** always use `fipsFor` / `fipsForAll` from `pipeline/lib/counties.mjs`
  (reference list: `pipeline/reference/counties.json`). It throws on unknown or ambiguous names —
  fix the input, never silence it.
- **Pipeline output is deterministic:** layer scripts use a fixed compile date, not "today", so
  re-running without new source data changes nothing.
- **Data files are content-hashed** (`feral_hogs.55012568.json`) and served from
  `/data/layers/` with a 1-year cache; `/data/manifest.json` has a 5-minute cache.
- **Confidence cues on the map:** `regional` = diagonal hatch, `state` = dots + lighter tint,
  category `pattern: "hatch"` = crosshatch. Legend swatches use the same patterns.
- **Find a place is fully static:** search reads `public/tiles/geo-<version>/` (counties.json with
  bounding boxes; places/<letter>.json; zips/<2 digits>.json), split by `scripts/fetch-tiles.mjs`.
  Pins and "my location" find their county by point-in-polygon on the rendered boundary tiles
  (`MapHandle.countyAt`). Never add a geocoding API. ZIPs are Census ZCTAs (close to, not exactly,
  USPS ZIPs). Saved pins live in localStorage only.
- **Share links:** `?layer=<id>&lat=&lon=[&label=]` or `?layer=<id>&county=<fips>` (`find/url.ts`).
  Keep old parameters working when adding new ones.
- **Embed card + printable report:** `embed.html` / `report.html` (`sites/_template/*.html|ts`,
  extra Vite inputs) are lightweight plain-TS pages: never import MapLibre, React or the
  `@wildlife/core` index there (deep-import `@wildlife/core/src/...`). Shared logic lives in
  `packages/core/src/card/` (`params.ts` URL parsing, `resolve.ts` county → status rows,
  `load.ts` fetching, `links.ts` URLs + iframe snippet). Point → county without a map:
  `find/pointToCounty.ts` (one z8–z10 tile from the PMTiles + MVT decode + point-in-polygon).
  Swatch/pattern/badge CSS is shared via `layers/swatch.css` + `layers/swatchClass.ts`.
  `/embed.html` must stay frameable: no `X-Frame-Options`/`frame-ancestors` that apply to it.
  The report must fit one US Letter page and stay black-and-white safe.

- **County pages & share images** are generated at build time (`scripts/county-pages.mjs`, pure
  builders in `scripts/lib/`, tests in `scripts/test/`): `/county/<st>/<slug>/` for every county in
  `pipeline/reference/counties.json`, `/og/<fips>.png` via `@resvg/resvg-js` (Inter TTF, no browser,
  palette PNG), `robots.txt`, `sitemap.xml` (needs `url` in site.config.ts or `SITE_URL`). Plain
  HTML, no scripts, relative links, everything through `esc()`, same "No data" / confidence rules
  as the panel. Never change an existing slug (URLs are indexed). Site configs load via
  `scripts/lib/load-ts.mjs` (also used by `sites/vite.config.ts`). Keep each `dist` under 15,000
  files (Pages limit 20,000; `site.mjs` warns). `OG_IMAGES=0` skips images.
- **Updates = RSS + in-app notice, never email.** `pipeline/run.mjs` appends to
  `data/changes/<id>.json` (`pipeline/lib/changes.mjs`: only real changes or a new asOf, same asOf
  replaces, ≤50 entries, ≤300 items, deterministic). The site build writes static RSS 2.0 from it
  (`scripts/lib/feeds.mjs`: `/feeds/all.xml`, `/feeds/<id>.xml`, `/feeds/<id>/<st>.xml`; guid
  `<id>-<asOf>[-<st>]`, pubDate = asOf noon UTC); changes JSON is not shipped to visitors. Saved
  pins store `fips`, `county` and a `snap` `{layerId: code|null}`; `find/pinChanges.ts` compares
  (unloaded/missing layers are never a change) and the lazy `PinChangesNotice` shows the notice.
- **Region rules from the prototype are pipeline code that outputs FIPS lists, not runtime logic.**
- **Data refreshes open a PR** for human review; nothing publishes data directly.
  `.github/workflows/refresh.yml` (screwworm daily, drought Thursdays) runs `pipeline/fetch.mjs`
  → `pipeline/run.mjs <ids> --review` → pushes `refresh/<ids>` and opens/updates a PR whose body
  lists every changed county. The PR's Cloudflare preview shows the same diff at `/admin.html`
  (reads `data/review/<id>.json`; one file per layer so PRs never conflict).
- **Automated layers** export `fetchSource()` (download → `saveRaw()` into
  `pipeline/raw/<id>/<date>.<ext>.gz` + `index.json` with url/sha256) and a default build that
  reads ONLY `latestRaw(id)`. Never read the network in the build step. Store the smallest raw
  form that still proves the data (e.g. the TAHC notice text, not the whole page).
- **Source licensing:** only use sources we may republish under CC BY 4.0 (U.S. government
  publications are public domain). Do NOT use APHIS/USDA ArcGIS items whose license says
  "restricted government purposes / need-to-know" (e.g. the PPQ Federal Quarantine feature
  service) unless the owner approves. Never bypass bot checks or access controls (ScienceBase's
  Cloudflare challenge blocks automation; CWD needs a manual download).
- **Sponsors and affiliate links** (`packages/core/src/commerce/`): per-site `sites/<site>/sponsors.json`
  (copied to `/sponsors.json` by `scripts/site.mjs`; logos in `sites/<site>/public/sponsors/`) and shared
  `packages/layers/src/products.json` (max 3 per layer, lazy chunk). Both ship empty; never add real or
  made-up entries without the owner. `npm test` validates them (FIPS, layers, https, dates, logo files).
- They are always visibly labelled ("Sponsored" / "Affiliate links" + disclosure), use `rel="sponsored
  noopener"`, sit BELOW the layer rows (products only under the active layer), and never alter, reorder or
  sit inside layer data. No tracking pixels, third-party scripts or redirects: clicks go straight out.
- **Icons are inline SVG** (`packages/core/src/icons.tsx`). Never icon fonts from a CDN. Every
  icon-only button has an `aria-label`, a `title`, and visible text where space allows.
- **Accessibility:** WCAG AA contrast, keyboard-navigable controls, patterns not just color.
- **Performance:** initial load < 2 s on 4G; lazy-load layer JSON; keep the main bundle lean.
- **Dark mode** follows `prefers-color-scheme`.
- **Multi-site:** sites differ only by `site.config.ts` (and assets in `sites/<name>/public/`). No
  site-specific code anywhere. A site may list layers that aren't built yet; they stay hidden
  until they exist (the build prints which). Sites: `default` (all layers), `hunting`, `ranch`.
  Names, colors and logos are placeholders until the owner decides.

## 4. Deploy

Cloudflare Pages, Git-connected to this repo (no API tokens anywhere). One Pages project per site,
all from the same repo:
- Build command: `npm run build -- <site>` · Output directory: `sites/<site>/dist` · Env: `NODE_VERSION=22`
- The build downloads the boundary tiles + search index from the GitHub Release named in
  `tiles/tiles.json`.

## 5. Phase status

1. Foundation — **built** (map, Census 1:500k PMTiles, county tap → panel, docs, deploy config); live deploy needs the owner's Cloudflare Pages setup (README)
2. Layer engine + feral hogs end-to-end — **built** (hogs: Texas only, from the spec; rest of the U.S. waits for the prototype seed)
3. Port all seed layers from `wildlife-map-prototype.html` (needs that file in the repo)
4. Find a place (dropdowns, ZIP/town search, my location, pins, share links) — **built** (done before Phase 3, which waits for the prototype file)
5. Pipeline automation + refresh PRs + admin diff page — **built** for drought (USDM) and screwworm (TAHC). Fire ant: owner chose USDA APHIS's public quarantine-list page (7 CFR 301.81-3 has no county list; it points there), but aphis.usda.gov blocks automated clients, so the owner will download the list by hand (manual raw snapshot); TODO owner: ask USDA for permission to use the PPQ quarantine map data. CWD blocked (ScienceBase bot check, needs manual download)
6. Multi-site (hunting + ranch) — **built** (placeholder names/colors/logos)
7. Links → real layers — **built**: county Links section (`packages/layers/src/links.ts`, verified
   URL patterns), `wildfire` (USFS WRC, weekly check), `endangered` (USFWS ECOS, monthly),
   `hunting_rules` (state agency table `packages/layers/src/state-agencies.json`; `verified`
   date per entry, re-check yearly). PAD-US overlay still a link (ScienceBase bot check + needs R2/domain).

Stop after each phase: demo, cost-gate answers, and what's left.
