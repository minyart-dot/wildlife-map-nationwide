# Wildlife Map (nationwide)

A free, open, mobile-first map of every U.S. county with switchable layers about wildlife,
pests and disease, and land and risk. Tap any county to see its details.

- **Free to run, forever:** 100% static site on Cloudflare Pages. No servers, no accounts, no paid
  map APIs. See the zero-cost rule in [`CLAUDE.md`](CLAUDE.md).
- **Sharp boundaries:** U.S. Census 1:500,000 county lines, served as PMTiles.
- **Open:** code under MIT ([`LICENSE`](LICENSE)); compiled data under CC BY 4.0
  ([`DATA_LICENSE`](DATA_LICENSE)).

**Status:** Phases 1, 2 and 4–7 are built (layers: feral hogs [Texas], drought, screwworm [Texas],
wildfire risk, endangered species, hunting rules). Earlier summary — Phases 1, 2 and 4: map, layer engine with legend and details panel, the first layer
(feral hogs, Texas), and find-a-place (town / ZIP / county search, State → County, my location,
drop pin, saved pins, share links). Phase 3 (all prototype layers) waits for the prototype file.

## Using the map

- **Tap a county** to see every layer's status for it, with source, date and confidence.
- **Find** (top bar on phones, sidebar on desktop): type a town, a ZIP code or a county; or pick a
  State and County; or tap **Use my location**.
- **Drop a pin:** press and hold the map (phones), right-click (desktop), or tap **Drop a pin**.
  Pins can be **saved** on your device (no account) and **shared** as a link.

## Run it locally

```bash
npm install
npm run dev          # default site at http://localhost:5173  (npm run dev -- hunting  for another site)
npm test             # pipeline tests + browser-logic unit tests (Vitest, packages/core)
npm run pipeline     # rebuild /data from pipeline/layers/*.mjs
```

The first run downloads the boundary tiles and search index from this repo's GitHub Releases
(cached in `.geo-cache/`). Offline: `TILES_LOCAL=/path/to/file.pmtiles GEO_LOCAL_DIR=tiles/fixtures npm run build`.

## Data refreshes (automatic, reviewed by you)

`.github/workflows/refresh.yml` checks sources on a schedule: **screwworm daily** (Texas Animal
Health Commission) and **drought every Thursday** (U.S. Drought Monitor). When a source changes,
it opens a pull request listing every county that changed. Cloudflare builds a preview of that
pull request; open `/admin.html` on the preview to see the same changes on a page. **Merge to
publish, close to discard.** If a source changes its format, the run fails and GitHub emails you.

**One-time setting (needed for the pull requests):** GitHub → this repo → **Settings → Actions →
General → Workflow permissions** → tick **"Allow GitHub Actions to create and approve pull
requests"** → Save. You can also run a refresh by hand: **Actions → Refresh data → Run workflow**.

Scheduled runs only start once this code is on the default branch (`main`).

## Updates and alerts (RSS + in-app notice)

People can follow changes without accounts, email or any server:

- **RSS feeds.** Every pipeline run that changes a layer adds an entry (counties added, removed or
  changed, with before → after labels; asOf-only refreshes too) to `data/changes/<id>.json`
  (newest first, at most 50 entries, 300 counties each). The site build turns these into static
  RSS 2.0 files (`scripts/lib/feeds.mjs`): `/feeds/all.xml` (every layer the site shows),
  `/feeds/<id>.xml` and `/feeds/<id>/<st>.xml` (one state; lowercase, 50 states + DC). The map's
  legend has a **Follow updates** link for the active layer, each county page has **Follow
  changes** per layer, and the page head advertises `/feeds/all.xml`. Anyone can paste a feed
  link into a feed reader, or into a free RSS-to-email digest app to get emails. Feeds need the
  site's `url` (or `SITE_URL`) for absolute links; without it they use relative links and the
  build warns.
- **"Changes since your last visit".** Saved pins (on the device only) remember their county's
  status on each layer. On the next visit the app loads those layers' static files, compares, and
  shows a dismissible notice listing what changed; tapping a line opens the pin, dismissing
  marks it as seen. A layer that fails to load never counts as a change.

**Why no email alerts:** sending email needs a server or a paid email service, a list of
addresses (personal data) and sign-up/unsubscribe handling, all of which break the zero-cost,
no-accounts rule. Feeds are static files, so they cost nothing at any traffic, and people who
want email can use a feed-to-email app of their choice.

## Sites

Every site is built from the same code and data; a site is just a config file.

