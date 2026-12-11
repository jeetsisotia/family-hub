#!/bin/bash
# Wait for checks on PR $1's head, then squash-merge only if tools/merge/gate.py allows it.
set -u; n=$1; R=jeetsisotia/family-hub; G="$(dirname "$0")/gate.py"
for i in $(seq 1 19); do
  sha=$(gh api repos/$R/pulls/$n -q .head.sha)
  p=$(gh api "repos/$R/commits/$sha/check-runs?per_page=100" -q '[.check_runs[]|select(.status!="completed")]|length')
  t=$(gh api "repos/$R/commits/$sha/check-runs?per_page=100" -q '.total_count')
  [ "$p" = 0 ] && [ "$t" -gt 5 ] && break
  sleep 30
done
gh api "repos/$R/pulls/$n/files?per_page=100" -q '.[].filename' > /tmp/pr-$n-files.txt || rm -f /tmp/pr-$n-files.txt
gh api "repos/$R/commits/$sha/check-runs?per_page=100" | python3 "$G" /tmp/pr-$n-files.txt || exit 1
gh api -X PUT repos/$R/pulls/$n/merge -f merge_method=squash -f sha="$sha" -q .message 2>&1 | tail -1
