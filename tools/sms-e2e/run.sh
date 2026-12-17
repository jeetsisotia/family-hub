#!/usr/bin/env bash
# End-to-end bank-SMS test on a CI emulator with throwaway accounts in local Firebase emulators (Auth 9099,
# Firestore 8080 on the host). Real SMS are injected with `adb emu sms send`; results are read back from the
# Firestore emulator. usage: run.sh app.apk   (writes checks.txt)
set -u
APK="$1"; PKG=com.familyhub.app; PROJECT=family-hub-1465f; : > checks.txt
check() { echo "CHECK sms-e2e: $1: $2" | tee -a checks.txt; }
info() { echo "INFO sms-e2e: $*" | tee -a checks.txt; }
adb install -r "$APK" >/dev/null 2>&1 || { check install FAIL; exit 1; }
for p in READ_SMS RECEIVE_SMS POST_NOTIFICATIONS; do adb shell pm grant $PKG android.permission.$p >/dev/null 2>&1; done
mark() { from=$(adb shell "date '+%m-%d %H:%M:%S.000'" | tr -d '\r'); }
newlog() { adb logcat -d -T "$from"; }
ledger() {  # persisted record ids (sorted) and the financial total of the live EXPENSE records, as "ids|total"
  curl -s -H "Authorization: Bearer owner" \
    "http://localhost:8080/v1/projects/$PROJECT/databases/(default)/documents/users/$1/expenses?pageSize=300" |
    python3 -c 'import json,sys
d=json.load(sys.stdin).get("documents",[]); ids=[]; tot=0.0
for x in d:
  f=x["fields"]; ids.append(x["name"].split("/")[-1])
  v=lambda k: list(f[k].values())[0] if k in f else None
  if v("type")=="EXPENSE" and v("isDeleted") in (False,None) and not v("notExpense"): tot+=float(v("amountInr") or 0)
print(",".join(sorted(ids))+"|%.2f"%tot)' 2>/dev/null || echo "?|?"
}
docs() {  # count of this account's private expenses, from the Firestore emulator (admin read)
  curl -s -H "Authorization: Bearer owner" \
    "http://localhost:8080/v1/projects/$PROJECT/databases/(default)/documents/users/$1/expenses?pageSize=300" |
    python3 -c 'import json,sys; d=json.load(sys.stdin); print(len(d.get("documents",[])))' 2>/dev/null || echo -1
}
prepare() {  # $1 email -> sets UID
  adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard >/dev/null 2>&1; sleep 1
  mark
  adb shell am start -W -f 0x10008000 -n $PKG/.DemoActivity --es route sms_e2e --es store emulator --es account "$1" 2>&1 | sed 's/^/INFO am: /' | head -6
  UID_=""; for i in $(seq 1 45); do UID_=$(newlog | grep -oE "SmsE2e *: ready uid=[A-Za-z0-9]+" | tail -1 | sed 's/.*uid=//'); [ -n "$UID_" ] && break; sleep 2; done
  newlog | grep -E "SmsE2e|ActivityTaskManager: START.*familyhub|FATAL|AndroidRuntime" | tail -8
}
wait_worker() { for i in $(seq 1 45); do newlog | grep -q "SmsAutoWorker: run" && break; sleep 2; done; sleep 12; }
sms() { mark; adb emu sms send "$1" "$2" >/dev/null 2>&1; wait_worker; }

prepare a@e2e.test; A=$UID_
[ -n "$A" ] && check "test account A signed in on the emulator and SMS reading turned on" PASS || {
  check "test account A ready" FAIL
  echo "---- diagnostics"; adb shell pm list packages | grep familyhub; adb shell dumpsys activity activities | grep -i familyhub | head -5
  adb logcat -d | grep -iE "familyhub|DemoActivity|SmsE2e|AndroidRuntime|FirebaseAuth|E2e" | tail -60; exit 1; }
adb shell input keyevent KEYCODE_HOME; adb shell input keyevent KEYCODE_SLEEP; sleep 2   # app in background, screen off

BODY="Rs.1,234.00 debited from A/c XX1234 on 11-12-26 to VPA swiggy@icici UPI Ref 612345678901. Not you? Call 1800"
sms VM-HDFCBK "$BODY"
n1=$(docs "$A"); info "after first SMS: $n1 private expense(s)"
L1=$(ledger "$A"); info "ledger after first SMS: ids=$(echo "$L1" | cut -d'|' -f1 | tr ',' '\n' | wc -l) total=$(echo "$L1" | cut -d'|' -f2)"
curl -s -H "Authorization: Bearer owner" "http://localhost:8080/v1/projects/$PROJECT/databases/(default)/documents/users/$A/expenses" |
  python3 -c 'import json,sys
