#!/usr/bin/env bash
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
compiler=${KOTLINC:-$(command -v kotlinc)}
compiler_root=$(cd "$(dirname "$compiler")/.." && pwd)
coroutines_jar=${KOTLIN_COROUTINES_JAR:-$compiler_root/lib/kotlinx-coroutines-core-jvm.jar}
test_dir=$(mktemp -d)
trap 'rm -rf "$test_dir"' EXIT

"$compiler" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/platform/ApprovalExecutionLifetime.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/platform/ApprovalExecutionRules.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/platform/PlatformLogic.kt" \
  "$repo_root/tools/security-test/ApprovalLifetimeTest.kt" \
  -cp "$coroutines_jar" -include-runtime -d "$test_dir/approval-lifetime.jar"
java -cp "$test_dir/approval-lifetime.jar:$coroutines_jar" ApprovalLifetimeTestKt
