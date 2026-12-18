#!/usr/bin/env python3
"""Regression tests for the fail-closed production gate (QA GATE-3/GATE-4).
Optional real-APK controls: PROD_GATE_DEBUGGABLE_APK (must be rejected, e.g. published Build 357) and
PROD_GATE_CANDIDATE_APK (must be accepted). Usage: test_prod_gate.py"""
import os, pathlib, struct, subprocess, sys, tempfile, zipfile
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from manifest_check import ManifestError, apk_manifest_flags, aapt2_debuggable, run_aapt2_xmltree, parse_axml

fails = 0
def check(name, ok, detail=""):
    global fails
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f" -> {detail}"))
    fails += 0 if ok else 1
def raises(fn, *a):
    try: fn(*a)
    except ManifestError: return True
    except Exception as e: return f"wrong exception {type(e).__name__}: {e}"
    return False

# ---- synthetic binary manifest builder (UTF-16 string pool)
def build_axml(pkg="com.familyhub.app", app_attrs=()):
    names = ["package", "debuggable", "usesCleartextTraffic", "networkSecurityConfig", "manifest", "application", pkg, "name"]
    idx = {n: i for i, n in enumerate(names)}
    sp = bytearray()
    offs = []
    for n in names:
        offs.append(len(sp)); b = n.encode("utf-16le"); sp += struct.pack("<H", len(n)) + b + b"\x00\x00"
    while len(sp) % 4: sp += b"\x00"
    sp = bytes(sp)
    pool_hdr = 28 + 4 * len(names)
    pool = struct.pack("<HHI", 1, 28, pool_hdr + len(sp)) + struct.pack("<IIIII", len(names), 0, 0, pool_hdr, 0)
    pool += b"".join(struct.pack("<I", o) for o in offs) + sp
    rid = {"debuggable": 0x0101000F, "usesCleartextTraffic": 0x010104EC, "networkSecurityConfig": 0x01010527}
    resmap_ids = [rid.get(n, 0) for n in names]
    resmap = struct.pack("<HHI", 0x0180, 8, 8 + 4 * len(names)) + b"".join(struct.pack("<I", r) for r in resmap_ids)
    def attr(nm, vtype, vdata, raw=-1): return struct.pack("<iiiHBBI", -1, idx[nm], raw, 8, 0, vtype, vdata)
    def element(name, attrs):
        body = struct.pack("<iiHHHHHH", -1, idx[name], 20, 20, len(attrs), 0, 0, 0) + b"".join(attrs)
        return struct.pack("<HHIII", 0x0102, 16, 16 + len(body), 1, 0xFFFFFFFF) + body
    man = element("manifest", [attr("package", 0x03, idx[pkg], raw=idx[pkg])])
    app = element("application", list(app_attrs))
    inner = pool + resmap + man + app
    return struct.pack("<HHI", 3, 8, 8 + len(inner)) + inner
def boolattr(nm, v): return struct.pack("<iiiHBBI", -1, ["package", "debuggable", "usesCleartextTraffic", "networkSecurityConfig", "manifest", "application", "x", "name"].index(nm), -1, 8, 0, 0x12, 0xFFFFFFFF if v else 0)

def apk_with(data):
    d = tempfile.mkdtemp(); p = os.path.join(d, "t.apk")
    with zipfile.ZipFile(p, "w") as z:
        if data is not None: z.writestr("AndroidManifest.xml", data)
    return p

# ---- binary manifest reader
f = apk_manifest_flags(apk_with(build_axml(app_attrs=[boolattr("debuggable", True)])))
check("binary manifest: debuggable=true is detected", f["debuggable"] is True, f)
f = apk_manifest_flags(apk_with(build_axml(app_attrs=[boolattr("debuggable", False)])))
check("binary manifest: debuggable=false accepted", f["debuggable"] is False, f)
f = apk_manifest_flags(apk_with(build_axml(app_attrs=[])))
check("binary manifest: absent flag means not debuggable", f["debuggable"] is False and f["package"] == "com.familyhub.app", f)
f = apk_manifest_flags(apk_with(build_axml(app_attrs=[boolattr("usesCleartextTraffic", True)])))
check("binary manifest: cleartext detected", f["cleartext"] is True, f)
check("empty manifest is rejected (GATE-4)", raises(apk_manifest_flags, apk_with(b"")) is True)
check("missing manifest entry is rejected (GATE-4)", raises(apk_manifest_flags, apk_with(None)) is True)
check("truncated manifest is rejected (GATE-4)", raises(apk_manifest_flags, apk_with(build_axml()[:60])) is True)
check("garbage manifest is rejected (GATE-4)", raises(apk_manifest_flags, apk_with(b"not xml at all, definitely")) is True)
check("not a zip is rejected (GATE-4)", raises(apk_manifest_flags, "/nonexistent.apk") is True)

