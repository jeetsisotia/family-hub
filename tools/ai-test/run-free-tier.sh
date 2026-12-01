#!/usr/bin/env bash
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
compiler=${KOTLINC:-$(command -v kotlinc)}
compiler_root=$(cd "$(dirname "$compiler")/.." && pwd)
coroutines_jar=${KOTLIN_COROUTINES_JAR:-$compiler_root/lib/kotlinx-coroutines-core-jvm.jar}
test_dir=$(mktemp -d)
trap 'rm -rf "$test_dir"' EXIT

"$compiler" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/ai/Providers.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/ai/GeminiClient.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/ai/GeminiErrors.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/ai/FreeTierConfirmation.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/platform/PlatformLogic.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/security/AccountSecrets.kt" \
  "$repo_root/tools/ai-test/free-tier-stubs/"*.kt \
  "$repo_root/tools/ai-test/FreeTierEligibilityTest.kt" \
  -cp "$coroutines_jar" -include-runtime -d "$test_dir/free-tier.jar"
java -Dkotlinx.coroutines.io.parallelism=1 -cp "$test_dir/free-tier.jar:$coroutines_jar" FreeTierEligibilityTestKt
