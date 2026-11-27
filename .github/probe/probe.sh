#!/usr/bin/env bash
# Temporary: print the format of each data source so parsers match reality. Removed after Phase 5.
set +e
UA="wildlife-map-pipeline (open data project; github.com/minyart-dot/wildlife-map-nationwide)"
get() { curl -sSL -A "$UA" -m 60 "$@"; }
hdr() { echo; echo "======== $1"; }

hdr "PPQ IFA web map item + data"
get "https://www.arcgis.com/sharing/rest/content/items/0b45a3cc214c4abf9be8a783a477a568?f=json" | python3 -c "import sys,json; d=json.load(sys.stdin); print({k:d.get(k) for k in ['title','owner','modified','snippet','accessInformation','licenseInfo']})"
get "https://www.arcgis.com/sharing/rest/content/items/0b45a3cc214c4abf9be8a783a477a568/data?f=json" > /tmp/wm.json
python3 - <<'PY'
import json
d=json.load(open('/tmp/wm.json'))
def walk(layers, depth=0):
    for l in layers:
        print('  '*depth, '-', l.get('title'), '|', l.get('url'), '|', l.get('itemId'))
        walk(l.get('layers',[]), depth+1)
walk(d.get('operationalLayers',[]))
PY
for u in $(python3 -c "import json; d=json.load(open('/tmp/wm.json')); print(' '.join(l['url'] for l in d.get('operationalLayers',[]) if l.get('url')))"); do
  hdr "layer $u"
  get "$u?f=json" | python3 -c "import sys,json; d=json.load(sys.stdin); print('name:',d.get('name'),'| type:',d.get('type'),'| geom:',d.get('geometryType')); print('fields:',[ (f['name'],f['type']) for f in d.get('fields',[])]); print('layers:',[(l['id'],l['name']) for l in d.get('layers',[])])"
  get "$u/query?where=1%3D1&returnCountOnly=true&f=json"; echo
  get "$u/query?where=1%3D1&outFields=*&returnGeometry=false&resultRecordCount=5&f=json" | head -c 2500; echo
done

hdr "APHIS IFA page links"
get "https://www.aphis.usda.gov/plant-pests-diseases/ifa" | grep -o -i -E 'href="[^"]*"' | grep -i -E 'quarantin|regulat|map|list|pdf|xlsx|csv|federal-order|county' | sort -u | head -40
get "https://www.aphis.usda.gov/plant-pests-diseases/ifa" | sed -e 's/<[^>]*>/ /g' | tr -s ' \t\n' ' ' | grep -o -i -E '.{200}quarantin.{300}' | head -5

hdr "TAHC NWS feature service"
S=https://services1.arcgis.com/9Astik9VqLUMFtxK/arcgis/rest/services/NWS_Zones_and_Areas_PUBLIC_VIEW/FeatureServer
get "$S?f=json" | python3 -c "import sys,json; d=json.load(sys.stdin); print([(l['id'],l['name']) for l in d.get('layers',[])])"
get "$S/0?f=json" | python3 -c "import sys,json; d=json.load(sys.stdin); print('fields:',[(f['name'],f['type']) for f in d.get('fields',[])])"
get "$S/0/query?where=1%3D1&outFields=*&returnGeometry=false&f=json" | head -c 2000; echo

hdr "USGS data catalog search CWD"
get "https://data.usgs.gov/datacatalog/api/search?q=chronic%20wasting%20disease%20county" | head -c 1500; echo
exit 0