# ---- aapt2 text, both styles (GATE-3)
def tree(val):
    attr = "" if val is None else f"        A: http://schemas.android.com/apk/res/android:debuggable(0x0101000f)={val}\n"
    return ("N: android=http://schemas.android.com/apk/res/android\n  E: manifest (line=2)\n"
            "    A: package=\"com.familyhub.app\" (Raw: \"com.familyhub.app\")\n    E: application (line=5)\n" + attr +
            "      E: activity (line=9)\n        A: http://schemas.android.com/apk/res/android:name(0x01010003)=\"x\"\n")
check("aapt2 old style =(type 0x12)0xffffffff -> debuggable", aapt2_debuggable(tree("(type 0x12)0xffffffff")) is True)
check("aapt2 new style =true -> debuggable (GATE-3)", aapt2_debuggable(tree("true")) is True)
check("aapt2 =false -> not debuggable", aapt2_debuggable(tree("false")) is False)
check("aapt2 old style =(type 0x12)0x0 -> not debuggable", aapt2_debuggable(tree("(type 0x12)0x0")) is False)
check("aapt2 absent attribute -> not debuggable", aapt2_debuggable(tree(None)) is False)
check("aapt2 unrecognised value is rejected", raises(aapt2_debuggable, tree("maybe")) is True)
check("aapt2 empty output is rejected (GATE-4)", raises(aapt2_debuggable, "") is True)
check("aapt2 output without application element is rejected (GATE-4)", raises(aapt2_debuggable, "N: android=x\n  E: manifest (line=2)\n") is True)
check("a debuggable attribute on a CHILD element does not count for the application", aapt2_debuggable(
    "  E: manifest (line=2)\n    E: application (line=5)\n      E: activity (line=9)\n        A: http://schemas.android.com/apk/res/android:debuggable(0x0101000f)=true\n") is False)
fake = tempfile.mkdtemp() + "/aapt2"
open(fake, "w").write("#!/bin/sh\necho boom >&2\nexit 3\n"); os.chmod(fake, 0o755)
check("failing aapt2 command is rejected (GATE-4)", raises(run_aapt2_xmltree, fake, "x.apk") is True)

# ---- the gate end to end on synthetic APKs
def gate(apk):
    env = dict(os.environ); env.pop("AAPT2", None)
    return subprocess.run([sys.executable, str(HERE / "prod_gate.py"), apk], capture_output=True, text=True, env=env, cwd=HERE.parent.parent)
r = gate(apk_with(build_axml(app_attrs=[boolattr("debuggable", True)])))
check("gate exits 1 for a debuggable APK", r.returncode == 1 and "DEBUGGABLE" in r.stdout, r.stdout[-300:])
r = gate(apk_with(build_axml(app_attrs=[boolattr("debuggable", False)])))
check("gate exits 0 for a non-debuggable APK", r.returncode == 0, r.stdout[-300:])
r = gate(apk_with(b""))
check("gate exits 1 for an empty manifest", r.returncode == 1 and "fail closed" in r.stdout, r.stdout[-300:])
r = gate(apk_with(build_axml(pkg="com.evil.app")))
check("gate exits 1 for another application id", r.returncode == 1, r.stdout[-300:])

# ---- real-APK controls (CI and local, when supplied)
neg = os.environ.get("PROD_GATE_DEBUGGABLE_APK")
if neg:
    r = gate(neg); check(f"REAL negative control rejected: {neg}", r.returncode == 1 and "DEBUGGABLE" in r.stdout, r.stdout[-300:])
pos = os.environ.get("PROD_GATE_CANDIDATE_APK")
if pos:
    r = gate(pos); check(f"REAL candidate accepted: {pos}", r.returncode == 0, r.stdout[-400:])
print("ALL PASSED" if fails == 0 else f"{fails} FAILED")
sys.exit(1 if fails else 0)
