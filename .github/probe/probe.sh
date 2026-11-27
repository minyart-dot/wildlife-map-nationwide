#!/usr/bin/env bash
# Temporary (Phase 7): verify state agency URLs and edge-case link patterns. Removed when Phase 7 is done.
set +e
UA="wildlife-map-pipeline (open data project; github.com/minyart-dot/wildlife-map-nationwide)"
chk() { local code final title; code=$(curl -sSL -A "$UA" -m 30 -o /tmp/b -w '%{http_code} %{url_effective}' "$1"); title=$(grep -o -i '<title>[^<]*' /tmp/b | head -1 | sed 's/<title>//' | tr -s ' \n\t' ' ' | cut -c1-70); echo "$2|$code|$title"; }
echo "======== state agencies (key|kind|status final_url|title)"
node -e '
const a=require("./packages/layers/src/state-agencies.json");
for (const [st,e] of Object.entries(a)) { if (e.home) console.log(st+"|home "+e.home); if (e.regulations) console.log(st+"|regs "+e.regulations); }' | while IFS='|' read -r st rest; do kind=${rest%% *}; url=${rest#* }; chk "$url" "$st|$kind"; done
echo "======== edge cases"
chk "https://droughtmonitor.unl.edu/CurrentMap/StateDroughtMonitor.aspx?DC" "DC drought"
chk "https://ecos.fws.gov/ecp/report/species-listings-by-current-range-county?fips=09110" "CT ecos 09110"
chk "https://wildfirerisk.org/explore/overview/09/09110/" "CT wrc 09110"
chk "https://wildfirerisk.org/explore/overview/09/09001/" "CT wrc 09001"
curl -sSL -A "$UA" -m 30 "https://wildfirerisk.org/explore/overview/09/09110/" | sed -e 's/<[^>]*>/ /g' | tr -s ' \n\t' ' ' | grep -o -i -E '.{0,60}(Capitol|Planning Region|not found|no data).{0,60}' | head -3
exit 0
