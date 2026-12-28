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
# Numeric bounds can contain "1,234" even on an empty list. Check UI text and accessibility labels.
transaction_scope() {
  python3 - "$1" <<'PY'
import sys
import xml.etree.ElementTree as ET

def check_scope(root, scope):
    # FinanceHome uses a single Family FilterChip. Its label never changes.
    parents = {child: parent for parent in root.iter() for child in parent}
    chips = [node for node in root.iter() if node.get("text") == "Family"]
    if len(chips) != 1 or scope not in ("Family", "Personal"):
        return False
    chip = chips[0]
    while chip is not None and chip.get("clickable") != "true":
        chip = parents.get(chip)
    if chip is None or chip.get("enabled") != "true":
        return False
    state = chip.get("checked") if chip.get("checkable") == "true" else chip.get("selected")
    labels = [node.get(key, "").strip() for node in root.iter()
              for key in ("text", "content-desc", "hint", "state-description")]
    amount = any("1,234" in label for label in labels)
    empty = "0 entries" in labels
    print(f"INFO transactions: scope={scope} family={state} empty={empty} amount={amount}")
    return ("Transactions" in labels and
            (state == "true" and empty and not amount if scope == "Family"
             else state == "false" and not empty and amount))

sys.exit(0 if check_scope(ET.parse("d.xml").getroot(), sys.argv[1]) else 1)
PY
}
transaction_scope Family && r=PASS || r=FAIL
check "a cold-started Transactions list in the Family space does not show the private SMS record" $r
tapfirst Family && sleep 4 && dump && transaction_scope Personal && r=PASS || r=FAIL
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

