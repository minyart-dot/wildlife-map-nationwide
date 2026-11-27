# Wildlife Map (nationwide)

A free, open, mobile-first map of every U.S. county with switchable layers about wildlife,
pests and disease, and land and risk. Tap any county to see its details.

- **Free to run, forever:** 100% static site on Cloudflare Pages. No servers, no accounts, no paid
  map APIs. See the zero-cost rule in [`CLAUDE.md`](CLAUDE.md).
- **Sharp boundaries:** U.S. Census 1:500,000 county lines, served as PMTiles.
- **Open:** code under MIT ([`LICENSE`](LICENSE)); compiled data under CC BY 4.0
  ([`DATA_LICENSE`](DATA_LICENSE)).

**Status:** Phase 1 (foundation): the map, county boundaries, and tap-a-county details.
Wildlife and risk layers come next.

## Run it locally

```bash
npm install
npm run dev          # http://localhost:5173
```

The first run downloads the boundary tile file from this repo's GitHub Releases. To use a local
file instead: `TILES_LOCAL=/path/to/boundaries.pmtiles npm run build`.

## Deploy to Cloudflare Pages (free)

You need a free Cloudflare account. You never need to give anyone your password or an API key.

1. Go to <https://dash.cloudflare.com/sign-up> and create a free account (email + password).
   Verify your email.
2. Make sure the **Build boundary tiles** GitHub Action has run once (the repo's **Actions** tab;
   it runs automatically when `tiles/` changes) and that a release named `tiles-2024-v1` exists
   under **Releases**.
3. In the Cloudflare dashboard, open **Workers & Pages → Create → Pages → Connect to Git**.
4. Click **Connect GitHub**, sign in to GitHub, and allow Cloudflare access to the
   `wildlife-map-nationwide` repository only.
5. Pick the repository, then set:
   - **Production branch:** `main` (or the working branch, to preview before merging)
   - **Framework preset:** None
   - **Build command:** `npm run build`
   - **Build output directory:** `sites/default/dist`
   - **Environment variable:** `NODE_VERSION` = `22`
6. Click **Save and Deploy**. After a minute or two the site is live at
   `https://<project-name>.pages.dev`. Every push to the production branch redeploys it.

Do not turn on Pages Functions or Workers for this project. The site must stay fully static to
stay free (see `CLAUDE.md`).

## Repository layout

| Path | What it holds |
|---|---|
| `packages/core` | Map component, details panel (later: layer engine, search, pins) |
| `packages/layers` | One folder per layer (Phase 2+) |
| `pipeline` | Scripts that fetch and clean agency data into `/data` (Phase 2+) |
| `data` | Generated layer JSON + `manifest.json` |
| `sites/<name>` | Per-site config: name, colors, layers, default view |
| `tiles` | Builds the Census boundary PMTiles (in GitHub Actions) |

## Adding a new layer

Coming in Phase 2: a layer is one JSON file in `/data` following the shared contract, plus a
small config entry. This section will walk through it step by step.
