#!/usr/bin/env python3
"""Release gate for the QA debug fixtures (owner-approved, debug-only).

Fails (exit 1) when a debug fixture could be reached in a production build:
  1. every read of a fixture extra in DemoActivity.kt ("live_modules", "ai_script", "h2", "h2_slot") must sit on a line that also
     contains `BuildConfig.DEBUG` (the same expression, so it short-circuits to false in release);
  2. DebugFixtures may be called only from DemoActivity.kt, and only on a line that contains `BuildConfig.DEBUG`;
  3. DebugFixtures.kt must not mention `exported`, `PendingIntent`-based exposure or any network host (no AI service, no URL);
  4. AndroidManifest.xml must not export AlarmActionReceiver, and DemoActivity must keep android:permission DUMP.
It is a source check (no build needed, no cost). The strings of debug flags remain in the release dex (release builds are not minified),
exactly like the existing `live_chat`; this gate proves they are unreachable, not absent."""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
APP = ROOT / "app/src/main"
FLAGS = ["live_modules", "ai_script", "h2", "h2_slot", "h2_prepare", "h2_alarm", "h2_second", "h2_switch_to", "h2_family", "restore_fixture", "auth_uid", "widget_fixture"]
bad = []

demo = (APP / "java/com/familyhub/app/DemoActivity.kt").read_text().splitlines()
for flag in FLAGS:
    hits = [(i + 1, l) for i, l in enumerate(demo) if re.search(r'getStringExtra\("%s"\)' % re.escape(flag), l)]
    if not hits:
        bad.append(f"flag '{flag}' is not read in DemoActivity.kt (gate out of date)")
    for n, l in hits:
        if "BuildConfig.DEBUG" not in l:
            bad.append(f"DemoActivity.kt:{n} reads '{flag}' without BuildConfig.DEBUG on the same line")

for f in APP.rglob("*.kt"):
    if f.name == "DebugFixtures.kt":
        continue
    for n, l in enumerate(f.read_text().splitlines(), 1):
        if "DebugFixtures" in l and not l.strip().startswith("//") and not l.strip().startswith("*"):
            if f.name != "DemoActivity.kt":
                bad.append(f"{f.relative_to(ROOT)}:{n} uses DebugFixtures outside DemoActivity.kt")
            elif "BuildConfig.DEBUG" not in l:
                bad.append(f"DemoActivity.kt:{n} uses DebugFixtures without BuildConfig.DEBUG on the same line")

# Two-account fixture: the synthetic uid must reach the signed-in identity (Auth, AppEnv, profile) ONLY through testUid(),
# which is gated by BuildConfig.DEBUG and store == "emulator" and a fixed qa-user-* pattern.
da = (APP / "java/com/familyhub/app/DemoActivity.kt").read_text()
tu = [l for l in da.splitlines() if "fun testUid()" in l]
if len(tu) != 1 or not all(t in tu[0] for t in ("BuildConfig.DEBUG", 'store") == "emulator"', 'qa-user-[a-z0-9]')):
    bad.append("DemoActivity.testUid() must be gated by BuildConfig.DEBUG, store == emulator and the qa-user-* pattern")
if "DemoData.env(recordRepository, familyRepository, scope, testUid())" not in da:
    bad.append("DemoData.env must receive testUid() so the screens open as the synthetic user")
if "uid = signedInUid" not in da or "UserProfile(uid = signedInUid" not in da:
    bad.append("DemoData.env must build AppEnv and the profile from signedInUid")
if any("getStringExtra(\"auth_uid\")" in l and "testUid" not in l for l in da.splitlines()):
    bad.append("auth_uid may only be read inside testUid()")

fx = (APP / "java/com/familyhub/app/DebugFixtures.kt").read_text()
code = "\n".join(l for l in fx.splitlines() if not l.strip().startswith(("*", "/*", "//")))
for pat in (r"exported", r"https?://", r"GeminiClient", r"FirebaseAuth", r"setComponentEnabledSetting"):
    if re.search(pat, code):
        bad.append(f"DebugFixtures.kt contains '{pat}'")

man = (APP / "AndroidManifest.xml").read_text()
# The actual test widget uses the synthetic emulator’s one-widget OS consent. No app manifest privilege.
if "android.permission.BIND_APPWIDGET" in man:
    bad.append("Widget fixture must not request BIND_APPWIDGET in the app manifest")
widget_read = [l for l in demo if 'getStringExtra("widget_fixture")' in l]
if len(widget_read) != 1 or not all(t in widget_read[0] for t in ("BuildConfig.DEBUG", 'store == "emulator"', 'getStringExtra("auth") == "emulator"')):
    bad.append("widget_fixture requires the local debug Auth and Firestore emulators")
widget_branch = [l for l in demo if 'widgetFixture == "shopping"' in l]
if len(widget_branch) != 1 or not all(t in widget_branch[0] for t in ("BuildConfig.DEBUG", 'testUid() == "qa-user-w"')):
    bad.append("widget fixture must use only the fixed synthetic account")
m = re.search(r'<receiver\s+android:name="\.work\.AlarmActionReceiver"(.*?)/>', man, re.S)
if not m or 'android:exported="false"' not in m.group(1):
    bad.append("AlarmActionReceiver must stay android:exported=\"false\"")
m = re.search(r'<activity\s+android:name="\.DemoActivity"(.*?)/>', man, re.S)
if not m or 'android:permission="android.permission.DUMP"' not in m.group(1):
    bad.append("DemoActivity must keep android:permission=\"android.permission.DUMP\"")

if bad:
    print("DEBUG FIXTURE GATE: FAIL")
    for b in bad:
        print("  - " + b)
    sys.exit(1)
print(f"DEBUG FIXTURE GATE: PASS ({len(FLAGS)} flags guarded by BuildConfig.DEBUG, DebugFixtures only called from DemoActivity, receiver not exported, DemoActivity needs DUMP)")
