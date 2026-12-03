#!/usr/bin/env bash
# Seal or unseal APKs passed between Build APK jobs (handover AR-03).
#
# Workflow artifacts on this public repository can be downloaded by any signed-in GitHub user, so a signed
# family APK must not be uploaded as a readable artifact. Each run derives its own AES-256 key from the run
# ID and the signing-keystore secret, which only this repository's workflow jobs can read. The key is
# masked in logs and never written to disk. Without the secret, the sealed artifact is unreadable.
#
#   DEBUG_KEYSTORE_BASE64=... tools/family-apk/seal.sh seal   <out-dir> <apk>...
#   DEBUG_KEYSTORE_BASE64=... tools/family-apk/seal.sh unseal <sealed-dir> <out-dir> <apk-name>...
set -euo pipefail
umask 077

: "${DEBUG_KEYSTORE_BASE64:?the signing-keystore secret is required}"
: "${GITHUB_RUN_ID:?run inside GitHub Actions}"
key=$(printf 'sarah-apk-seal-v1\n%s\n%s\n' "$GITHUB_RUN_ID" "$DEBUG_KEYSTORE_BASE64" | sha256sum | cut -d' ' -f1)
[ -n "${GITHUB_ACTIONS:-}" ] && echo "::add-mask::$key"
export APK_SEAL="$key"
cipher=(-aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -pass env:APK_SEAL)

mode=${1:-}; shift || true
case "$mode" in
  seal)
    out=$1; shift
    mkdir -p "$out"; : > "$out/SHA256SUMS"
    for apk in "$@"; do
      name=$(basename "$apk")
      openssl enc -e "${cipher[@]}" -salt -in "$apk" -out "$out/$name.sealed"
      (cd "$(dirname "$apk")" && sha256sum "$name") >> "$out/SHA256SUMS"
    done
    echo "Sealed $# APK(s):"; cat "$out/SHA256SUMS"
    ;;
  unseal)
    sealed=$1 out=$2; shift 2
    mkdir -p "$out"
    for name in "$@"; do
      openssl enc -d "${cipher[@]}" -in "$sealed/$name.sealed" -out "$out/$name"
      expected=$(awk -v n="$name" '$2 == n { print $1 }' "$sealed/SHA256SUMS")
      actual=$(sha256sum "$out/$name" | cut -d' ' -f1)
      [ -n "$expected" ] && [ "$expected" = "$actual" ] || { echo "::error::$name does not match the digest recorded by the build job"; exit 1; }
      echo "Unsealed $name ($actual)"
    done
    ;;
  *) echo "usage: seal.sh seal <out-dir> <apk>... | unseal <sealed-dir> <out-dir> <apk-name>..." >&2; exit 2 ;;
esac
