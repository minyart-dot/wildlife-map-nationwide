# Boundary tiles

`build.sh` downloads the U.S. Census Bureau Cartographic Boundary Files at 1:500,000
(`cb_<year>_us_county_500k`, `cb_<year>_us_state_500k`), keeps 50 states + DC, and builds one
PMTiles file with three layers:

| Layer | Geometry | Properties |
|---|---|---|
| `counties` | polygons | `fips` (5-digit string), `name`, `full`, `st`, `state` |
| `states` | polygons | `fips` (2-digit), `name`, `st` |
| `county_labels` | points (inside each county) | `fips`, `name` |

Max zoom is 10 (stepping down to 9 or 8 only if needed to stay under 25 MB). The map overzooms past
that with no loss: z8–z10 tiles already hold more precision than the 1:500k source.

It also builds the find-a-place index with `geo-index.mjs`: state and county bounding boxes, and
towns/cities and ZIP Code Tabulation Areas from the Census Gazetteer, each assigned to the county
that contains it. `scripts/fetch-tiles.mjs` splits those into small chunks at site build time.
`fixtures/` holds tiny stand-ins for CI.

## Where it runs

`.github/workflows/tiles.yml` runs the script on GitHub Actions (free for public repos) whenever
anything in `tiles/` changes, and publishes the file as a GitHub Release asset. The site build
(`scripts/fetch-tiles.mjs`) downloads that asset into `public/tiles/`, so Cloudflare Pages serves
it as a static, long-cached file. The `.pmtiles` file is never committed.

## Rebuilding

Bump `version`, `file` and `releaseTag` together in `tiles.json` (e.g. `2024-v2`) and push.
Existing release tags are never overwritten, so old cached copies stay consistent.

## If the file outgrows Cloudflare Pages (25 MiB per file)

Upload it to Cloudflare R2 behind a custom domain with caching (not the `r2.dev` URL), and
point `BOUNDARIES_URL` in `packages/core/src/config.ts` at it. See the zero-cost rule in
`CLAUDE.md`.

## Running locally

Needs `tippecanoe` (≥ 2.17; `apt-get install tippecanoe` on Ubuntu 24.04), `curl`, `unzip`,
and `npm install` (for mapshaper). Then `npm run tiles`.
