#!/usr/bin/env bash
# CI fixture tools only. Homebrew no longer bottles current Intel macOS
# FFmpeg; building it from source consumed the entire native test job.
set -euo pipefail
if command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null; then
  ffmpeg -version
  ffprobe -version
  exit 0
fi
if [[ "$(uname -s)" != Darwin || "$(uname -m)" != x86_64 ]]; then
  echo 'Signed fixture fallback requires an Intel macOS runner.' >&2
  exit 1
fi
: "${RUNNER_TEMP:?GitHub runner temporary directory required}"
: "${GITHUB_PATH:?GitHub runner path file required}"
version=9.1
base=https://evermeet.cx/ffmpeg
fingerprint=20F6EA3E0CFD6B4C53447A73476C4B611A660874
work="$(mktemp -d "$RUNNER_TEMP/sarah-ffmpeg-verify.XXXXXX")"
trap 'rm -rf "$work"' EXIT
export GNUPGHOME="$work/gnupg"
mkdir -m 700 "$GNUPGHOME"
bin="$(mktemp -d "$RUNNER_TEMP/sarah-ffmpeg-bin.XXXXXX")"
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
  unzip -p "$archive" "$tool" > "$bin/$tool"
  [[ -s "$bin/$tool" ]]
  chmod 700 "$bin/$tool"
done
"$bin/ffmpeg" -version
"$bin/ffprobe" -version
printf '%s\n' "$bin" >> "$GITHUB_PATH"
