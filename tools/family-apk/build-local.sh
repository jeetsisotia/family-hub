#!/usr/bin/env bash
# Standard APK only. Dependencies and signing configuration must already exist here.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
if [[ ! -f "${DEBUG_KEYSTORE_PATH:-}" || ! -r "$DEBUG_KEYSTORE_PATH" ]]; then
  echo 'Existing authorized local signer required.' >&2
  exit 1
fi
if [[ "${GOOGLE_WEB_CLIENT_ID:-}" != '1070062203046-pfg9qe1rj4nd3u35od3vvqbb3f7cp3lp.apps.googleusercontent.com' ]]; then
  echo 'Existing Google client configuration required.' >&2
  exit 1
fi
if [[ ! "${FH_BUILD_NUMBER:-}" =~ ^[1-9][0-9]{0,9}$ ]] || (( FH_BUILD_NUMBER <= 214 || FH_BUILD_NUMBER > 2100000000 )); then
  echo 'Set a valid Android version code higher than 214.' >&2
  exit 1
fi
# Use an absolute signer path; Gradle may resolve relative paths in another directory.
export DEBUG_KEYSTORE_PATH="$(realpath -- "$DEBUG_KEYSTORE_PATH")"
exec gradle --offline --no-build-cache --no-scan --no-daemon :app:assembleDebug
