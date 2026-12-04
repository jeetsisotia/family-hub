#!/usr/bin/env bash
# Privacy and consent tests for the optional PostHog diagnostics (PR #117). Offline; needs kotlinc and python3.
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
compiler=${KOTLINC:-$(command -v kotlinc)}
analytics=$repo_root/app/src/main/java/com/familyhub/app/core/analytics
here=$repo_root/tools/telemetry-test
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

"$compiler" "$analytics/DiagnosticsPolicy.kt" "$here/DiagnosticsPolicyTest.kt" -include-runtime -d "$work/policy.jar" 2>&1 | grep -v '^warning' || true
java -jar "$work/policy.jar"

"$compiler" "$analytics/DiagnosticsPolicy.kt" "$analytics/PosthogTelemetry.kt" \
  "$repo_root/app/src/main/java/com/familyhub/app/core/security/AccountSecrets.kt" \
  "$here"/stubs/*.kt "$here/PosthogTelemetryTest.kt" -include-runtime -d "$work/flow.jar" 2>&1 | grep -v '^warning' || true
java -cp "$work/flow.jar" PosthogTelemetryTestKt

python3 "$here/test_static_guards.py"