for d in json.load(sys.stdin).get("documents",[]):
  f=d["fields"]; print("INFO stored:", d["name"].split("/")[-1][:30], {k:list(v.values())[0] for k,v in f.items() if k in ("type","dateMillis","amountInr","isDeleted","isPaid","memberUid","category","addedAutomatically")})' 2>/dev/null
[ "$n1" = 1 ] && r=PASS || r=FAIL; check "a bank SMS with the app in the background and screen off becomes one private transaction" $r
adb shell dumpsys notification --noredact 2>/dev/null | grep -A3 "bank_transactions" | grep -q "Payment added\|Bank transaction" && r=PASS || r=FAIL
check "a native notification was posted on the bank transactions channel" $r
adb shell dumpsys notification --noredact 2>/dev/null | grep -B2 -A12 "bank_transactions" | grep -q "VISIBILITY_PRIVATE\|vis=PRIVATE" && r=PASS || r=FAIL
check "the notification is private on the lock screen" $r

# Tap the notification: the app opens that exact transaction (same process, still on the test emulators).
adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard >/dev/null 2>&1; sleep 1
adb logcat -c   # the Firestore measurement below covers only the process that the notification tap starts
adb shell cmd statusbar expand-notifications; sleep 2
adb shell uiautomator dump /sdcard/n.xml >/dev/null 2>&1; adb pull /sdcard/n.xml n.xml >/dev/null 2>&1
B=$(grep -o 'text="Payment added"[^>]*bounds="[^"]*"' n.xml | head -1 | grep -o 'bounds="[^"]*"' | grep -oE '[0-9]+' | tr '\n' ' ')
if [ -n "$B" ]; then set -- $B; adb shell input tap $(( ($1 + $3) / 2 )) $(( ($2 + $4) / 2 )); sleep 10
  adb shell uiautomator dump /sdcard/t.xml >/dev/null 2>&1; adb pull /sdcard/t.xml t.xml >/dev/null 2>&1
  # A brand-new account first sees the welcome tour; skip it as a person would, then the transaction must show.
  S=$(grep -o 'text="Skip"[^>]*bounds="[^"]*"' t.xml | head -1 | grep -o 'bounds="[^"]*"' | grep -oE '[0-9]+' | tr '\n' ' ')
  if [ -n "$S" ]; then set -- $S; adb shell input tap $(( ($1 + $3) / 2 )) $(( ($2 + $4) / 2 )); sleep 6
    adb shell uiautomator dump /sdcard/t.xml >/dev/null 2>&1; adb pull /sdcard/t.xml t.xml >/dev/null 2>&1; fi
  # The app loads the account's records after opening; give it up to 40 s on the emulator.
  for i in $(seq 1 8); do grep -q '1,234' t.xml && break; sleep 5
    adb shell uiautomator dump /sdcard/t.xml >/dev/null 2>&1; adb pull /sdcard/t.xml t.xml >/dev/null 2>&1; done
  grep -q '1,234' t.xml && r=PASS || r=FAIL
else r=FAIL; fi
check "tapping the notification opens that transaction" $r
# Closing the opened transaction leaves the Transactions list in that record's space (Personal for an "Only me" import),
# so the list behind it shows the record (owner checklist: "the Transactions list shows it").
adb shell input keyevent KEYCODE_BACK; sleep 3
adb shell uiautomator dump /sdcard/l.xml >/dev/null 2>&1; adb pull /sdcard/l.xml l.xml >/dev/null 2>&1
# A brand-new account's welcome tour can sit under the opened transaction; skip it as a person would.
S=$(grep -o 'text="Skip"[^>]*bounds="[^"]*"' l.xml | head -1 | grep -o 'bounds="[^"]*"' | grep -oE '[0-9]+' | tr '\n' ' ')
if [ -n "$S" ]; then set -- $S; adb shell input tap $(( ($1 + $3) / 2 )) $(( ($2 + $4) / 2 )); sleep 4
  adb shell uiautomator dump /sdcard/l.xml >/dev/null 2>&1; adb pull /sdcard/l.xml l.xml >/dev/null 2>&1; fi
