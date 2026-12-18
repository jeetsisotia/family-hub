#!/usr/bin/env python3
"""REL-1 production gate. Usage: prod_gate.py [path/to/published.apk]
Source checks always run; APK checks run when an APK is given (needs aapt2 on PATH or $AAPT2).
Fails (exit 1) when the production build could be debuggable, expose fixtures or log sensitive data."""
import os, pathlib, re, shutil, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
APP = ROOT / "app/src/main"
bad, ok = [], []

# 1. Gradle: the published variant is non-debuggable, the test edition is debuggable.
g = (ROOT / "app/build.gradle.kts").read_text()
m = re.search(r'create\("smsDebug"\)\s*\{(.*?)\n        \}', g, re.S)
if not m or not re.search(r'^\s*isDebuggable\s*=\s*false', m.group(1), re.M):
    bad.append('build.gradle.kts: smsDebug (the published variant) must set isDebuggable = false')
else:
    ok.append("smsDebug isDebuggable=false")
e = re.search(r'create\("smsE2e"\)\s*\{(.*?)\n        \}', g, re.S)
if not e or not re.search(r'^\s*isDebuggable\s*=\s*true', e.group(1), re.M):
    bad.append('build.gradle.kts: smsE2e must set isDebuggable = true explicitly (it must not inherit)')

# 2. No manifest may force debuggable or cleartext in production.
for mf in (ROOT / "app/src/main/AndroidManifest.xml", ROOT / "app/src/smsDebug/AndroidManifest.xml"):
    t = mf.read_text()
    if re.search(r'android:debuggable\s*=\s*"true"', t): bad.append(f"{mf.relative_to(ROOT)}: android:debuggable=true")
    if re.search(r'usesCleartextTraffic\s*=\s*"true"', t): bad.append(f"{mf.relative_to(ROOT)}: cleartext traffic allowed")
    if "networkSecurityConfig" in t: bad.append(f"{mf.relative_to(ROOT)}: network security config in a production manifest")

# 3. Sensitive logging: every Log.d / Log.v must be guarded by BuildConfig.DEBUG (same line or one of the 3 lines before).
for f in APP.rglob("*.kt"):
    lines = f.read_text().splitlines()
    for i, l in enumerate(lines):
        if re.search(r'\bLog\.[dv]\(', l) and not l.strip().startswith("//"):
            if not any("BuildConfig.DEBUG" in x for x in lines[max(0, i - 3):i + 1]):
                bad.append(f"{f.relative_to(ROOT)}:{i+1} Log.d/v without BuildConfig.DEBUG guard")
    for i, l in enumerate(lines):
        if re.search(r'Log\.[a-z]\(.*(password|token|idToken|apiKey|otp)\b', l, re.I) and not l.strip().startswith("//"):
            bad.append(f"{f.relative_to(ROOT)}:{i+1} possible secret in a log call")
ok.append("debug logs guarded")

# 4. Fixtures: the existing QA fixture gate must pass.
r = subprocess.run([sys.executable, str(ROOT / "tools/android-qa/debug_fixture_gate.py")], capture_output=True, text=True)
if r.returncode: bad.append("debug_fixture_gate.py failed: " + (r.stdout + r.stderr).strip()[-300:])
else: ok.append("fixture gate")

# 5. The built APK itself.
if len(sys.argv) > 1:
    apk = sys.argv[1]
    aapt2 = os.environ.get("AAPT2") or shutil.which("aapt2")
    if not aapt2: bad.append("aapt2 not found")
    else:
        xml = subprocess.run([aapt2, "dump", "xmltree", "--file", "AndroidManifest.xml", apk], capture_output=True, text=True).stdout
        if re.search(r'android:debuggable.*?=\(type 0x12\)0xffffffff', xml): bad.append("APK is DEBUGGABLE (android:debuggable=true)")
        else: ok.append("APK android:debuggable absent/false")
        if re.search(r'usesCleartextTraffic.*?0xffffffff', xml): bad.append("APK allows cleartext traffic")
        if "networkSecurityConfig" in xml: bad.append("APK carries a network security config")
        if "com.familyhub.app" not in subprocess.run([aapt2, "dump", "badging", apk], capture_output=True, text=True).stdout:
            bad.append("APK application id is not com.familyhub.app")

for o in ok: print("PASS", o)
for b in bad: print("FAIL", b)
sys.exit(1 if bad else 0)
