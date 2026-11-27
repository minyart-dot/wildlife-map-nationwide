#!/usr/bin/env bash
# Temporary bootstrap: fetch the first real snapshots for automated layers and push them to the
# branch bootstrap/data (never to a working branch). Removed after Phase 5.
set -e
npm ci --silent
node pipeline/fetch.mjs drought screwworm
node pipeline/run.mjs drought screwworm --review
cat pipeline/last-run.md | head -40
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git switch -c bootstrap/data
git add pipeline/raw data
git commit -m "Bootstrap snapshots: drought, screwworm" -q
git push -f origin bootstrap/data
