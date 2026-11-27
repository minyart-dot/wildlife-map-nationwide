#!/usr/bin/env bash
# Temporary research job: TPWD county season pages -> research/tpwd/ (text), committed to this branch.
set -e
node .github/probe/tpwd.mjs
du -sh research/tpwd
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add research/tpwd
git commit -q -m "Research: TPWD county hunting-season pages (temporary)"
for i in 1 2 3; do git pull -q --rebase origin "${GITHUB_REF_NAME}" && git push origin HEAD:${GITHUB_REF_NAME} && break; sleep 5; done