| Site | Folder | Layers |
|---|---|---|
| Wildlife Map | `sites/default` | everything |
| Wildlife Map (Hunting) | `sites/hunting` | bears, lions, feral hogs, rattlesnakes, CWD, public land, hunting rules |
| Wildlife Map (Ranch) | `sites/ranch` | feral hogs, screwworm, fire ants, Africanized bees, drought, wildfire |

Layers that aren't built yet are listed in the configs and stay hidden until they exist.
Names, colors and logos are placeholders.

**Links in the details panel.** Below the layer rows, the panel lists outside links for the tapped
county (USFWS endangered species, state hunting regulations, PAD-US, wildfire risk, Drought
Monitor, EDDMapS). They come from `packages/layers/src/links.ts`; a site picks them with an
optional `links: [...]` in `site.config.ts` (default: all). State agency names and regulation URLs
live in `packages/layers/src/state-agencies.json` (`"verified": false` = URL not checked yet),
which also feeds the `hunting_rules` layer. Add only URL patterns you have checked work.

**To add a site:** copy `sites/hunting` to `sites/<new-name>`, edit `site.config.ts` (name, colors,
layers, default view) and replace `public/logo.svg`. Then `npm run dev -- <new-name>`.
Colors must keep white header text readable (WCAG AA contrast, 4.5:1).

## Sponsors and affiliate links (how to add one)

The details panel has room for one **sponsor card** per county and a **"Helpful products"** row
(affiliate links) under the active layer. Both are plain static JSON files you edit by hand. They
ship empty, and nothing shows until you add an entry.

| What | File | Who sees it |
|---|---|---|
| Sponsor slots | `sites/<site>/sponsors.json` (optional; missing or `[]` = no slot) | that site only |
| Sponsor logos | `sites/<site>/public/sponsors/<file>.svg` or `.png` | that site only |
| Helpful products | `packages/layers/src/products.json` | every site |

### Add a sponsor

