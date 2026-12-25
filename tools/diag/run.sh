limit(){ perl -e 'alarm shift; exec @ARGV' "$@"; echo "END exit $?"; }
for c in "" --w62 --w64; do echo "== roll $c"; limit 280 node tools/web-test/browser-video-studio-roll.mjs $c 2>&1 | grep -E "PASS|FAIL|rror|at .*mjs" | cut -c1-300; done
