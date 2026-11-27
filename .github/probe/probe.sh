#!/usr/bin/env bash
# Temporary (Phase 7): fetch first wildfire + endangered snapshots and commit ONLY the raw snapshot
# files to this working branch. Removed when Phase 7 is done.
set -e
npm ci --silent
node pipeline/fetch.mjs wildfire endangered
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add pipeline/raw/wildfire pipeline/raw/endangered
git commit -q -m "First source snapshots: wildfire (USFS WRC), endangered (USFWS ECOS)"
git push origin HEAD:${GITHUB_REF_NAME}
