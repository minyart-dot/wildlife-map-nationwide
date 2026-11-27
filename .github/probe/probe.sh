#!/usr/bin/env bash
# Temporary: print the format of each data source so parsers match reality. Removed after Phase 5.
set +e
UA="wildlife-map-pipeline (open data project; github.com/minyart-dot/wildlife-map-nationwide)"
get() { curl -sSL -A "$UA" -m 60 "$@"; }
hdr() { echo; echo "======== $1"; }

hdr "ScienceBase item json"
get -o /tmp/sb.json -w "status=%{http_code}\n" "https://www.sciencebase.gov/catalog/item/58068050e4b0824b2d1d415d?format=json"; head -c 300 /tmp/sb.json; echo

hdr "ArcGIS Online search: CWD county"
get "https://www.arcgis.com/sharing/rest/search?f=json&num=15&q=chronic%20wasting%20disease%20county" | python3 -c "import sys,json; d=json.load(sys.stdin); [print(r['type'],'|',r['title'],'|',r['owner'],'|',r.get('url'),'|',r['id'],'|',r.get('modified')) for r in d.get('results',[])]"

hdr "ArcGIS Online search: imported fire ant quarantine"
get "https://www.arcgis.com/sharing/rest/search?f=json&num=15&q=imported%20fire%20ant%20quarantine" | python3 -c "import sys,json; d=json.load(sys.stdin); [print(r['type'],'|',r['title'],'|',r['owner'],'|',r.get('url'),'|',r['id']) for r in d.get('results',[])]"

hdr "ArcGIS Online search: screwworm"
get "https://www.arcgis.com/sharing/rest/search?f=json&num=15&q=screwworm" | python3 -c "import sys,json; d=json.load(sys.stdin); [print(r['type'],'|',r['title'],'|',r['owner'],'|',r.get('url'),'|',r['id']) for r in d.get('results',[])]"

hdr "APHIS old IFA URL"
get -o /dev/null -w "status=%{http_code} final=%{url_effective}\n" "http://www.aphis.usda.gov/aphis/ourfocus/planthealth/plant-pest-and-disease-programs/pests-and-diseases/imported-fire-ants/ct_imported_fire_ants"
hdr "APHIS sitemap fire-ant links"
for i in 1 2 3 4; do get "https://www.aphis.usda.gov/sitemap.xml?page=$i"; done | grep -o -i '<loc>[^<]*fire-ant[^<]*</loc>' | sort -u | head -20
for u in https://www.aphis.usda.gov/plant-pests-diseases/imported-fire-ant https://www.aphis.usda.gov/plant-pests-diseases/fire-ants https://www.aphis.usda.gov/plant-pests-diseases/imported-fire-ant/quarantine; do echo "$u -> $(get -o /dev/null -w '%{http_code}' "$u")"; done

hdr "TAHC NWS page"
get "https://www.tahc.texas.gov/emergency/nws.html" | sed -e 's/<[^>]*>/ /g' | tr -s ' \t' ' ' | grep -v '^\s*$' | head -120
get "https://www.tahc.texas.gov/emergency/nws.html" | grep -o -i -E 'href="[^"]*"' | grep -i -E 'nws|screw|pdf|map|zone|county' | sort -u | head -40
exit 0