grep -q 'text="Transactions"' l.xml && grep -q '1,234' l.xml && ! grep -q '0 entries' l.xml && r=PASS || r=FAIL
check "after closing the opened transaction the Transactions list behind it shows that record" $r
grep -o 'text="[^"]\+"' l.xml 2>/dev/null | sort -u | head -20 | sed 's/^/INFO list-behind: /'
# Without the 4 s fallback: the screen itself must receive the record (it follows the records while it opens).
adb logcat -d | grep -q "TxnOpen.*screen: expenses=1" && r=PASS || r=FAIL
check "the opened Transactions screen follows the records without the fallback" $r
# Listener/read consumption: how many watch targets the SDK opened for the app's collections while the app opened this record.
FSLOG=$(adb logcat -d | grep -E "Firestore")
info "distinct queries executed: $(echo "$FSLOG" | grep -o 'Query(target=Query([^;]*' | sort -u | wc -l); expenses executions: private=$(echo "$FSLOG" | grep -c 'Query(target=Query(users/[^/]*/expenses order') family=$(echo "$FSLOG" | grep -c 'Query(target=Query(families/[^/]*/expenses order')"
info "the notification route first composed with: $(adb logcat -d | grep -m1 'TxnOpen.*route: env.expenses=' | grep -o 'env.expenses=[0-9]*') (the first delivery can be an empty cache result; the screen follows the records, checked above)"
PE=$(echo "$FSLOG" | grep -c 'Query(target=Query(users/[^/]*/expenses order'); FE=$(echo "$FSLOG" | grep -c 'Query(target=Query(families/[^/]*/expenses order')
[ "$PE" -le 1 ] && [ "$FE" -le 1 ] && r=PASS || r=FAIL
check "each record listener starts once on a cold start (private expenses=$PE, family expenses=$FE)" $r
info "firestore targets allocated: $(echo "$FSLOG" | grep -c 'Allocate target'), released: $(echo "$FSLOG" | grep -c 'Release target'), watch requests sent: $(echo "$FSLOG" | grep -c 'Stream sending')"
echo "$FSLOG" | grep -o 'Query(target=Query([^;]*' | sed -E 's/families\/[^\/]+/families\/F/; s/users\/[^\/]+/users\/U/' | sort | uniq -c | sort -rn | head -25 | sed 's/^/INFO firestore-queries (local executions per query): /'
info "firestore log lines: $(adb logcat -d | grep -c 'Firestore'), sample: $(adb logcat -d | grep 'Firestore' | grep -viE 'FirestoreCallCredentials' | head -3 | cut -c1-160 | tr '\n' '|')"
grep -q '0 entries' t.xml && info "KNOWN ISSUE under investigation: the Transactions list behind it showed 0 entries (records not yet in the list)"
# Always kept (pass or fail) so an intermittent empty list leaves evidence: counts and states only, no SMS text.
adb logcat -d | grep -E "RecordRepository|FamilyReadGate|TxnOpen" | tail -40 | sed 's/^/INFO tapdiag: /'
grep -o 'text="[^"]\+"' t.xml 2>/dev/null | sort -u | head -60 | sed 's/^/INFO screen: /'
adb shell input keyevent KEYCODE_HOME; adb shell input keyevent KEYCODE_SLEEP; sleep 2

# Cold-start deep links (A02): the process is stopped, then the app is started on a route as a notification, widget or tile would.
# Each route must open past sign-in with content and without a crash. acct:/ccard:/loan:/memory: get an id that does not exist,
# which must show an empty state and not crash. The saved test account is still signed in (the app data is kept).
tapfirst() {  # tap the first node whose text is exactly $1 in the current dump d.xml
  X=$(grep -o "text=\"$1\"[^>]*bounds=\"[^\"]*\"" d.xml | head -1 | grep -o 'bounds="[^"]*"' | grep -oE '[0-9]+' | tr '\n' ' ')
  [ -n "$X" ] && { set -- $X; adb shell input tap $(( ($1 + $3) / 2 )) $(( ($2 + $4) / 2 )); sleep 4; return 0; }; return 1; }
