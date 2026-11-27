#!/usr/bin/env bash
# Temporary: print the format of each data source so parsers match reality. Removed after Phase 5.
set +e
UA="wildlife-map-pipeline (open data project; github.com/minyart-dot/wildlife-map-nationwide)"
get() { curl -sSL -A "$UA" -m 60 "$@"; }
hdr() { echo; echo "======== $1"; }
L=https://services7.arcgis.com/2C1NQ7u6M6SXoa8p/arcgis/rest/services/PPQ_GIS_Federal_Quarantine_AGOL_EDIT_Feature_Layer_view/FeatureServer/1
for f in Quarantine_Program Quarantine_Status Quarantine_Unit Quarantine_Statewide; do
  hdr "distinct $f"
  get "$L/query?where=1%3D1&outFields=$f&returnDistinctValues=true&returnGeometry=false&f=json" | python3 -c "import sys,json; d=json.load(sys.stdin); print(sorted(str(x['attributes']['$f']) for x in d.get('features',[])))"
done
hdr "IFA rows: count + 6 samples"
W="Quarantine_Program%20LIKE%20%27%25Fire%25%27"
get "$L/query?where=$W&returnCountOnly=true&f=json"; echo
get "$L/query?where=$W&outFields=*&returnGeometry=false&resultRecordCount=6&f=json" | python3 -c "
import sys,json
d=json.load(sys.stdin)
for x in d.get('features',[]): print(json.dumps(x['attributes']))"
hdr "IFA by status/unit/statewide"
get "$L/query?where=$W&outFields=Quarantine_Status,Quarantine_Unit,Quarantine_Statewide,Quarantine_State_Abbr&returnGeometry=false&resultRecordCount=2000&f=json" | python3 -c "
import sys,json,collections
d=json.load(sys.stdin); c=collections.Counter(); s=collections.Counter()
for x in d.get('features',[]):
  a=x['attributes']; c[(a['Quarantine_Status'],a['Quarantine_Unit'],a['Quarantine_Statewide'])]+=1; s[a['Quarantine_State_Abbr']]+=1
print('exceeded:',d.get('exceededTransferLimit')); print(c.most_common()); print(sorted(s.items()))"
hdr "layer max record count / item info"
get "$L?f=json" | python3 -c "import sys,json; d=json.load(sys.stdin); print('maxRecordCount',d.get('maxRecordCount'),'| lastEditDate', (d.get('editingInfo') or {}).get('lastEditDate'), '| desc:', (d.get('description') or '')[:400])"
get "https://www.arcgis.com/sharing/rest/content/items/0b45a3cc214c4abf9be8a783a477a568?f=json" | python3 -c "import sys,json; d=json.load(sys.stdin); print({k:d.get(k) for k in ['title','owner','modified','snippet','accessInformation','licenseInfo','description']})" | head -c 1500
exit 0
