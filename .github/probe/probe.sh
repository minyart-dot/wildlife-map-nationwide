#!/usr/bin/env bash
# Temporary (Phase 7 development): check link patterns and data sources. Removed when Phase 7 is done.
set +e
UA="wildlife-map-pipeline (open data project; github.com/minyart-dot/wildlife-map-nationwide)"
get() { curl -sSL -A "$UA" -m 45 "$@"; }
st() { printf '%-4s %s\n' "$(curl -sSL -A "$UA" -m 30 -o /tmp/b -w '%{http_code}' "$1")" "$1"; grep -o -i '<title>[^<]*' /tmp/b | head -1; }
hdr() { echo; echo "======== $1"; }

hdr "Link patterns"
st "https://ecos.fws.gov/ecp/report/species-listings-by-current-range-county?fips=48029"
st "https://ecos.fws.gov/ipac/"
st "https://wildfirerisk.org/explore/overview/48/48029/"
st "https://wildfirerisk.org/explore/risk-to-homes/48/48029/"
st "https://droughtmonitor.unl.edu/CurrentMap/StateDroughtMonitor.aspx?TX"
st "https://www.eddmaps.org/"
st "https://www.usgs.gov/programs/gap-analysis-project/science/pad-us-data-overview"
st "https://www.usgs.gov/tools/pad-us-viewer"

hdr "ECOS county page content (Bexar)"
get "https://ecos.fws.gov/ecp/report/species-listings-by-current-range-county?fips=48029" | sed -e 's/<[^>]*>/ /g' | tr -s ' \t\n' ' ' | head -c 1500; echo
hdr "ECOS pullreports: species catalog columns mentioning county"
get "https://ecos.fws.gov/ecp/pullreports/catalog/species/report/species/columns" | head -c 300; echo
get "https://ecos.fws.gov/ecp/report/adhocDocumentation?catalogId=species&reportId=species" | sed -e 's/<[^>]*>/ /g' | tr -s ' \t\n' ' ' | grep -o -i -E '.{80}count(y|ies).{120}' | head -12
hdr "ECOS export try"
get "https://ecos.fws.gov/ecp/pullreports/catalog/species/report/species/export?format=json&columns=%2Fspecies%40cn%2Csn%2Cstatus%2Clisting_date&filter=%2Fspecies%40status%20in%20(%27Endangered%27%2C%27Threatened%27)&limit=3" | head -c 1200; echo

hdr "Wildfire Risk to Communities download page links"
get "https://wildfirerisk.org/download/" | grep -o -i -E 'href="[^"]*"' | grep -i -E 'xlsx|csv|zip|rds|archive|download|data' | sort -u | head -40
get "https://wildfirerisk.org/download/" | sed -e 's/<[^>]*>/ /g' | tr -s ' \t\n' ' ' | grep -o -i -E '.{100}(county|counties).{200}' | head -6

hdr "State agency regulation pages (sample)"
for u in https://tpwd.texas.gov/regulations/outdoor-annual/ https://myfwc.com/hunting/regulations/ https://wildlife.ca.gov/Regulations https://www.eregulations.com/ https://huntfish.mdc.mo.gov/hunting-trapping/regulations ; do st "$u"; done
exit 0
