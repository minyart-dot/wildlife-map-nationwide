#!/usr/bin/env bash
# Temporary (Phase 7 development): data source formats. Removed when Phase 7 is done.
set +e
UA="wildlife-map-pipeline (open data project; github.com/minyart-dot/wildlife-map-nationwide)"
get() { curl -sSL -A "$UA" -m 60 "$@"; }
hdr() { echo; echo "======== $1"; }

hdr "Wildfire Risk to Communities spreadsheet"
get -D /tmp/h -o /tmp/wrc.xlsx "https://wildfirerisk.org/wp-content/uploads/2026/04/wrc_download_20260415.xlsx"; grep -i -E '^(HTTP|content-type|content-length|last-modified)' /tmp/h
pip install -q openpyxl >/dev/null 2>&1
python3 - <<'PY'
import openpyxl
wb = openpyxl.load_workbook('/tmp/wrc.xlsx', read_only=True, data_only=True)
for ws in wb.worksheets:
    print('--- sheet:', ws.title, ws.max_row, 'rows x', ws.max_column, 'cols')
    for i, row in enumerate(ws.iter_rows(values_only=True)):
        print([c for c in row][:30])
        if i >= 5: break
PY

hdr "ECOS pullreports metadata"
for u in \
  "https://ecos.fws.gov/ecp/pullreports/catalog/species/report/species/meta" \
  "https://ecos.fws.gov/ecp/pullreports/catalog/species/report/species/schema" \
  "https://ecos.fws.gov/ecp/pullreports/catalog/species" \
  "https://ecos.fws.gov/ecp/pullreports/catalog/species/report/species/export?format=json&columns=%2Fspecies%40cn%2Cstatus%3B%2Fspecies%2Frange_county%40county_name%2Cfips&limit=3" \
  "https://ecos.fws.gov/ecp/pullreports/catalog/species/report/species/export?format=json&columns=%2Fspecies%40cn%2Cstatus%3B%2Fspecies%2Fcurrent_range_county%40fips&limit=3" ; do
  echo "--- $u"; get "$u" | head -c 900; echo
done
hdr "ECOS county report page scripts (look for the data endpoint)"
get "https://ecos.fws.gov/ecp/report/species-listings-by-current-range-county?fips=48029" | grep -o -i -E '(src|href|url)[=:] *["'"'"'][^"'"'"']*(pullreports|api|json|export|county)[^"'"'"']*' | sort -u | head -30
get "https://ecos.fws.gov/ecp/report/species-listings-by-current-range-county?fips=48029" | grep -o -i -E 'pullreports[^"'"'"' ]*' | sort -u | head -20
exit 0
