#!/usr/bin/env bash
# Temporary: print the format of each data source so parsers match reality. Removed after Phase 5.
set +e
UA="wildlife-map-pipeline (open data project; github.com/minyart-dot/wildlife-map-nationwide)"
get() { curl -sSL -A "$UA" -m 60 "$@"; }
hdr() { echo; echo "======== $1"; }
sudo apt-get install -y -qq poppler-utils >/dev/null 2>&1; pdftotext -v 2>&1 | head -1
hdr "APHIS federal IFA quarantine PDF"
get -D /tmp/h -o /tmp/ifa.pdf "https://www.aphis.usda.gov/sites/default/files/federal-imported-fire-ant-quarantine.pdf"; grep -i -E '^(HTTP|content-type|content-length|last-modified)' /tmp/h
pdfinfo /tmp/ifa.pdf | head -20
pdftotext -layout /tmp/ifa.pdf /tmp/ifa.txt; echo "lines=$(wc -l </tmp/ifa.txt)"
sed -n '1,140p' /tmp/ifa.txt
echo "..."; echo "---- lines mentioning Texas / partial / portion:"; grep -n -i -E 'texas|portion|partial|part of|that portion' /tmp/ifa.txt | head -30
echo "---- tail:"; tail -40 /tmp/ifa.txt
hdr "Federal Register 2026-18616 (Sept 2026 quarantine notice)"
get "https://www.federalregister.gov/api/v1/documents/2026-18616.json?fields[]=title&fields[]=publication_date&fields[]=abstract&fields[]=raw_text_url&fields[]=pdf_url" | head -c 1500; echo
exit 0