# A07: real native EMI reminders must not be canceled by another loan's equal-amount debit.
# These two records live only in the throwaway SMS emulator account.
loan_seed() {
  curl -fsS -X PATCH -H "Authorization: Bearer owner" -H "Content-Type: application/json" \
    -d "{\"fields\":{\"type\":{\"stringValue\":\"loan\"},\"title\":{\"stringValue\":\"$2\"},\"lender\":{\"stringValue\":\"$3\"},\"emiAmount\":{\"doubleValue\":8765},\"isDeleted\":{\"booleanValue\":false}}}" \
    "http://localhost:8080/v1/projects/$PROJECT/databases/(default)/documents/users/$A/items/$1" >/dev/null
}
emi_active() {
  # Only the current notification list (never posted/enqueued history); exact package and Java notification ID.
  adb shell dumpsys notification --noredact 2>/dev/null | python3 -c '
import re,sys
mode=sys.argv[1]
raw=sys.stdin.read()
active=re.search(r"(?m)^[ \t]*Notification List:[ \t]*$",raw)
if not active: sys.exit(1)
section=raw[active.end():]
boundary=re.search(r"(?m)^ {0,2}\S[^\n]*:[ \t]*$",section)
if boundary: section=section[:boundary.start()]
ident=0
for c in "emi_due_qa_emi_b": ident=(31*ident+ord(c)) & 0xffffffff
if ident>=2**31: ident-=2**32
records=[]
for rec in re.split(r"(?m)(?=^[ \t]*NotificationRecord\()",section):
    header=rec.splitlines()[0] if rec else ""
    if not re.search(r"\bpkg=com\.familyhub\.app(?:\s|,)",header) or "bank_transactions" not in rec: continue
    if mode=="due":
        if re.search(rf"\bid={ident}(?:\s|,)",header) and re.search(r"\btag=null(?:\s|,)",header) and "QA SBI loan EMI due" in rec: records.append(rec)
    elif mode=="paid" and "EMI paid" in rec and "8,765" in rec: records.append(rec)
if len(records)!=1: sys.exit(1)
if mode=="due":
    rec=records[0]
    key=re.search(r"\bkey=([^\s,]+)",rec.splitlines()[0])
    # Creation time identifies the original active record even on dumps without postTime.
    stamp=re.search(r"\bpostTime=(\d+)\b",rec) or re.search(r"\bmCreationTimeMs=(\d+)\b",rec)
    if not key or not stamp: sys.exit(1)
    print(key.group(1)+"|"+stamp.group(0))' "$1"
}
sms_watermark() {
  # Local debug emulator only: inspect the persisted current account mark, never modify preferences.
  adb shell run-as "$PKG" cat shared_prefs/fh_sms.xml 2>/dev/null | python3 -c '
import hashlib,sys,xml.etree.ElementTree as ET
try:
    root=ET.parse(sys.stdin).getroot()
    owner=hashlib.sha256(sys.argv[1].encode()).hexdigest()
    if root.findtext("./string[@name=\"owner_v2\"]")!=owner: sys.exit(1)
    mark=root.find("./long[@name=\"last_v2:"+owner+"\"]")
    if mark is None: sys.exit(1)
    print(int(mark.get("value","")))
except (ET.ParseError,ValueError): sys.exit(1)' "$A"
}
if loan_seed qa_emi_a "QA HDFC loan" "HDFC Bank" && loan_seed qa_emi_b "QA SBI loan" "SBI"; then
  emibefore=$(docs "$A")
  sms VM-SBIBNK "Dear Customer, EMI of Rs.8,765 for your loan a/c XX8765 is due on $DUE. Please maintain sufficient balance."
  for i in $(seq 1 12); do emi_active due >/dev/null && break; sleep 3; done
  emi_active due >/dev/null && [ "$emibefore" -ge 0 ] && [ "$(docs "$A")" = "$emibefore" ] && r=PASS || r=FAIL
  check "a real loan B due SMS posts its own active native reminder without recording an expense" $r
  due_seen=$(adb shell date +%s | tr -d '\r')
  # The inbox rereads lastRead minus 60s, NOT wall time minus 60s. Advance a real worker
  # beyond the previous due message using a harmless OTP; verify its persisted owner watermark.
  # The OTP produces no expense. Normal replay during this worker is allowed.
  if [[ "$due_seen" =~ ^[0-9]+$ ]]; then
    min_mark=$(( (due_seen + 61) * 1000 ))
    sleep 70
    sms VM-HDFCBK "849216 is your OTP for a transaction of Rs.543.00. Do not share it."
    watermark=""
    for i in $(seq 1 12); do
      watermark=$(sms_watermark) || watermark=""
      [[ "$watermark" =~ ^[0-9]+$ ]] && [ "$watermark" -ge "$min_mark" ] && break
      sleep 3
    done
    if [[ "$watermark" =~ ^[0-9]+$ ]] && [ "$watermark" -ge "$min_mark" ] && [ "$(docs "$A")" = "$emibefore" ]; then
      check "owner SMS watermark advanced beyond original due message and 60s replay window without an expense" PASS
      # Capture only after the earlier replay window has closed. Require an unchanged live
      # record identity, not merely the same notification ID that cancel+repost could reuse.
      previous=$(emi_active due) || previous=""
      sleep 3
      stable=$(emi_active due) || stable=""
      if [ -n "$previous" ] && [ "$stable" = "$previous" ]; then
        sms VM-HDFCBK "Rs.8765.00 debited from A/c XX4567 towards EMI for loan a/c XX4568"
        for i in $(seq 1 12); do emi_active paid && [ "$(docs "$A")" = $((emibefore + 1)) ] && break; sleep 3; done
        # The fresh native EMI-paid announcement proves the worker processed the debit through its notification phase.
        emi_active paid && [ "$(docs "$A")" = $((emibefore + 1)) ] && r=PASS || r=FAIL
        check "equal EMI debit produced exactly one persisted private transaction and native payment notification" $r
        sleep 5
        after=$(emi_active due) || after=""
        [ -n "$after" ] && [ "$after" = "$previous" ] && r=PASS || r=FAIL
        check "same-amount EMI debit from another bank preserved loan B original native due reminder" $r
      else
        check "loan B live reminder identity stable before debit" FAIL
      fi
    else
      check "owner SMS watermark advanced beyond original due message and 60s replay window without an expense" FAIL
    fi
  else
    check "device clock available for SMS replay-window verification" FAIL
  fi
else
  check "seed two independent synthetic private loans with the same EMI" FAIL
fi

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
