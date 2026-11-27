#!/usr/bin/env bash
# Temporary: print the format of each data source so parsers match reality. Removed after Phase 5.
set +e
UA="wildlife-map-pipeline (open data project; github.com/minyart-dot/wildlife-map-nationwide)"
show() { echo; echo "======== $1"; echo "URL: $2"; curl -sSL -A "$UA" -m 60 -D /tmp/h -o /tmp/b "$2"; echo "exit=$? status=$(head -1 /tmp/h)"; grep -i -E '^(content-type|content-length|location):' /tmp/h; echo "bytes=$(wc -c </tmp/b)"; head -c "${3:-1500}" /tmp/b; echo; }

# --- Drought (USDM data services) ---
show "USDM county categorical TX" "https://usdmdataservices.unl.edu/api/CountyStatistics/GetDroughtSeverityStatisticsByAreaPercent?aoi=TX&startdate=11/18/2026&enddate=11/25/2026&statisticsType=2" 1200
show "USDM county categorical US" "https://usdmdataservices.unl.edu/api/CountyStatistics/GetDroughtSeverityStatisticsByAreaPercent?aoi=us&startdate=11/18/2026&enddate=11/25/2026&statisticsType=2" 800
curl -sSL -A "$UA" -m 90 -H "Accept: text/csv" "https://usdmdataservices.unl.edu/api/CountyStatistics/GetDroughtSeverityStatisticsByAreaPercent?aoi=us&startdate=11/18/2026&enddate=11/25/2026&statisticsType=2" -o /tmp/us.csv; echo "US csv bytes=$(wc -c </tmp/us.csv) lines=$(wc -l </tmp/us.csv)"; head -3 /tmp/us.csv

# --- CWD (USGS data release) ---
show "CWD DOI" "https://doi.org/10.5066/P9HQKKFO" 600
show "CWD sciencebase search" "https://www.sciencebase.gov/catalog/items?q=10.5066/P9HQKKFO&format=json&fields=title,files,distributionLinks,webLinks,dates" 4000

# --- Imported fire ant (7 CFR 301.81-3) ---
show "eCFR 301.81-3 structure" "https://www.ecfr.gov/api/versioner/v1/structure/current/title-7.json?part=301&section=301.81-3" 800
show "eCFR 301.81-3 full (current)" "https://www.ecfr.gov/api/renderer/v1/content/enhanced/current/title-7?part=301&section=301.81-3" 6000
show "APHIS IFA page" "https://www.aphis.usda.gov/plant-pests-diseases/imported-fire-ants" 300
curl -sSL -A "$UA" -m 60 "https://www.aphis.usda.gov/plant-pests-diseases/imported-fire-ants" | grep -o -i -E 'href="[^"]*(quarantine|regulated|federal-order|map)[^"]*"' | sort -u | head -40

# --- New World screwworm (TAHC) ---
show "TAHC home" "https://www.tahc.texas.gov/" 200
curl -sSL -A "$UA" -m 60 "https://www.tahc.texas.gov/" | grep -o -i -E 'href="[^"]*(screwworm|nws)[^"]*"' | sort -u | head -30
show "APHIS NWS" "https://www.aphis.usda.gov/livestock-poultry-disease/cattle/ticks/screwworm" 200
curl -sSL -A "$UA" -m 60 "https://www.aphis.usda.gov/livestock-poultry-disease/cattle/ticks/screwworm" | grep -o -i -E 'href="[^"]*(screwworm|nws|case|detection)[^"]*"' | sort -u | head -30
exit 0
