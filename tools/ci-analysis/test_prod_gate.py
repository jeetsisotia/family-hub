#!/usr/bin/env python3
"""QA review of the REL-1 production gate (tools/release-gates/prod_gate.py, owned by the release owner).

Checks the gate's APK manifest regexes against BOTH output styles of `aapt2 dump xmltree`:
  old style  : A: ...android:debuggable(0x0101000f)=(type 0x12)0xffffffff
  typed style: A: ...android:debuggable(0x0101000f)=true
A gate that recognises only one style would PASS a debuggable APK (fail-open). Also checks the gate fails closed when the
manifest cannot be read. Pure text checks: no APK, no network, no Android SDK. Usage: test_prod_gate.py [path-to-prod_gate.py]
Exit 1 on any failure; BLOCKED (exit 2) when the gate file is not present on this branch."""
import pathlib, re, sys

root = pathlib.Path(__file__).resolve().parents[2]
path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / "tools/release-gates/prod_gate.py"
if not path.exists():
    print(f"BLOCKED {path} not present on this branch (PR #281 not merged)"); sys.exit(2)
src = path.read_text()

def gate_regex(token):
    # the first re.search whose pattern mentions the token, taken as written by the gate
    for m in re.finditer(r"re\.search\(r'((?:[^'\\]|\\.)*)'", src):
        if token in m.group(1): return re.compile(m.group(1))
    return None

failures = 0
def check(name, ok, detail=""):
    global failures
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f" -> {detail}"))
    failures += 0 if ok else 1

dbg = gate_regex("debuggable.*?")  # the APK check (the manifest-source checks use android:debuggable\s*=)
if dbg is None: check("gate has an APK debuggable regex", False, "not found")
else:
    old = '        A: http://schemas.android.com/apk/res/android:debuggable(0x0101000f)=(type 0x12)0xffffffff'
    typed = '        A: http://schemas.android.com/apk/res/android:debuggable(0x0101000f)=true'
    safe = '        A: http://schemas.android.com/apk/res/android:allowBackup(0x01010280)=true'
    check("catches the old aapt style (=(type 0x12)0xffffffff)", bool(dbg.search(old)))
    check("catches the typed aapt2 style (=true)", bool(dbg.search(typed)), "a debuggable APK would be reported as clean")
    check("does not flag an unrelated attribute", not dbg.search(safe))
check("the gate treats an unreadable manifest as a failure (aapt2 error -> FAIL, not PASS)",
      "returncode" in src[src.find("xmltree") - 200: src.find("xmltree") + 400] or "check=True" in src[src.find("xmltree") - 200: src.find("xmltree") + 400],
      "the xmltree output is read with no return-code or empty-output check: a failed aapt2 run produces an empty string and the APK passes")
sys.exit(1 if failures else 0)
