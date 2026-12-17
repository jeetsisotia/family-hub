#!/usr/bin/env bash
# Compare a candidate APK with a pinned published build before any emulator work (handover AR-03, FR-01).
# Android installs an update in place only with the same package and signing certificate and a higher
# versionCode. The signer is also the SHA-1 registered for Google sign-in in Firebase.
#
#   tools/family-apk/check-identity.sh <baseline.apk> <candidate.apk> [baseline-build] [baseline-edition] [candidate-edition]
set -euo pipefail

PACKAGE=com.familyhub.app
base=$1 cand=$2
BASELINE_VERSION=${3:-214}
EDITION=${4:-standard}
CANDIDATE_EDITION=${5:-$EDITION}
case "$CANDIDATE_EDITION" in standard|sms) ;; *) echo "::error::Unsupported candidate edition"; exit 2 ;; esac
# GitHub Release asset digests for the supported upgrade paths.
case "$BASELINE_VERSION:$EDITION" in
  214:standard) BASELINE_SHA256=d41c0e6caba78ce1796f7822830a050ae9d70dfaf2f71a99aa9a8639a8611b21 ;;
  262:standard) BASELINE_SHA256=293336af41b824beb3227fa324059b8570081092cdae55b882556bcf3f2d1419 ;;
  262:sms) BASELINE_SHA256=0f02e33b2b12ba8149a2f3b20cd501f3c6a3a44439717f111911a4f347440ce4 ;;
  269:sms) BASELINE_SHA256=1873d8039efd32ba1c7ab0593b2e2e8f403edcf4245e0a66dca79c41aa9a2ffe ;;
  269:standard) BASELINE_SHA256=96b683f08b446f98391e50ecda8b6f9e5417b7078ddad1726fa29dc243ec1d76 ;;
  277:sms) BASELINE_SHA256=2a673bc68bf1b2dcdd2db2478a507ed89356c85c226c4fffd40916925273a18f ;;
  281:sms) BASELINE_SHA256=822aa4269272dbb81c227d7319573d5290a3f73bab675af2f5b13e7a62532d7b ;;
  286:sms) BASELINE_SHA256=61f4fc7126dcd228fc4a0dc504bf1d759f33eb89ef06c881f004e10a4f8d88af ;;
  290:sms) BASELINE_SHA256=83e85bf933ec8ee5586aad313d6fbfc3df6177f6a6bf41dadcefcbffe3611142 ;;
  298:sms) BASELINE_SHA256=1e7a4ce2de2b126441fc5d145ee04b5047d36f2510d726378bbf7a3322b5da9f ;;
  300:sms) BASELINE_SHA256=81bcf825e14f263a58eb07ea8765a3d2111acbb6ef78f1d597662bb85a19df19 ;;
  344:sms) BASELINE_SHA256=0dbec6f6c1120dab47b036fad1f00549631958c6c618c8c559a3d2c71867081c ;;
  *) echo "::error::Unsupported baseline build or APK edition"; exit 2 ;;
esac

# Signing certificate of every published build since 2.1.116 (docs/CONTINUATION-REPORT.md).
SIGNER_SHA256=cb209779bc63fc76c9e064b02045f11e6372a5183d889f0b5974bdbe686d576a
SIGNER_SHA1=a07fc102a4b6c6258b7336cf5365ff4bdb82140d

sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}
bt=$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)
fail() { echo "::error::$1"; echo "CHECK identity: $1: FAIL"; exit 1; }

[ "$(sha256sum "$base" | cut -d' ' -f1)" = "$BASELINE_SHA256" ] || fail "baseline bytes differ from published Build $BASELINE_VERSION ($EDITION)"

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
  expected_edition=$EDITION
  if [ "$apk" = "$cand" ]; then expected_edition=$CANDIDATE_EDITION; fi
  permissions=$("$bt/aapt2" dump permissions "$apk")
  if grep -q 'android.permission.READ_SMS' <<<"$permissions"; then
    [ "$expected_edition" = sms ] || fail "$(basename "$apk") unexpectedly declares READ_SMS"
  else
    [ "$expected_edition" = standard ] || fail "$(basename "$apk") is missing READ_SMS for the SMS edition"
  fi
done

echo "CHECK identity: package $cpkg: PASS"
echo "CHECK identity: versionCode $bver -> $cver: PASS"
echo "CHECK identity: one signer, SHA-256 $SIGNER_SHA256, same as Build $BASELINE_VERSION ($EDITION): PASS"
echo "CHECK identity: candidate APK SHA-256 $(sha256sum "$cand" | cut -d' ' -f1)"