1. Open `sites/<site>/sponsors.json` (e.g. `sites/ranch/sponsors.json`).
2. Add one object to the `"sponsors"` list. **Example only (not a real business, never commit it as is):**

   ```json
   {
     "id": "example-hog-control-2027",
     "name": "Example Hog Control",
     "tagline": "Trapping and removal across Bexar County",
     "url": "https://example.com/",
     "category": "Hog control",
     "counties": ["48029"],
     "layers": ["feral_hogs"],
     "start": "2027-01-01",
     "end": "2027-12-31",
     "logo": "sponsors/example-hog-control.svg"
   }
   ```

   - `id`: unique, lowercase, letters/digits/`-`/`_`.
   - `name` (required), `tagline` and `category` (optional). `category` becomes the heading,
     e.g. "Hog control in this county" (or "Hog control in Texas" for a state-wide sponsor).
   - `url`: full `https://` link. Clicks go straight there; we add nothing to it.
   - `counties` (5-digit FIPS strings, as text, e.g. `"48029"`) **or** `states` (`["TX"]`), not both.
   - `layers` (optional): only show while one of these layers is selected. Leave it out for all layers.
   - `start` / `end`: first and last day shown (inclusive, the visitor's own date).
   - `logo` (optional): put the file in `sites/<site>/public/sponsors/`. Use a new file name for a
     new logo (logos are cached for a day). It's shown at 48 × 48 px with the name as alt text.
3. Run `npm test`. It rejects bad FIPS codes, unknown states or layers, non-https links,
   impossible dates, missing logo files and unknown fields.
4. Commit and push. The site redeploys; `/sponsors.json` is cached for 5 minutes.

**Which sponsor wins** when several match a county (only one is shown): a county match beats a
state match; then one aimed at the selected layer beats an all-layers one; then the earliest
`start`; then `id` alphabetically. Expired or not-yet-started entries are ignored, so you can
book future slots ahead of time and leave old ones in the file as a record.

### Add a helpful product

In `packages/layers/src/products.json`, add up to **3** products under a layer id:

```json
"products": {
  "feral_hogs": [
    { "name": "Example corral trap", "url": "https://example.com/trap", "note": "Example only" }
  ]
}
```

(Example only: use real products and your real affiliate links.) Products appear under the
**active layer's** row only, with the `disclosure` text beside them. `npm test` checks the file.

### Guardrails (do not change these)

- **Always labelled.** The sponsor card says "Sponsored"; the products row says "Affiliate links"
  and shows the disclosure. Links carry `rel="sponsored noopener"` and open in a new tab.
- **Never changes data.** Sponsors and products are separate cards below the data. They are never
  placed inside a layer row's status, note or source, never change a county's color, category,
  confidence or order, and nobody can pay to change map data.
- **No tracking.** No tracking pixels, third-party scripts, redirects or click counting. The only
  network requests are our own static files (`/sponsors.json`, the logo, a small products chunk).
  If you want click counts, ask the sponsor to use their own tagged `https` link.
- **Disclosure stays.** `products.json` must keep a `disclosure`; without it no products show.
- Schemas for editor autocomplete: `packages/core/src/commerce/sponsors.schema.json` and
  `products.schema.json`. The tests in `packages/core/src/commerce/` are the real check.

## Embed a county card / print a report

Every site also has two small static pages (no map library, ~18–22 KB of gzipped JS):

**Embeddable county card** (`/embed.html`). Anyone can put a county's statuses on their own site
(an extension office, a county newspaper, a feed store). Tap a county on the map, then **Embed**
to copy the code, or write it by hand:

```html
<iframe src="https://<your-site>/embed.html?county=48029" width="360" height="420"
        loading="lazy" title="County risk card" style="border:0;max-width:100%"></iframe>
```

| Parameter | Meaning |
|---|---|
| `county=48029` | 5-digit county FIPS |
| `lat=29.42&lon=-98.49` | a point instead; the county is found from the boundary tiles in the browser |
| `layers=feral_hogs,drought` | optional: which of the site's layers to show (default: all of them) |
| `theme=light` / `dark` / `auto` | optional: colors (default `auto` follows the visitor's device) |

The card shows the county and state, then one row per layer: the same color swatch and pattern as
the map legend, the status, its confidence (Official / Regional / Statewide), the "as of" date
("No data" when no source covers the county), a **View on map** link and the data credit.
`/embed.html` must stay frameable: never add `X-Frame-Options` or `frame-ancestors` for it (see
`sites/_template/public/_headers`).

**Printable report** (`/report.html?county=48029`, or `?lat=&lon=&label=` for a pin). Opened by
**Print report** in the details panel. One US Letter page with every layer's status, confidence,
note, source title and full URL, dates, the Links list with URLs, the disclaimer and the data
credit. **Print / Save as PDF** uses the browser's own print dialog. It prints in black and white
(statuses are words, confidence is a word, swatches keep their patterns).

Both pages only fetch static files from the same site (the manifest, the layer files, the county
index or one boundary tile), so embeds on other sites cost nothing extra.

## County pages & share images

Every build also writes plain, fast HTML pages (no map, no JavaScript) for search engines and link
previews, from the same layer data (`scripts/county-pages.mjs`, run by `scripts/site.mjs`):

- `/county/<st>/<county-slug>/` for all 3,144 counties, e.g. `/county/tx/bexar-county/`: each of the
  site's layers with status, confidence, "as of" date and source link ("No data" where there is no
  record), the county's Links, and **Open this county on the map** (`?layer=…&county=<fips>`).
  Slugs come from the full Census name (`richmond-city` vs `richmond-county`).
- `/county/<st>/` (counties in a state) and `/county/` (states).
- `/og/<fips>.png` and `/og/site.png`: 1200×630 share images (site name, county, the default
  layer's status). Rendered from SVG with `@resvg/resvg-js` (no browser) in the Inter font
  (SIL Open Font License 1.1, from `@expo-google-fonts/inter`), saved as palette PNGs
  (~20–30 KB each). About 35–45 s per site; `OG_IMAGES=0 npm run build` skips them (`npm run dev`
  skips them unless `OG_IMAGES=1`).
- `robots.txt`, and `sitemap.xml` plus canonical / `og:url` links once the site's public address is
  known: set `url: "https://<project>.pages.dev"` in `site.config.ts` (or the `SITE_URL`
  environment variable in the Pages project). Without it the build prints a note and skips them.

RSS change feeds are written here too (see "Updates and alerts"; about 52 files per layer).

About 6,500 files per site, well under Cloudflare Pages' 20,000-file limit (the build warns
above 15,000). County pages are cached for an hour and images for a day (`_headers`).

## Deploy to Cloudflare Pages (free)

You need a free Cloudflare account. You never need to give anyone your password or an API key.

1. Go to <https://dash.cloudflare.com/sign-up> and create a free account (email + password).
   Verify your email.
2. Make sure the **Build boundary tiles** GitHub Action has run once (the repo's **Actions** tab;
   it runs automatically when `tiles/` changes) and that a release named `tiles-2024-v1` exists
   under **Releases**.
3. In the Cloudflare dashboard, open **Workers & Pages → Create → Pages → Connect to Git**.
   You'll do steps 3–6 once per site (e.g. a project named `wildlife-hunting` and one named
   `wildlife-ranch`), all pointing at this same repository.
