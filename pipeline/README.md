# Pipeline

Builds each layer into `/data`. Run `npm run pipeline` (all layers) or
`node pipeline/run.mjs <id>` (one layer); `npm test` runs the tests.

| Path | What it does |
|---|---|
| `layers/<id>.mjs` | One script per layer. Default-exports a function that returns the layer object (see README "Adding a new layer"). |
| `lib/counties.mjs` | County reference list + name → FIPS crosswalk (VA independent cities, LA parishes, AK boroughs, St./Saint/Ste., DeWitt/De Witt, accents, renamed counties; refuses pre-2022 CT counties). |
| `lib/validate.mjs` | Contract checks (every FIPS exists, every category defined, sources and dates present, news points marked approximate) and the change-size diff used to flag refreshes for review. |
| `lib/changes.mjs` | Change history `data/changes/<id>.json` (newest first) appended by `run.mjs` when a layer really changes; the site build turns it into RSS feeds. |
| `lib/write.mjs` | Writes `data/<id>.<hash>.json` and updates `data/manifest.json`. |
| `reference/counties.json` | All 3,144 counties (50 states + DC) from Census cb_2024 1:500k. |
| `test/` | `node:test` tests. |

Later phases add source downloads (raw files stored with a date stamp), scheduled GitHub Actions
runs, and refresh pull requests with a static diff page.
