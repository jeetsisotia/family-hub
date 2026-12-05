#!/usr/bin/env bash
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
compiler=${KOTLINC:-$(command -v kotlinc)}
compiler_root=$(cd "$(dirname "$compiler")/.." && pwd)
coroutines_jar=${KOTLIN_COROUTINES_JAR:-$compiler_root/lib/kotlinx-coroutines-core-jvm.jar}
test_dir=$(mktemp -d)
trap 'rm -rf "$test_dir"' EXIT

"$compiler" \
  "$repo_root/app/src/main/java/com/familyhub/app/data/remote/AuthRepository.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/data/remote/PushHooks.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/calling/CallSessionLifetime.kt" \
  "$repo_root/tools/call-test/auth-stubs/"*.kt \
  "$repo_root/tools/call-test/AuthIsolationTest.kt" \
  -cp "$coroutines_jar" -include-runtime -d "$test_dir/auth-isolation.jar"
java -cp "$test_dir/auth-isolation.jar:$coroutines_jar" AuthIsolationTestKt
