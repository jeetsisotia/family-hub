one(){ # name, limit, command...
 local n=$1 t=$2; shift 2; echo "== $n $(date +%T)"
 DEBUG=pw:api "$@" >out.txt 2>err.txt & local p=$! i=0
 while kill -0 $p 2>/dev/null && [ $i -lt $t ]; do sleep 1; i=$((i+1)); done
 grep -E "PASS|FAIL|INFO|rror|at .*mjs" out.txt | cut -c1-300 | tail -12
 if kill -0 $p 2>/dev/null; then echo "HUNG after $t s"; tail -14 err.txt | cut -c1-260
  ps -Ao pid,pcpu,etime,comm | sort -k2 -rn | head -8
  for w in $(ps -Ao pid,pcpu,comm | grep -iE "WebContent|Networking|Playwright" | grep -v grep | sort -k2 -rn | head -2 | awk '{print $1}'); do echo "-- sample $w"; sample $w 2 2>/dev/null | sed -n '/Call graph/,/Total number/p' | head -45 | cut -c1-170; done
  kill -9 $p; else wait $p; echo "exit $? in $i s"; [ -s out.txt ] && grep -q FAIL out.txt && tail -10 err.txt | cut -c1-260; fi
 pkill -9 -f ms-playwright; sleep 1; }
T=tools/web-test/browser-video-studio
sysctl -n hw.ncpu hw.memsize; uptime
VIDEO_ENGINE=webkit one looks-webkit 110 node $T-looks-w93.mjs
VIDEO_ENGINE=webkit one workspace-webkit 200 node $T-workspace-w91.mjs
for k in 1 2 3; do one autosave-webkit-$k 90 node $T-autosave-w90.mjs --webkit-only; done
one autosave-both 100 node $T-autosave-w90.mjs
VIDEO_ENGINE=chromium one looks-chromium 80 node $T-looks-w93.mjs
