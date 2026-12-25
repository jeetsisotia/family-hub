limit(){ perl -e 'alarm shift; exec @ARGV' "$@"; echo "END exit $?"; }
export VIDEO_ENGINE=webkit
echo "== breaks webkit"; limit 200 node tools/web-test/browser-video-studio-breaks-w92.mjs 2>&1 | cut -c1-400
echo "== format webkit"; limit 200 node tools/web-test/browser-video-studio-format-w90.mjs 2>&1 | cut -c1-500
echo "== speed mix"; limit 240 node tools/web-test/browser-video-studio-speed-mix-w92.mjs 2>&1 | cut -c1-300
echo "== export"; limit 240 node tools/web-test/browser-video-studio-export.mjs 2>&1 | cut -c1-300
export VIDEO_ENGINE=chromium
echo "== breaks chrome"; limit 200 node tools/web-test/browser-video-studio-breaks-w92.mjs 2>&1 | cut -c1-400
echo "== format chrome"; limit 200 node tools/web-test/browser-video-studio-format-w90.mjs 2>&1 | cut -c1-500
