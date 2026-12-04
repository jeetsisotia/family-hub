#!/usr/bin/env bash
# Compare a candidate APK with the published build 214 before any emulator work (handover AR-03, FR-01).
# Android installs an update in place only with the same package and signing certificate and a higher
# versionCode. The signer is also the SHA-1 registered for Google sign-in in Firebase.
#
#   tools/family-apk/check-identity.sh <baseline-214.apk> <candidate.apk>
set -euo pipefail

PACKAGE=com.familyhub.app
BASELINE_VERSION=214
# GitHub release asset digest of SARAH-AI-2.1.214.apk (build-214 release, 1 Dec 2026).
BASELINE_SHA256=d41c0e6caba78ce1796f7822830a050ae9d70dfaf2f71a99aa9a8639a8611b21
# Signing certificate of every published build since 2.1.116 (docs/CONTINUATION-REPORT.md).
SIGNER_SHA256=cb209779bc63fc76c9e064b02045f11e6372a5183d889f0b5974bdbe686d576a
SIGNER_SHA1=a07fc102a4b6c6258b7336cf5365ff4bdb82140d

base=$1 cand=$2
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}
bt=$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)
fail() { echo "::error::$1"; echo "CHECK identity: $1: FAIL"; exit 1; }

[ "$(sha256sum "$base" | cut -d' ' -f1)" = "$BASELINE_SHA256" ] || fail "baseline is not the published build 214 APK"

version() { "$bt/aapt2" dump badging "$1" | sed -nE "s/^package: name='([^']+)' versionCode='([0-9]+)'.*/\1 \2/p"; }
# apksigner's labels differ between build-tools versions, so compare the distinct certificate digests it
# prints: exactly one, and it must be the established certificate. Verification itself must succeed.
certificates() { "$bt/apksigner" verify --print-certs "$1" 2>/dev/null; }
digests() { grep -oE "certificate $2 digest: [0-9a-f]+" <<<"$1" | awk '{print $NF}' | sort -u || true; }

read -r bpkg bver <<<"$(version "$base")"
read -r cpkg cver <<<"$(version "$cand")"
[ "$bpkg" = "$PACKAGE" ] && [ "$bver" = "$BASELINE_VERSION" ] || fail "baseline identity is $bpkg $bver"
[ "$cpkg" = "$PACKAGE" ] || fail "candidate package is $cpkg, expected $PACKAGE"
[ "$cver" -gt "$bver" ] || fail "candidate versionCode $cver is not higher than $bver"
for apk in "$base" "$cand"; do
  certs=$(certificates "$apk") || fail "$(basename "$apk") signature does not verify"
  [ "$(digests "$certs" SHA-256)" = "$SIGNER_SHA256" ] || fail "$(basename "$apk") is not signed only with the established certificate"
  [ "$(digests "$certs" SHA-1)" = "$SIGNER_SHA1" ] || fail "$(basename "$apk") SHA-1 differs from the Firebase-registered signer"
done
permissions=$("$bt/aapt2" dump permissions "$cand")
if grep -q 'android.permission.READ_SMS' <<<"$permissions"; then fail "candidate is the SMS edition; validate the standard APK"; fi

echo "CHECK identity: package $cpkg: PASS"
echo "CHECK identity: versionCode $bver -> $cver: PASS"
echo "CHECK identity: one signer, SHA-256 $SIGNER_SHA256, same as build 214: PASS"
echo "CHECK identity: candidate APK SHA-256 $(sha256sum "$cand" | cut -d' ' -f1)"
