#!/usr/bin/env bash
# Temporary: Lyme (CDC Socrata) + HPAI (USDA dashboard CSV) + Census population formats. Removed when done.
set +e
UA="wildlife-map-pipeline (open data project; github.com/minyart-dot/wildlife-map-nationwide)"
get() { curl -sSL -A "$UA" -m 60 "$@"; }
hdr() { echo; echo "======== $1"; }
hdr "CDC x5j9-wybp metadata"
get "https://data.cdc.gov/api/views/x5j9-wybp.json" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('name')); print('license:',d.get('license'), d.get('licenseId')); print('desc:',(d.get('description') or '')[:900]); print('cols:',[(c['fieldName'],c['dataTypeName']) for c in d.get('columns',[])])"
hdr "CDC sample rows"
get "https://data.cdc.gov/resource/x5j9-wybp.json?\$limit=5"; echo
hdr "CDC grouped by fips,year"
get "https://data.cdc.gov/resource/x5j9-wybp.json?\$select=fips,year,sum(frequency)%20as%20cases&\$group=fips,year&\$order=fips&\$limit=6"; echo
get "https://data.cdc.gov/resource/x5j9-wybp.json?\$select=count(distinct%20fips)%20as%20n,min(fips),max(fips)"; echo
get "https://data.cdc.gov/resource/x5j9-wybp.json?\$select=case_status,count(*)&\$group=case_status"; echo
get "https://data.cdc.gov/resource/x5j9-wybp.json?\$select=fips,state&\$where=length(fips)!=5&\$limit=5"; echo
hdr "HPAI dashboard CSV export"
for u in "https://publicdashboards.dl.usda.gov/t/MRP_PUB/views/VS_Avian_HPAIConfirmedDetections2022/HPAI2022ConfirmedDetections.csv" "https://publicdashboards.dl.usda.gov/t/MRP_PUB/views/VS_Avian_HPAIConfirmedDetections2022/HPAI2022ConfirmedDetections.csv?:showVizHome=no"; do
  get -D /tmp/h -o /tmp/hpai "$u"; echo "$u"; grep -i -E '^(HTTP|content-type|content-length)' /tmp/h; head -c 1200 /tmp/hpai; echo; echo "lines=$(wc -l </tmp/hpai)"; done
hdr "APHIS HPAI page text around dashboard / data notes"
get "https://www.aphis.usda.gov/livestock-poultry-disease/avian/avian-influenza/hpai-detections/commercial-backyard-flocks" | sed -e 's/<[^>]*>/ /g' | tr -s ' \t\n' ' ' | grep -o -i -E '.{150}(download|data table|restricted|need-to-know|disclaimer).{200}' | head -6
hdr "Census county population estimates file"
for y in 2024 2023; do u="https://www2.census.gov/programs-surveys/popest/datasets/2020-$y/counties/totals/co-est$y-alldata.csv"; get -D /tmp/h -o /tmp/pop "$u"; echo "$u"; head -1 /tmp/h; head -c 400 /tmp/pop | tr ',' ' ' | head -c 400; echo; done
exit 0
