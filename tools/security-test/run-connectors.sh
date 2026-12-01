#!/usr/bin/env bash
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
compiler=${KOTLINC:-$(command -v kotlinc)}
compiler_root=$(cd "$(dirname "$compiler")/.." && pwd)
coroutines_jar=${KOTLIN_COROUTINES_JAR:-$compiler_root/lib/kotlinx-coroutines-core-jvm.jar}
test_dir=$(mktemp -d)
trap 'rm -rf "$test_dir"' EXIT

"$compiler" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/connectors/TokenConnectors.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/security/AccountSecrets.kt" \
  "$repo_root/tools/security-test/connector-stubs/Context.kt" \
  "$repo_root/tools/security-test/connector-stubs/SessionVault.kt" \
  "$repo_root/tools/security-test/connector-stubs/JsonFixtures.kt" \
  "$repo_root/tools/security-test/TokenConnectorsTest.kt" \
  -cp "$coroutines_jar" -include-runtime -d "$test_dir/connectors.jar"
java -Dkotlinx.coroutines.io.parallelism=1 -cp "$test_dir/connectors.jar:$coroutines_jar" TokenConnectorsTestKt
