#!/usr/bin/env bash
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
compiler=${KOTLINC:-$(command -v kotlinc)}
test_dir=$(mktemp -d)
trap 'rm -rf "$test_dir"' EXIT

"$compiler" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/platform/PlatformLogic.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/platform/ApprovalExecutionRules.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/platform/FamilyReadGate.kt" \
  "$repo_root/tools/platform-test/ApprovalExecutionTest.kt" \
  -include-runtime -d "$test_dir/approvals.jar"
java -jar "$test_dir/approvals.jar"
