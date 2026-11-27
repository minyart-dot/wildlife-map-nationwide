#!/usr/bin/env bash
# Temporary (Phase 7): fetch first snapshots for wildfire + endangered and upload them as a run
# artifact (no branch is pushed). Removed when Phase 7 is done.
set +e
npm ci --silent
node pipeline/fetch.mjs wildfire endangered; echo "fetch exit=$?"
node pipeline/run.mjs wildfire endangered --review; echo "run exit=$?"
head -12 pipeline/last-run.md
ls -la pipeline/raw/wildfire pipeline/raw/endangered data | head -30
for f in data/wildfire.*.json data/endangered.*.json; do [ -f "$f" ] && echo "$f gz=$(gzip -9c "$f" | wc -c)"; done
mkdir -p /tmp/out && cp -r pipeline/raw/wildfire pipeline/raw/endangered /tmp/out/ 2>/dev/null
exit 0
