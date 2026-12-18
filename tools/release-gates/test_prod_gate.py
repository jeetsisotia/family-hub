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
open(fake, "w").write("#!/bin/sh\necho boom >&2\nexit 3\n"); os.chmod(fake, 0o700)
check("failing aapt2 command is rejected (GATE-4)", raises(run_aapt2_xmltree, fake, "x.apk") is True)

# ---- the gate end to end on synthetic APKs
def gate(apk):
    env = dict(os.environ); env.pop("AAPT2", None); env.pop("REQUIRE_AAPT2", None)
    return subprocess.run([sys.executable, str(HERE / "prod_gate.py"), apk], capture_output=True, text=True, env=env, cwd=HERE.parent.parent)
r = gate(apk_with(build_axml(app_attrs=[boolattr("debuggable", True)])))
check("gate exits 1 for a debuggable APK", r.returncode == 1 and "DEBUGGABLE" in r.stdout, r.stdout[-300:])
r = gate(apk_with(build_axml(app_attrs=[boolattr("debuggable", False)])))
check("gate exits 0 for a non-debuggable APK", r.returncode == 0, r.stdout[-300:])
r = gate(apk_with(b""))
check("gate exits 1 for an empty manifest", r.returncode == 1 and "fail closed" in r.stdout, r.stdout[-300:])
r = gate(apk_with(build_axml(pkg="com.evil.app")))
check("gate exits 1 for another application id", r.returncode == 1, r.stdout[-300:])

# ---- GATE-6 / GATE-7: fuzz regression. Corrupting a DEBUGGABLE manifest may raise ManifestError or still read as debuggable;
# it must NEVER read as "not debuggable", and must never escape as a raw struct/index/value error.
import random
def fuzz_flips(data, positions, label):
    bad_clean, bad_exc = [], []
    for bit in positions:
        b = bytearray(data); b[bit // 8] ^= 1 << (bit % 8)
        try:
            flags = apk_manifest_flags(apk_with(bytes(b)))
            if flags["debuggable"] is not True: bad_clean.append(bit)
        except ManifestError:
            pass
        except Exception as e:
            bad_exc.append((bit, type(e).__name__))
    check(f"fuzz {label}: no corruption reads as not-debuggable ({len(positions)} flips)", not bad_clean, bad_clean[:5])
    check(f"fuzz {label}: no raw exception escapes ({len(positions)} flips)", not bad_exc, bad_exc[:5])
dbg = build_axml(app_attrs=[boolattr("debuggable", True)])
# Exempt only the 4-byte NAME INDEX of the debuggable attribute (the last attribute, 20 bytes at the end): re-pointing it at another string
# changes the attribute's resource id with it (Android resolves the id through that same index), i.e. a genuinely different, valid manifest.
# That case is covered by the mandatory aapt2 cross-check and by the on-device "not debuggable" check in the upgrade job.
name_idx = range((len(dbg) - 20 + 4) * 8, (len(dbg) - 20 + 8) * 8)
fuzz_flips(dbg, [b for b in range(len(dbg) * 8) if b not in name_idx], "synthetic manifest, every single-bit flip")
# GATE-8: a name index OUTSIDE the string pool must be rejected (it used to read as "absent = not debuggable")
import struct as _st
for hi in (0x01, 0x40, 0x80):
    o = bytearray(dbg); at = len(dbg) - 20 + 4
    o[at + 3] = hi   # high byte of the attribute's name index
    check(f"GATE-8: attribute name index high byte {hi:#x} -> rejected", raises(apk_manifest_flags, apk_with(bytes(o))) is True)
# a name bit flipped while the resource id stays: previously read as clean (GATE-7)
names_at = dbg.find("debuggable".encode("utf-16le"))
flipped = bytearray(dbg); flipped[names_at] ^= 0x01
check("GATE-7: name changed but resource id 0x0101000f kept -> rejected", raises(apk_manifest_flags, apk_with(bytes(flipped))) is True)
real = os.environ.get("PROD_GATE_DEBUGGABLE_APK")
if real:
    with zipfile.ZipFile(real) as z: real_manifest = z.read("AndroidManifest.xml")
    rnd = random.Random(20261218)
    fuzz_flips(real_manifest, [rnd.randrange(len(real_manifest) * 8) for _ in range(3000)], "real Build 357 manifest, 3000 seeded flips")
    for cut in range(0, len(real_manifest), 7):
        try:
            if apk_manifest_flags(apk_with(real_manifest[:cut]))["debuggable"] is not True: fails += 1; print("FAIL truncation read clean", cut); break
        except ManifestError: pass
        except Exception as e: fails += 1; print("FAIL truncation raw exception", cut, type(e).__name__); break
    else: print("PASS fuzz real manifest: every 7th-byte truncation fails closed")
# the gate must require aapt2 when REQUIRE_AAPT2=1
def gate_env(apk, **extra):
    env = dict(os.environ); env.pop("AAPT2", None); env.pop("REQUIRE_AAPT2", None); env.update(extra); env["PATH"] = "/usr/bin:/bin"
    return subprocess.run([sys.executable, str(HERE / "prod_gate.py"), apk], capture_output=True, text=True, env=env, cwd=HERE.parent.parent)
r = gate_env(apk_with(build_axml(app_attrs=[boolattr("debuggable", False)])), REQUIRE_AAPT2="1")
check("GATE-7: gate fails when aapt2 is mandatory but missing", r.returncode == 1 and "mandatory" in r.stdout, r.stdout[-200:])

# ---- real-APK controls (CI and local, when supplied)
neg = os.environ.get("PROD_GATE_DEBUGGABLE_APK")
if neg:
    r = gate(neg); check(f"REAL negative control rejected: {neg}", r.returncode == 1 and "DEBUGGABLE" in r.stdout, r.stdout[-300:])
pos = os.environ.get("PROD_GATE_CANDIDATE_APK")
if pos:
    r = gate(pos); check(f"REAL candidate accepted: {pos}", r.returncode == 0, r.stdout[-400:])
print("ALL PASSED" if fails == 0 else f"{fails} FAILED")
sys.exit(1 if fails else 0)
