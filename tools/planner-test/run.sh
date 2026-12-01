#!/usr/bin/env bash
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
compiler=${KOTLINC:-$(command -v kotlinc)}
test_dir=$(mktemp -d)
trap 'rm -rf "$test_dir"' EXIT

"$compiler" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/security/AccountSecrets.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/platform/PlannerFocusStore.kt" \
  "$repo_root/tools/planner-test/stubs/"*.kt \
  "$repo_root/tools/planner-test/PlannerFocusTest.kt" \
  -include-runtime -d "$test_dir/planner.jar"
java -jar "$test_dir/planner.jar"
