# Each step has its own limit and never hides the next one.
limit(){ perl -e 'alarm shift; exec @ARGV' "$@"; echo "END exit $?"; }
cp diag/tools/diag/encode.mjs tools/web-test/zz.mjs; sed 's/{format:.mp4./{format:"webm"/; s/\.mp4/.webm/; s/\[.module.*gpu-put.\]/["module"]/' tools/web-test/zz.mjs > tools/web-test/zw.mjs
export VIDEO_ENGINE=webkit
echo "== encode mp4"; limit 60 node tools/web-test/zz.mjs; echo "== encode webm"; limit 60 node tools/web-test/zw.mjs
echo "== format webkit"; limit 140 node tools/web-test/browser-video-studio-format-w90.mjs 2>&1 | cut -c1-500
echo "== motion"; limit 140 node tools/web-test/browser-video-studio-motion.mjs 2>&1 | cut -c1-400
echo "== sync"; limit 140 node tools/web-test/browser-video-studio-sync-w91.mjs 2>&1 | cut -c1-400
echo "== basic colour"; limit 100 node tools/web-test/browser-video-studio-basic-colour-w92.mjs 2>&1 | cut -c1-400
echo "== breaks"; limit 120 node tools/web-test/browser-video-studio-breaks-w92.mjs 2>&1 | cut -c1-400
export VIDEO_ENGINE=chromium
echo "== format chrome"; limit 140 node tools/web-test/browser-video-studio-format-w90.mjs 2>&1 | cut -c1-500
