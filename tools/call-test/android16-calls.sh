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
adb shell am force-stop $PKG
grep -q ': FAIL$' checks.txt && exit 1 || exit 0
