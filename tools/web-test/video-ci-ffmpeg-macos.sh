#!/usr/bin/env bash
# CI fixture tools only. Homebrew no longer bottles current Intel macOS
# FFmpeg; building it from source consumed the entire native test job.
set -euo pipefail
# Usage: "fetch DIR" downloads and verifies once per workflow run, on any
# platform; "install DIR" runs on each Intel Mac and accepts only the exact
# files that job recorded, passed separately as FFMPEG_SHA256/FFPROBE_SHA256.
# "arrived DIR" only tells whether those files came through whole, so that a
# broken download can be fetched again. It accepts nothing: install decides.
mode="${1:-}" share="${2:-}"
[[ ( "$mode" == fetch || "$mode" == install || "$mode" == arrived ) && -n "$share" ]] || { echo 'Usage: fetch|install|arrived DIR' >&2; exit 2; }
digest() {
  if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | awk '{print $1}'
}
if [[ "$mode" == arrived ]]; then
  : "${GITHUB_OUTPUT:?GitHub runner output file required}"
  whole=true
  for tool in ffmpeg ffprobe; do
    if [[ "$tool" == ffmpeg ]]; then expected="${FFMPEG_SHA256:-}"; else expected="${FFPROBE_SHA256:-}"; fi
    [[ -s "$share/$tool" && "$(digest "$share/$tool")" == "$expected" ]] || { whole=false; echo "Not whole: $tool"; }
  done
  # Nothing of a broken download may mix with the next one.
  if [[ "$whole" == false ]]; then rm -f "$share/ffmpeg" "$share/ffprobe"; fi
  printf 'whole=%s\n' "$whole" >> "$GITHUB_OUTPUT"
  exit 0
fi
: "${RUNNER_TEMP:?GitHub runner temporary directory required}"
if [[ "$mode" == install ]]; then
  if [[ "$(uname -s)" != Darwin || "$(uname -m)" != x86_64 ]]; then
    echo 'Signed fixture tools require an Intel macOS runner.' >&2
    exit 1
  fi
  : "${GITHUB_PATH:?GitHub runner path file required}"
  bin="$(mktemp -d "$RUNNER_TEMP/sarah-ffmpeg-bin.XXXXXX")"
  for tool in ffmpeg ffprobe; do
    if [[ "$tool" == ffmpeg ]]; then expected="${FFMPEG_SHA256:-}"; else expected="${FFPROBE_SHA256:-}"; fi
    [[ "$expected" =~ ^[0-9a-f]{64}$ ]] || { echo "No recorded checksum for $tool." >&2; exit 1; }
    cp "$share/$tool" "$bin/$tool"
    [[ "$(digest "$bin/$tool")" == "$expected" ]] || { echo "Checksum mismatch: $tool" >&2; exit 1; }
    chmod 700 "$bin/$tool"
  done
  "$bin/ffmpeg" -version
  "$bin/ffprobe" -version
  printf '%s\n' "$bin" >> "$GITHUB_PATH"
  exit 0
fi
: "${GITHUB_OUTPUT:?GitHub runner output file required}"
version=9.1
base=https://evermeet.cx/ffmpeg
fingerprint=20F6EA3E0CFD6B4C53447A73476C4B611A660874
work="$(mktemp -d "$RUNNER_TEMP/sarah-ffmpeg-verify.XXXXXX")"
trap 'rm -rf "$work"' EXIT
export GNUPGHOME="$work/gnupg"
mkdir -m 700 "$GNUPGHOME"
mkdir -p "$share"
fetch() {
  # Curl on a throttled runner has returned success after a 429 without
  # creating the output file. Verify existence, retry with bounded backoff,
  # and fail before verification/extraction if a download is incomplete.
  local attempt
  for attempt in 1 2 3; do
    if curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
      --connect-timeout 20 --max-time 90 "$1" -o "$2" && [[ -s "$2" ]]; then
      return 0
    fi
    rm -f "$2"
    if [[ "$attempt" != 3 ]]; then sleep "$((attempt*15))"; fi
  done
  printf 'Native fixture download failed after bounded retries: %s\n' "${1##*/}" >&2
  return 1
}
fetch "$base/0x1A660874.asc" "$work/publisher.asc"
gpg --batch --import "$work/publisher.asc"
primary="$(gpg --batch --with-colons --fingerprint --list-keys | awk -F: '$1=="pub"{next_fpr=1;next} $1=="fpr"&&next_fpr{print $10;next_fpr=0}')"
[[ "$primary" == "$fingerprint" ]] || { echo 'Unexpected FFmpeg publisher key.' >&2; exit 1; }
for tool in ffmpeg ffprobe; do
  archive="$work/$tool.zip"
  fetch "$base/$tool-$version.zip" "$archive"
  fetch "$base/$tool-$version.zip.sig" "$archive.sig"
  gpg --batch --no-auto-key-retrieve --verify "$archive.sig" "$archive"
  # Extract the named executable only, never archive-controlled paths.
  unzip -p "$archive" "$tool" > "$work/$tool"
  [[ -s "$work/$tool" ]]
done
# Publish both, or neither.
for tool in ffmpeg ffprobe; do
  cp "$work/$tool" "$share/$tool"
  printf '%s=%s\n' "$tool" "$(digest "$share/$tool")" >> "$GITHUB_OUTPUT"
done
