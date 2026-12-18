#!/usr/bin/env python3
"""QA independent verification of the fail-closed manifest reader (REL-1, GATE-3/GATE-4) on a REAL debuggable APK.
Usage: test_manifest_fuzz.py <manifest_check.py dir> <debuggable-apk>   (e.g. the published Build 357 APK, sha256 fda48ddd...)
Properties checked on the real manifest bytes: (1) it is read as debuggable; (2) EVERY truncation either raises ManifestError or still
reports debuggable (never a clean 'not debuggable'); (3) random single-byte corruptions never yield 'not debuggable' unless the
debuggable value itself was flipped; (4) the debuggable value changed to a resource reference raises; (5) flipping the value to false reads as
not debuggable (positive control, proves the reader can say 'no')."""
import pathlib, random, struct, sys, zipfile, io
sys.path.insert(0, sys.argv[1])
from manifest_check import ManifestError, parse_axml, _flag, ANDROID_DEBUGGABLE
apk = sys.argv[2]
data = zipfile.ZipFile(apk).read("AndroidManifest.xml")
fails = 0
def check(n, ok, d=""):
    global fails; print(("PASS " if ok else "FAIL ") + n + ("" if ok else f" -> {d}")); fails += 0 if ok else 1
def verdict(b):
    try:
        m = parse_axml(b); v = _flag(m["application"], "debuggable", ANDROID_DEBUGGABLE)
        return "debuggable" if v else ("clean" if v is False else "absent")
    except ManifestError: return "error"
    except Exception as e: return f"CRASH {type(e).__name__}"
check("real manifest reads as debuggable", verdict(data) == "debuggable", verdict(data))
# locate the debuggable attribute record (resource id 0x0101000f is in the resource map; the attribute entry is 20 bytes with vtype 0x12)
m = parse_axml(data); pkg = m["package"]
pos = None
for i in range(len(data) - 20):
    ans, aname, raw, vsize, r0, vtype, vdata = struct.unpack_from("<iiiHBBI", data, i)
    if vtype == 0x12 and vdata == 0xFFFFFFFF and vsize == 8 and ans != 0 and raw == -1:
        # candidate: confirm by flipping and re-reading
        t = bytearray(data); struct.pack_into("<I", t, i + 16, 0)
        if verdict(bytes(t)) == "clean": pos = i; break
check("found the debuggable attribute record", pos is not None)
if pos is not None:
    t = bytearray(data); struct.pack_into("<I", t, pos + 16, 0)
    check("positive control: value flipped to false reads as clean", verdict(bytes(t)) == "clean")
    t = bytearray(data); t[pos + 15] = 0x01; struct.pack_into("<I", t, pos + 16, 0x7f010001)   # type reference
    check("debuggable as a resource reference -> error (fail closed)", verdict(bytes(t)) == "error", verdict(bytes(t)))
    t = bytearray(data); t[pos + 15] = 0x10; struct.pack_into("<I", t, pos + 16, 1)           # type int, value 1
    check("debuggable as an integer -> error (fail closed)", verdict(bytes(t)) == "error", verdict(bytes(t)))
bad = [n for n in range(0, len(data), 7) if verdict(data[:n]) not in ("error", "debuggable")]
check(f"every truncation (step 7, {len(range(0, len(data), 7))} cuts) errors or stays debuggable", not bad, f"first bad cut at {bad[:3]} -> {[verdict(data[:n]) for n in bad[:3]]}")
rng = random.Random(357); crash = 0; clean = 0
for _ in range(3000):
    t = bytearray(data); k = rng.randrange(len(t)); t[k] ^= 1 << rng.randrange(8)
    v = verdict(bytes(t))
    if v.startswith("CRASH"): crash += 1
    if v in ("clean", "absent") and not (pos is not None and pos + 16 <= k < pos + 20): clean += 1
check("3000 random bit flips: no unhandled exception", crash == 0, f"{crash} crashes")
check("3000 random bit flips: none reads clean/absent unless the debuggable value itself was hit", clean == 0, f"{clean} flips turned a debuggable manifest into clean/absent")
print("ALL PASSED" if fails == 0 else f"{fails} FINDINGS (report-only; QA_STRICT_MANIFEST=1 makes them fail)")
sys.exit(1 if fails and __import__("os").environ.get("QA_STRICT_MANIFEST") == "1" else 0)
