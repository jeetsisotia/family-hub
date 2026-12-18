#!/usr/bin/env bash
# In-place update over the published baseline on a fresh emulator (handover AR-03, FR-01).
#
# Installs the baseline, opens it so it creates its own databases and preferences, writes an app-private
# marker, installs the candidate with `adb install -r` (never uninstall, never clear data), opens it, and
# checks that the update kept the install, the marker and every database and preference file, and that
# the app did not crash. This proves on-device data retention for the package, not real sign-in, family
# membership or records: those need the owner's phone (docs/PHONE_TEST_CHECKLIST.md).
#
#   tools/family-apk/ci-upgrade.sh <baseline.apk> <candidate.apk> <out-dir> [baseline-build] [baseline-edition]
# No pipefail: every check below captures command output first, so an early-exiting grep cannot turn a
# found crash into a pass through SIGPIPE.
set -eu

PKG=com.familyhub.app
base=$1 cand=$2 out=$3 baseline_build=${4:-214} baseline_edition=${5:-standard}
case "$baseline_edition" in standard|sms) ;; *) exit 2 ;; esac
[[ "$baseline_build" =~ ^[0-9]+$ ]] || exit 2
mkdir -p "$out"; : > "$out/checks.txt"
adb wait-for-device
# The published candidate is NOT debuggable, so `run-as` cannot read its private files. The google_apis emulator
# allows `adb root`; app-private paths are then read directly (REL-1: no debuggable production APK).
adb root >/dev/null 2>&1 || true
adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1" ]; do sleep 2; done
api=$(adb shell getprop ro.build.version.sdk | tr -d '\r')
priv() { adb shell "cd /data/data/$PKG && $1" | tr -d '\r'; }
result() { echo "CHECK upgrade API $api: $1: $2" | tee -a "$out/checks.txt"; }
field() {
  local info; info=$(adb shell dumpsys package "$PKG" | tr -d '\r')
  grep -m1 -oE "$1=[^ ]+( [0-9:]+)?" <<<"$info" | cut -d= -f2- || true
}
sms_granted() {
  local info
  info=$(adb shell dumpsys package "$PKG" | tr -d '\r')
  grep -qE '^[[:space:]]+android\.permission\.READ_SMS: granted=true([,[:space:]]|$)' <<<"$info"
}
app_files() {
  # Databases (without transient journals) and shared preferences: where the app keeps local state.
  local list; list=$(priv 'for d in databases shared_prefs; do [ -d $d ] && ls -1 $d | sed s,^,$d/,; done; true')
  grep -vE '^$|-(journal|wal|shm)$' <<<"$list" | sort -u || true
}
launch() {
  local crashes
  adb logcat -b crash -c || true
  adb shell am start -W -n "$PKG/.MainActivity" >/dev/null
  sleep "$1"
  adb exec-out screencap -p > "$out/$2.png" || true
  crashes=$(adb logcat -b crash -d || true)
  if grep -q "Process: $PKG" <<<"$crashes"; then printf '%s\n' "$crashes" > "$out/$2-crash.txt"; return 1; fi
  [ -n "$(adb shell pidof "$PKG" | tr -d '\r')" ]
}

packages=$(adb shell pm list packages | tr -d '\r')
if grep -qx "package:$PKG" <<<"$packages"; then result "fresh emulator" FAIL; exit 1; fi

adb install "$base" >/dev/null
[ "$(field versionCode | cut -d' ' -f1)" = "$baseline_build" ] && result "build $baseline_build installs" PASS || { result "build $baseline_build installs" FAIL; exit 1; }
launch 25 baseline-opened && result "build $baseline_build opens" PASS || { result "build $baseline_build opens" FAIL; exit 1; }
if [ "$baseline_edition" = sms ]; then
  if sms_granted; then result "baseline SMS access requires a grant" FAIL; exit 1; fi
  adb shell pm grant "$PKG" android.permission.READ_SMS
  if ! sms_granted; then result "baseline SMS permission can be granted" FAIL; exit 1; fi
fi
adb shell am force-stop "$PKG"
first_install=$(field firstInstallTime)
token=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
priv "mkdir -p files && printf %s $token > files/upgrade-marker" >/dev/null
if [ "$baseline_build" = 262 ] || [ "$baseline_build" = 269 ]; then
  # Synthetic legacy preferences exercise retention without accessing a real account.
  legacy=shared_prefs/family_hub_steps.xml
  cat > "$out/legacy-fixture.xml" <<'XML'
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
  <long name="today" value="395128" />
  <string name="history">{"20261201":3100,"20261202":395128}</string>
  <string name="water_queue_fixture">[{"id":"fixture","uid":"fixture","day":"20261202","delta":1,"at":1796212800000}]</string>
