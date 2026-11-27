# Pipeline

Fetch/clean scripts per source, writing `/data/<layer>.json` and updating `/data/manifest.json`.
Added in Phases 2–5. Every script downloads the raw file with a date stamp, normalizes to 5-digit
FIPS (with a crosswalk for VA independent cities, LA parishes, AK boroughs, St./Saint, DeWitt, and
the 2022 Connecticut planning regions), validates, and writes the layer JSON. Refreshes open a PR.