dump() { adb shell uiautomator dump /sdcard/d.xml >/dev/null 2>&1; adb pull /sdcard/d.xml d.xml >/dev/null 2>&1; }
deeplink() {  # $1 route
  adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard >/dev/null 2>&1; sleep 1
  adb shell am force-stop $PKG; sleep 1; adb logcat -c
  adb shell am start -W -n $PKG/.MainActivity --es open_route "$1" >/dev/null 2>&1; sleep 12
  dump; tapfirst Skip && dump
  local fatal texts focus
  fatal=$(adb logcat -d | grep -c "FATAL EXCEPTION")
  texts=$(grep -o 'text="[^"]\+"' d.xml 2>/dev/null | sort -u | wc -l)
  focus=$(adb shell dumpsys window 2>/dev/null | grep -m1 mCurrentFocus | grep -c familyhub)
  if [ "$fatal" = 0 ] && [ "$focus" = 1 ] && [ "$texts" -ge 3 ] && ! grep -qi 'Continue with Google\|Sign in with\|Set Up Your Family Group' d.xml; then r=PASS; else r=FAIL; fi
  check "cold-start deep link '$1' opens with content and no crash (crashes=$fatal, texts=$texts, in app=$focus)" $r
  grep -o 'text="[^"]\+"' d.xml 2>/dev/null | sort -u | head -14 | sed "s|^|INFO deeplink[$1]: |"
}
adb shell input keyevent KEYCODE_WAKEUP
for R in alerts insights import shopping health_hub transactions acct:none ccard:none loan:none memory:none; do deeplink "$R"; done
# The tapped transaction is still what a cold start of the Transactions list shows (records follow, no fallback needed).
deeplink transactions
# The list opens in the Family space, where a private ("Only me") SMS record must NOT appear; Personal must show it.
grep -q '1,234' d.xml && r=FAIL || r=PASS
check "a cold-started Transactions list in the Family space does not show the private SMS record" $r
tapfirst Family && sleep 4 && dump
grep -q '1,234' d.xml && r=PASS || r=FAIL
check "switching the cold-started Transactions list to Personal shows the persisted record (1,234)" $r
adb shell input keyevent KEYCODE_HOME; adb shell input keyevent KEYCODE_SLEEP; sleep 2

sms VM-HDFCBK "$BODY"
n2=$(docs "$A"); [ "$n2" = 1 ] && r=PASS || r=FAIL; check "the same SMS again adds nothing (got $n2)" $r
sms VM-HDFCBK "123456 is your OTP for a transaction of Rs.500.00 at AMAZON. Do not share it."
n3=$(docs "$A"); [ "$n3" = 1 ] && r=PASS || r=FAIL; check "an OTP SMS adds nothing (got $n3)" $r
sms VM-HDFCBK "Txn of Rs.900.00 on card XX1234 at FLIPKART failed. You have not been charged."
n4=$(docs "$A"); [ "$n4" = 1 ] && r=PASS || r=FAIL; check "a failed payment SMS adds nothing (got $n4)" $r
L4=$(ledger "$A"); [ "$L4" = "$L1" ] && [ "${L1#*|}" = "1234.00" ] && r=PASS || r=FAIL
check "after the same SMS, an OTP and a failed payment: the same persisted record id and the same total (₹1,234.00); got $L4" $r

DUE=$(adb shell "date -d @\$(( \$(date +%s) + 6*86400 )) +%d-%m-%Y" | tr -d '\r')
sms AD-AIRTEL "Dear customer, your Airtel postpaid bill of Rs.799.00 is due on $DUE. Pay now to avoid late fees."
n7=$(docs "$A"); [ "$n7" = 2 ] && r=PASS || r=FAIL; check "a named bill-due SMS adds one unpaid private bill (got $n7 records)" $r
sms AD-AIRTEL "Reminder: your Airtel postpaid bill of Rs.799.00 is due on $DUE."
n8=$(docs "$A"); [ "$n8" = 2 ] && r=PASS || r=FAIL; check "a second reminder for the same bill adds nothing (got $n8)" $r

