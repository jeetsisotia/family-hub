# Each step has its own limit and never hides the next one.
limit(){ perl -e 'alarm shift; exec @ARGV' "$@"; echo "END exit $?"; }
export VIDEO_ENGINE=webkit
cp diag/tools/diag/encode.mjs tools/web-test/zz.mjs; echo "== encode"; limit 170 node tools/web-test/zz.mjs
perl -0pi -e 's/if\(transition\)\{const p=center\(transition,3\.5\);/if(transition){console.log("PIX",[0.5,2.5,3.1,3.3,3.5,3.7,3.9,4.5].map(t=>t+":"+[...center(transition,t)]).join(" "));const p=center(transition,3.5);/' tools/web-test/browser-video-studio-motion.mjs
echo "== motion"; limit 140 node tools/web-test/browser-video-studio-motion.mjs 2>&1 | cut -c1-400
echo "== format"; limit 140 node tools/web-test/browser-video-studio-format-w90.mjs 2>&1 | cut -c1-500
cp web/video-offline-export.mjs /tmp/keep.mjs
perl -0pi -e 's/const tone=await readsLighter93\(\)/const tone=false/' web/video-offline-export.mjs; git diff --stat
echo "== motion without the tone correction"; limit 140 node tools/web-test/browser-video-studio-motion.mjs 2>&1 | cut -c1-400
