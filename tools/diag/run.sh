one(){ local n=$1 t=$2; shift 2; echo "== $n $(date +%T)"; : >err.txt
 DEBUG=pw:api "$@" >out.txt 2>err.txt & local p=$! i=0 size=0 quiet=0 took=0
 while kill -0 $p 2>/dev/null && [ $i -lt $t ]; do sleep 1; i=$((i+1)); s=$(wc -c <err.txt); if [ "$s" = "$size" ]; then quiet=$((quiet+1)); else quiet=0; size=$s; fi
  if [ $quiet = 12 ] && [ $took -lt 2 ]; then took=$((took+1)); echo "SILENT 12 s at $(date +%T)"; tail -5 err.txt | cut -c1-200
   ps -Ao pid,pcpu,etime,comm | sort -k2 -rn | head -7 | cut -c1-200
   for w in $(ps -Ao pid,pcpu,comm | grep -iE "WebContent|WebKit.GPU" | grep -v grep | sort -k2 -rn | head -3 | awk '{print $1}'); do echo "-- sample $w $(ps -p $w -o comm= | sed 's/.*\///')"; sample $w 1 2>/dev/null | sed -n '/Call graph/,/Total number/p' | grep -vE "^ *$" | head -42 | cut -c1-190; done; fi; done
 grep -E "PASS|FAIL|rror|at .*mjs" out.txt | cut -c1-300 | tail -8
 if kill -0 $p 2>/dev/null; then echo "HUNG after $t s"; kill -9 $p; else wait $p; echo "exit $? in $i s"; fi; pkill -9 -f ms-playwright; sleep 1; }
T=tools/web-test/browser-video-studio; export VIDEO_ENGINE=webkit
for k in 1 2 3; do one workspace-$k 100 node $T-workspace-w91.mjs; done
one autosave 90 node $T-autosave-w90.mjs
one looks 60 node $T-looks-w93.mjs
one slow-device 170 node $T-slow-device.mjs --width=390 --webkit-only
one w54 250 node $T-export-w54.mjs --width=390
