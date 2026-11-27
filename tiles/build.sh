#!/usr/bin/env bash
# Build the county + state boundary PMTiles from U.S. Census Cartographic Boundary Files (1:500k).
# Runs in GitHub Actions (.github/workflows/tiles.yml). Output goes to tiles/out/ and is published
# as a GitHub Release asset — it is never committed to the repo.
#
# Requires: curl, unzip, tippecanoe (>= 2.17, for .pmtiles output), node + npm deps (mapshaper).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CONF="$ROOT/tiles/tiles.json"
YEAR="$(node -p "require('$CONF').censusYear")"
FILE="$(node -p "require('$CONF').file")"
MAX_BYTES="$(node -p "require('$CONF').maxBytes")"
WORK="$ROOT/tiles/work"
OUT="$ROOT/tiles/out"
MAPSHAPER="$ROOT/node_modules/.bin/mapshaper"
mkdir -p "$WORK" "$OUT"

BASE="https://www2.census.gov/geo/tiger/GENZ${YEAR}/shp"
for layer in county state; do
  name="cb_${YEAR}_us_${layer}_500k"
  if [ ! -f "$WORK/$name.shp" ]; then
    echo "Downloading $name"
    curl -fsSL --retry 4 --retry-delay 5 "$BASE/$name.zip" -o "$WORK/$name.zip"
    unzip -o -q "$WORK/$name.zip" -d "$WORK"
  fi
done

# v1 coverage: 50 states + DC. Drop territories (AS 60, GU 66, MP 69, PR 72, VI 78).
TERR='["60","66","69","72","78"].indexOf(STATEFP) == -1'

echo "Converting counties"
"$MAPSHAPER" "$WORK/cb_${YEAR}_us_county_500k.shp" \
  -filter "$TERR" \
  -each 'fips=GEOID, name=NAME, full=NAMELSAD, st=STUSPS, state=STATE_NAME' \
  -filter-fields fips,name,full,st,state \
  -proj wgs84 \
  -o format=geojson "$WORK/counties.geojson"

echo "Making county label points"
"$MAPSHAPER" "$WORK/counties.geojson" -points inner \
  -filter-fields fips,name \
  -o format=geojson "$WORK/county_labels.geojson"

echo "Converting states"
"$MAPSHAPER" "$WORK/cb_${YEAR}_us_state_500k.shp" \
  -filter "$TERR" \
  -each 'fips=GEOID, name=NAME, st=STUSPS' \
  -filter-fields fips,name,st \
  -proj wgs84 \
  -o format=geojson "$WORK/states.geojson"

# Census Gazetteer: internal points of places (towns/cities/CDPs) and ZIP Code Tabulation Areas.
GAZ="https://www2.census.gov/geo/docs/maps-data/data/gazetteer/${YEAR}_Gazetteer"
for kind in place zcta; do
  if [ ! -f "$WORK/gaz_$kind.txt" ]; then
    echo "Downloading Gazetteer $kind"
    curl -fsSL --retry 4 --retry-delay 5 "$GAZ/${YEAR}_Gaz_${kind}_national.zip" -o "$WORK/gaz_$kind.zip"
    unzip -o -q "$WORK/gaz_$kind.zip" -d "$WORK/gaz_$kind"
    mv "$(find "$WORK/gaz_$kind" -name '*.txt' | head -1)" "$WORK/gaz_$kind.txt"
  fi
done

N=$(node -e "console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).features.length)" "$WORK/counties.geojson")
echo "Counties: $N"
# 50 states + DC have ~3,144 county equivalents (CT planning regions since 2022). Guard against a bad download.
if [ "$N" -lt 3100 ] || [ "$N" -gt 3200 ]; then echo "Unexpected county count $N" >&2; exit 1; fi

# County reference list for the pipeline (copy to pipeline/reference/counties.json when the Census year changes).
node "$ROOT/tiles/counties-ref.mjs" "$WORK/counties.geojson" "$OUT/counties.json" "cb_${YEAR}_us_county_500k"

echo "Building find-a-place index"
node "$ROOT/tiles/geo-index.mjs" "$WORK" "$OUT"

# Max zoom 10 at 4096 tile extent is ~10 m precision; z9 ~20 m; z8 ~40 m. All are finer than the
# 1:500k source (generalized to hundreds of meters), so MapLibre overzooming past maxzoom loses nothing.
# Try z10 first and step down only if the file would exceed the Cloudflare Pages per-file limit.
for MAXZ in 10 9 8; do
  echo "Running tippecanoe (maxzoom $MAXZ)"
  tippecanoe -f -q -o "$OUT/$FILE" \
    --name="US counties and states (Census cb_${YEAR} 1:500k)" \
    --attribution="U.S. Census Bureau Cartographic Boundary Files" \
    -Z0 -z"$MAXZ" \
    --detect-shared-borders \
    --no-tile-size-limit --no-feature-limit \
    --simplification=2 \
    -L counties:"$WORK/counties.geojson" \
    -L states:"$WORK/states.geojson" \
    -L county_labels:"$WORK/county_labels.geojson"
  SIZE=$(stat -c %s "$OUT/$FILE")
  echo "maxzoom $MAXZ -> $SIZE bytes"
  if [ "$SIZE" -le "$MAX_BYTES" ]; then
    echo "Built $OUT/$FILE ($SIZE bytes, maxzoom $MAXZ)"
    ls -la "$OUT"
    exit 0
  fi
done
echo "Even maxzoom 8 is over the Cloudflare Pages per-file limit ($MAX_BYTES bytes). Serve from R2 instead (see tiles/README.md)." >&2
exit 1
