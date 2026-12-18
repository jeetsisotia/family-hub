#!/usr/bin/env bash
# Android 16 (API 36) call checks on an emulator: the foreground-service stress route and the keyboard route.
# usage: android16-calls.sh candidate.apk   (writes checks.txt next to the script's working directory)
set -u
APK="$1"; PKG=com.familyhub.app; : > checks.txt
adb install -r "$APK" >/dev/null 2>&1 || { echo "CHECK android16: install: FAIL" | tee -a checks.txt; exit 1; }
for p in RECORD_AUDIO CAMERA POST_NOTIFICATIONS; do adb shell pm grant $PKG android.permission.$p >/dev/null 2>&1; done
adb logcat -c
adb shell am start -W -n $PKG/.DemoActivity --es route call_service_stress >/dev/null 2>&1; sleep 16
bad=$(adb logcat -d | grep -c "FATAL EXCEPTION: main\|ForegroundServiceDidNotStart")
done_=$(adb logcat -d | grep -c "CALLSTRESS.*ALL DONE")
[ "$bad" = 0 ] && r=PASS || r=FAIL; echo "CHECK android16: call service stress, no crash or foreground-start timeout: $r" | tee -a checks.txt
[ "$done_" -ge 1 ] && r=PASS || r=FAIL; echo "CHECK android16: call service stress ran every pattern: $r" | tee -a checks.txt
adb shell am force-stop $PKG
adb shell am start -W -n $PKG/.DemoActivity --es route call_keyboard >/dev/null 2>&1; sleep 14
kb=$(adb shell dumpsys input_method | grep -c "mInputShown=true")
[ "$kb" = 0 ] && r=PASS || r=FAIL; echo "CHECK android16: keyboard closed under the call screen: $r" | tee -a checks.txt
adb logcat -d | grep -E "CALLSTRESS|CallService" | tail -15
# Bank SMS timing on Android 16: screen off, process killed, then idle (Doze) forced. Measured, not promised:
# the system decides when WorkManager runs. Delays are reported as INFO; only a missing receiver wake fails.
sms_timing() {  # $1 label
  adb logcat -c; t0=$(date +%s)
  adb emu sms send 5551234 "Rs.10.00 debited from A/c XX0001 test" >/dev/null 2>&1
  w=""; r=""; for i in $(seq 1 90); do
    l=$(adb logcat -d -v epoch)
    [ -z "$w" ] && echo "$l" | grep -q "SmsReceiver: woke" && w=$(( $(date +%s) - t0 ))
    [ -z "$r" ] && echo "$l" | grep -q "SmsAutoWorker: run" && r=$(( $(date +%s) - t0 ))
    [ -n "$w" ] && [ -n "$r" ] && break; sleep 2
  done
  [ -n "$w" ] && res=PASS || res=FAIL
  echo "CHECK android16: SMS wakes the receiver ($1): $res" | tee -a checks.txt
  echo "INFO android16 SMS timing ($1): receiver ${w:-none}s, worker ${r:-not within 180}s" | tee -a checks.txt
}
adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity >/dev/null 2>&1; sleep 6
# Test-only consent marker so the receiver hands over to the worker (no account is signed in: the worker stops at once).
adb shell pm grant $PKG android.permission.READ_SMS >/dev/null 2>&1; adb shell pm grant $PKG android.permission.RECEIVE_SMS >/dev/null 2>&1
printf '%s' '<?xml version="1.0" encoding="utf-8" standalone="yes" ?><map><string name="owner_v2">test</string></map>' > fh_sms.xml
adb push fh_sms.xml /data/local/tmp/fh_sms.xml >/dev/null 2>&1
# The candidate is not debuggable (REL-1), so run-as is unavailable: write as root on the google_apis emulator and hand the file to the app.
adb root >/dev/null 2>&1; adb wait-for-device
uid=$(adb shell "stat -c %u /data/data/$PKG" | tr -d '\r')
adb shell "mkdir -p /data/data/$PKG/shared_prefs && cp /data/local/tmp/fh_sms.xml /data/data/$PKG/shared_prefs/fh_sms.xml && chown $uid:$uid /data/data/$PKG/shared_prefs/fh_sms.xml && chmod 660 /data/data/$PKG/shared_prefs/fh_sms.xml; restorecon /data/data/$PKG/shared_prefs/fh_sms.xml" >/dev/null 2>&1 \
  || echo "INFO android16: could not set the test consent marker (root); worker timing will show 'not within'" | tee -a checks.txt
adb shell input keyevent KEYCODE_HOME; adb shell am kill $PKG; adb shell input keyevent KEYCODE_SLEEP; sleep 2
sms_timing "screen off, process killed"
adb shell dumpsys deviceidle force-idle >/dev/null 2>&1; sleep 2
sms_timing "Doze forced"
adb shell dumpsys deviceidle unforce >/dev/null 2>&1; adb shell input keyevent KEYCODE_WAKEUP
adb shell am force-stop $PKG
grep -q ': FAIL$' checks.txt && exit 1 || exit 0
