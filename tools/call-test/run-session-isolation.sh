#!/usr/bin/env bash
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
COMPILER=${KOTLINC:-$(command -v kotlinc || true)}
if [[ -z "$COMPILER" || ! -x "$COMPILER" ]]; then
  echo 'Set KOTLINC to an installed Kotlin compiler.' >&2
  exit 2
fi
KOTLIN_DIR=$(cd "$(dirname "$COMPILER")/.." && pwd)
COROUTINES=${KOTLIN_COROUTINES_JAR:-$KOTLIN_DIR/lib/kotlinx-coroutines-core-jvm.jar}
if [[ ! -f "$COROUTINES" ]]; then
  echo 'Set KOTLIN_COROUTINES_JAR to the compiler distribution coroutines jar.' >&2
  exit 2
fi
TEST_DIR=$(mktemp -d "${TMPDIR:-/tmp}/familyhub-call-session.XXXXXX")
trap 'rm -rf "$TEST_DIR"' EXIT
CALL_SOURCE=${CALL_MANAGER_SOURCE:-$ROOT/app/src/main/java/com/familyhub/app/calling/CallManager.kt}
"$COMPILER" \
  "$ROOT/app/src/main/java/com/familyhub/app/calling/CallSessionLifetime.kt" \
  "$CALL_SOURCE" \
  "$ROOT/app/src/main/java/com/familyhub/app/calling/CallNotificationScope.kt" \
  "$ROOT/app/src/main/java/com/familyhub/app/calling/GroupCallManager.kt" \
  "$ROOT/app/src/main/java/com/familyhub/app/calling/GroupCallMath.kt" \
  "$ROOT"/tools/call-test/session-stubs/*.kt \
  "$ROOT/tools/call-test/CallSessionIsolationTest.kt" \
  -classpath "$COROUTINES" -include-runtime -d "$TEST_DIR/tests.jar"
mkdir -p "$TEST_DIR/services/META-INF/services"
printf '%s\n' 'callfixture.HarnessMainDispatcherFactory' > "$TEST_DIR/services/META-INF/services/kotlinx.coroutines.internal.MainDispatcherFactory"
jar uf "$TEST_DIR/tests.jar" -C "$TEST_DIR/services" META-INF/services/kotlinx.coroutines.internal.MainDispatcherFactory
java -cp "$TEST_DIR/tests.jar:$COROUTINES" CallSessionIsolationTestKt
