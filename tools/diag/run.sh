limit(){ perl -e 'alarm shift; exec @ARGV' "$@"; echo "END exit $?"; }
export VIDEO_ENGINE=webkit
cp diag/tools/diag/speed.mjs tools/web-test/zz.mjs
for f in mp4 webm; do echo "== silent $f"; FMT=$f limit 170 node tools/web-test/zz.mjs 2>&1 | cut -c1-1500; done