4. Click **Connect GitHub**, sign in to GitHub, and allow Cloudflare access to the
   `wildlife-map-nationwide` repository only.
5. Pick the repository, then set:
   - **Production branch:** `main` (or the working branch, to preview before merging)
   - **Framework preset:** None
   - **Build command:** `npm run build -- hunting` (or `ranch`, or `default`)
   - **Build output directory:** `sites/hunting/dist` (match the site name)
   - **Environment variable:** `NODE_VERSION` = `22`
6. Click **Save and Deploy**. After a minute or two the site is live at
   `https://<project-name>.pages.dev`. Every push to the production branch redeploys it.

Do not turn on Pages Functions or Workers for this project. The site must stay fully static to
stay free (see `CLAUDE.md`).

## Repository layout

| Path | What it holds |
|---|---|
| `packages/core` | Map, layer engine, legend, layer picker, details panel |
| `packages/layers` | Layer registry: one small `config.ts` per layer |
| `pipeline` | Scripts that build each layer into `/data`, with county name → FIPS matching and checks |
| `data` | Generated layer JSON + `manifest.json` |
| `sites` | Shared app template + one folder per site (`site.config.ts`, optional `public/logo.svg`) |
| `tiles` | Builds the Census boundary PMTiles and the find-a-place index (in GitHub Actions) |

## Adding a new layer (about 30 minutes)

A layer is **one pipeline script** (writes the data) and **one tiny config file** (registers it).
The map, legend and details panel are generated from the data, so no UI code is needed.

**1. Write the pipeline script** `pipeline/layers/<id>.mjs` (copy `feral_hogs.mjs`). It default-exports
a function returning the layer object:

```js
import { fipsForAll, countiesInState } from "../lib/counties.mjs";
const COMPILED = "2026-12-01"; // date you compiled it; fixed so re-runs are reproducible

export default function build() {
  const counties = {};
  // Name → FIPS handles parishes, boroughs, VA cities, "St."/"Saint", "DeWitt"/"De Witt", accents.
  for (const fips of fipsForAll("MO", ["Carter", "Reynolds", "Shannon"])) {
    counties[fips] = { code: "l", confidence: "official", source: "mdc-2025", updated: COMPILED,
                       note: "Optional one-line note shown in the details panel" };
  }
  return {
    id: "my_layer",                 // snake_case, must match the file name
    title: "My layer",
    group: "Wildlife",              // or "Pests and disease" / "Land, rules and risk"
    asOf: COMPILED,
    refresh: "annual",              // daily | weekly | monthly | quarterly | annual
    description: "One sentence for the legend.",
    coverageNote: "Optional: what's not covered yet.",
    categories: [
      { code: "l", label: "Localized", color: "#9FE1CB" },
      { code: "x", label: "Eliminated / monitoring", color: "#E1F5EE", pattern: "hatch" },
      { code: "0", label: "None reported", color: "neutral" },
    ],
    counties,
    points: [],                     // news-report locations: { lat, lon, label, date, confirmed, approx: true, source }
    sources: { "mdc-2025": { title: "Missouri Dept. of Conservation ...", url: "https://...", retrieved: COMPILED } },
  };
}
```

Rules (see `CLAUDE.md`): every county record needs a `source`, an `updated` date and a
`confidence` (`official` = agency county list, `regional` = agency region we assigned to counties,
`state` = one status for the whole state). Counties you leave out show **No data**. Never fill
gaps with guesses.

**2. Run it:** `npm run pipeline` (or `node pipeline/run.mjs my_layer`). It checks every FIPS,
category, source and date, then writes `data/my_layer.<hash>.json` and updates
`data/manifest.json`. Fix anything it reports.

**3. Register it:** create `packages/layers/src/my_layer/config.ts`:

```ts
import type { LayerConfig } from "../types";
const config: LayerConfig = { id: "my_layer", kind: "fill" /*, legendNote: "Range estimates, not sightings." */ };
export default config;
```

and add it to `packages/layers/src/index.ts`.

**4. Turn it on for a site:** add `"my_layer"` to `layers` in `sites/<site>/site.config.ts`.

**5. Check it:** `npm run dev`, pick the layer, tap a few counties. Then `npm test` and
`npm run typecheck`, and commit `data/` together with your script.