# Offline recovery: a bank SMS that arrives while the phone has no network is kept on the phone and reaches the server once,
# after the network returns. The server count must not move while offline is in force (if the emulator network could not be cut,
# that is reported and the check is only about no duplicates).
LB=$(ledger "$A"); nb4=$(docs "$A")
adb shell svc wifi disable >/dev/null 2>&1; adb shell svc data disable >/dev/null 2>&1; sleep 6
sms VM-HDFCBK "Rs.250.00 debited from A/c XX1234 on 11-12-26 to VPA chai@okaxis UPI Ref 612345678910. Not you? Call 1800"
nbo=$(docs "$A")
[ "$nbo" = "$nb4" ] && info "offline: the server did not receive the write while offline (held on the phone)" || info "offline: the emulator network could not be cut (server count moved $nb4 -> $nbo); checking duplicates only"
adb shell svc wifi enable >/dev/null 2>&1; adb shell svc data enable >/dev/null 2>&1
adb shell am start -W -n $PKG/.MainActivity >/dev/null 2>&1; sleep 3; adb shell input keyevent KEYCODE_HOME
for i in $(seq 1 18); do nba=$(docs "$A"); [ "$nba" -ge $((nb4 + 1)) ] && break; sleep 5; done
sleep 10; nba=$(docs "$A"); LA=$(ledger "$A")
[ "$nba" = $((nb4 + 1)) ] && r=PASS || r=FAIL
check "after the network returns the offline SMS is on the server exactly once (records $nb4 -> $nba)" $r
python3 - "$LB" "$LA" <<'PY' && r=PASS || r=FAIL
import sys
b,a=sys.argv[1:3]; bi,bt=b.split("|"); ai,at=a.split("|")
sys.exit(0 if set(bi.split(","))<=set(ai.split(",")) and abs(float(at)-float(bt)-250.0)<0.005 else 1)
PY
check "financial consistency after offline recovery: earlier record ids kept, total rose by exactly ₹250.00 (before $LB, after $LA)" $r
n8=$nba

# Reboot: after the phone restarts (no app opened), a new bank SMS is still added once, and nothing earlier is duplicated.
# The test install is marked by the SMS e2e setup, so every process start uses the local emulators (FamilyHubApplication).
nr0=$(docs "$A"); LR0=$(ledger "$A")
adb reboot >/dev/null 2>&1; sleep 10; adb wait-for-device
for i in $(seq 1 60); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 3; done
booted=$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r'); info "after reboot: boot_completed=${booted:-?}"
sleep 15; adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard >/dev/null 2>&1; adb shell input keyevent KEYCODE_HOME
sms VM-HDFCBK "Rs.432.10 debited from A/c XX1234 on 11-12-26 to VPA metro@okaxis UPI Ref 612345678920. Not you? Call 1800"
for i in $(seq 1 12); do nr1=$(docs "$A"); [ "$nr1" -ge $((nr0 + 1)) ] && break; sleep 5; done
nr1=$(docs "$A"); LR1=$(ledger "$A")
[ "$booted" = 1 ] && [ "$nr1" = $((nr0 + 1)) ] && r=PASS || r=FAIL
check "after a reboot, with the app not opened, a new bank SMS is added exactly once (records $nr0 -> $nr1)" $r
python3 - "$LR0" "$LR1" <<'PY' && r=PASS || r=FAIL
import sys
b,a=sys.argv[1:3]; bi,bt=b.split("|"); ai,at=a.split("|")
sys.exit(0 if set(bi.split(","))<=set(ai.split(",")) and abs(float(at)-float(bt)-432.10)<0.005 else 1)
PY
check "financial consistency after the reboot: earlier record ids kept, total rose by exactly ₹432.10" $r
n8=$nr1

# Permission revocation (Android stops the app): no reading at all for account A.
adb shell pm revoke $PKG android.permission.READ_SMS >/dev/null 2>&1
adb shell pm revoke $PKG android.permission.RECEIVE_SMS >/dev/null 2>&1
adb emu sms send VM-HDFCBK "Rs.777.00 debited from A/c XX1234 on 11-12-26 to VPA bus@okaxis UPI Ref 612345678903." >/dev/null 2>&1; sleep 25
n6=$(docs "$A"); [ "$n6" = "$n8" ] && r=PASS || r=FAIL; check "after SMS permission is revoked nothing is read (got $n6)" $r


for p in READ_SMS RECEIVE_SMS; do adb shell pm grant $PKG android.permission.$p >/dev/null 2>&1; done
# Account isolation: a second test account on the same phone gets nothing and cannot take over the reading.
prepare b@e2e.test; B=$UID_; info "account B: ${B:-not ready}"
newlog | grep -q "uid=$B sms=false elsewhere=true" && r=PASS || r=FAIL
check "SMS reading stays linked to account A; account B cannot turn it on" $r
nb=$(docs "$B"); [ "$nb" = 0 ] && r=PASS || r=FAIL; check "account B has no transactions from A's SMS (got $nb)" $r

adb logcat -d | grep -E "SmsAutoWorker|SmsReceiver|SmsE2e" | grep -qE "debited|swiggy|XX1234" && r=FAIL || r=PASS
check "no SMS text in the log" $r
adb logcat -d | grep -E "SmsE2e|SmsAutoWorker|FATAL" | tail -20
grep -q ': FAIL$' checks.txt && exit 1 || exit 0
