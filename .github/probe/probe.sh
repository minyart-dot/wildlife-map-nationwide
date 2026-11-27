#!/usr/bin/env bash
# Temporary: fetch the first Lyme snapshot and commit ONLY that raw snapshot to this branch.
set -e
npm ci --silent
node pipeline/fetch.mjs lyme
node pipeline/run.mjs lyme | tail -2
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add pipeline/raw/lyme
git commit -q -m "First source snapshot: lyme (CDC + Census population)"
git push origin HEAD:${GITHUB_REF_NAME}