</map>
XML
  uid=$(priv 'stat -c %u .')
  priv "mkdir -p shared_prefs"
  adb shell -T "cat > /data/data/$PKG/$legacy" < "$out/legacy-fixture.xml"
  priv "chown $uid:$uid $legacy && chmod 660 $legacy; restorecon $legacy 2>/dev/null; true" >/dev/null
fi
app_files > "$out/files-before.txt"
echo "App files kept by build $baseline_build:"; cat "$out/files-before.txt"
[ -s "$out/files-before.txt" ] && result "build $baseline_build created local data" PASS || result "build $baseline_build created local data" FAIL

# The update itself. -r keeps data; nothing here uninstalls, downgrades or clears the app.
if adb install -r "$cand" > "$out/install.txt" 2>&1; then result "candidate installs over build $baseline_build" PASS
else cat "$out/install.txt"; result "candidate installs over build $baseline_build" FAIL; exit 1; fi
new_version=$(field versionCode | cut -d' ' -f1)
[ "$new_version" -gt "$baseline_build" ] && result "versionCode $baseline_build -> $new_version" PASS || result "versionCode $baseline_build -> $new_version" FAIL
[ "$(field firstInstallTime)" = "$first_install" ] && result "same installation (first install time kept)" PASS \
  || result "same installation (first install time kept)" FAIL
[ "$(priv 'cat files/upgrade-marker')" = "$token" ] \
  && result "app-private marker kept" PASS || result "app-private marker kept" FAIL
app_files > "$out/files-after.txt"
missing=$(comm -23 "$out/files-before.txt" "$out/files-after.txt" || true)
[ -z "$missing" ] && result "databases and preferences kept" PASS || { echo "Missing after update: $missing"; result "databases and preferences kept" FAIL; }
# REL-1: the candidate is the production APK and must not be debuggable on the device.
if adb shell dumpsys package "$PKG" | grep -qE 'pkgFlags=\[.*DEBUGGABLE'; then result "candidate is not debuggable on the device" FAIL
else result "candidate is not debuggable on the device" PASS; fi
if adb shell "run-as $PKG id" 2>&1 | grep -qi "not debuggable"; then result "run-as is refused for the candidate" PASS
else result "run-as is refused for the candidate" FAIL; fi
launch 30 candidate-opened && result "candidate opens after update without a crash" PASS \
  || result "candidate opens after update without a crash" FAIL
app_files > "$out/files-after-launch.txt"
missing=$(comm -23 "$out/files-before.txt" "$out/files-after-launch.txt" || true)
[ -z "$missing" ] && result "local data still present after first launch" PASS || { echo "Removed on first launch: $missing"; result "local data still present after first launch" FAIL; }
[ "$(priv 'cat files/upgrade-marker')" = "$token" ] \
  && result "marker still present after first launch" PASS || result "marker still present after first launch" FAIL
if [ "$baseline_build" = 262 ] || [ "$baseline_build" = 269 ]; then
  retained=$(priv "cat $legacy")
  grep -Fq '"20261201":3100' <<< "$retained" &&
    result "legacy step history retained after first launch" PASS ||
    result "legacy step history retained after first launch" FAIL
  grep -Fq 'name="water_queue_fixture"' <<< "$retained" &&
    result "account water queue retained after first launch" PASS ||
    result "account water queue retained after first launch" FAIL
fi
if [ "$baseline_edition" = sms ] || [ "$baseline_build" = 269 ]; then
  if [ "$baseline_edition" = sms ]; then
    if sms_granted; then result "existing SMS permission grant retained" PASS
    else result "existing SMS permission grant retained" FAIL; fi
    adb shell pm revoke "$PKG" android.permission.READ_SMS
    if ! sms_granted; then result "SMS permission is denied after revocation" PASS
    else result "SMS permission is denied after revocation" FAIL; fi
  else
    if ! sms_granted; then result "SMS remains denied after standard edition upgrade" PASS
    else result "SMS remains denied after standard edition upgrade" FAIL; fi
    adb shell pm grant "$PKG" android.permission.READ_SMS
    if sms_granted; then result "SMS permission can be granted explicitly after upgrade" PASS
    else result "SMS permission can be granted explicitly after upgrade" FAIL; fi
  fi
fi
echo "RESULT: upgrade check finished on API $api"
