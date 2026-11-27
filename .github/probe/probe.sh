#!/usr/bin/env bash
# Temporary research job, round 2: targeted licence pages -> research/pages2/, committed to this branch.
set -e
node .github/probe/crawl2.mjs
du -sh research/pages2
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add research/pages2
git commit -q -m "Research round 2: targeted licence pages (temporary)"
for i in 1 2 3; do git pull -q --rebase origin "${GITHUB_REF_NAME}" && git push origin HEAD:${GITHUB_REF_NAME} && break; sleep 5; done
