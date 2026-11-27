#!/usr/bin/env bash
# Temporary research job: save official agency page text under research/pages/ and commit it to
# this branch (research material only; not shipped with the site). Removed when done.
set -e
node .github/probe/crawl.mjs
# Texas county regulations (TPWD Outdoor Annual): save the index + two sample county pages raw-ish
mkdir -p research/tpwd
curl -sSL -A "wildlife-map-research" -m 40 "https://tpwd.texas.gov/regulations/outdoor-annual/" -o research/tpwd/outdoor-annual.html || true
grep -o -i -E 'href="[^"]*count[^"]*"' research/tpwd/outdoor-annual.html | sort -u | head -40 > research/tpwd/county-links.txt || true
du -sh research
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add research
git commit -q -m "Research: official agency page text for licence facts (temporary)"
# The branch may have moved while crawling: rebase onto it before pushing.
for i in 1 2 3; do git pull -q --rebase origin "${GITHUB_REF_NAME}" && git push origin HEAD:${GITHUB_REF_NAME} && break; sleep 5; done
