#!/usr/bin/env bash
# Temporary: find Lyme (CDC) and HPAI (USDA APHIS) county data sources. Removed when done.
set +e
UA="wildlife-map-pipeline (open data project; github.com/minyart-dot/wildlife-map-nationwide)"
get() { curl -sSL -A "$UA" -m 45 "$@"; }
st() { printf '%-4s %s\n' "$(curl -sSL -A "$UA" -m 30 -o /tmp/b -w '%{http_code}' "$1")" "$1"; grep -o -i '<title>[^<]*' /tmp/b | head -1; }
hdr() { echo; echo "======== $1"; }

hdr "CDC Lyme pages"
for u in https://www.cdc.gov/lyme/data-research/facts-stats/index.html https://www.cdc.gov/lyme/data-research/facts-stats/lyme-disease-case-map.html https://www.cdc.gov/lyme/data-research/facts-stats/surveillance-data-1.html ; do st "$u"; get "$u" | grep -o -i -E 'href="[^"]*\.(csv|xlsx|zip)[^"]*"' | sort -u | head -10; done
hdr "data.cdc.gov catalog search: lyme county"
get "https://data.cdc.gov/api/catalog/v1?q=lyme%20county&limit=10" | python3 -c "import sys,json; d=json.load(sys.stdin); [print(r['resource']['id'],'|',r['resource']['name'],'|',r['resource'].get('updatedAt'),'|',(r['resource'].get('columns_name') or [])[:12]) for r in d.get('results',[])]"

hdr "APHIS HPAI pages"
for u in https://www.aphis.usda.gov/livestock-poultry-disease/avian/avian-influenza/hpai-detections/commercial-backyard-flocks https://www.aphis.usda.gov/livestock-poultry-disease/avian/avian-influenza/hpai-detections/wild-birds https://www.aphis.usda.gov/livestock-poultry-disease/avian/avian-influenza/hpai-detections ; do st "$u"; get "$u" | grep -o -i -E 'href="[^"]*\.(csv|xlsx|zip)[^"]*"|https://[a-z0-9.]*(tableau|arcgis|publicdashboards)[^" ]*' | sort -u | head -10; done
hdr "ArcGIS search: HPAI detections"
get "https://www.arcgis.com/sharing/rest/search?f=json&num=12&q=HPAI%20detections%20county%20USDA" | python3 -c "import sys,json; d=json.load(sys.stdin); [print(r['type'],'|',r['title'],'|',r['owner'],'|',r.get('url'),'|',r['id']) for r in d.get('results',[])]"
exit 0
