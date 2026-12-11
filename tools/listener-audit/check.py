#!/usr/bin/env python3
"""A02 listener audit: every Firestore snapshot listener must be released.

A listener is accepted when it is (a) assigned to a name that is later released with <name>.remove(),
(b) the value returned from a function typed ListenerRegistration (the caller releases it), or
(c) listed in ALLOWED with a reason. Anything else fails, so a leaked listener cannot be merged.
Run: python3 tools/listener-audit/check.py  (exit 1 on a finding).  --self-test runs the built-in cases.
"""
import re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2] / "app/src/main/java"
ALLOWED = {
    # The singleton owns call identity for the whole process (a foreground call service outlives the Activity).
    "com/familyhub/app/data/remote/AuthRepository.kt:54": "process-lifetime singleton auth listener",
}

def findings(text):
    out = []
    lines = text.splitlines()
    for i, ln in enumerate(lines):
        if re.search(r"\.addAuthStateListener\(", ln):
            m = re.search(r"addAuthStateListener\((\w+)\)", ln)
            if m and not re.search(r"removeAuthStateListener\(%s\)" % m.group(1), text):
                out.append((i + 1, "auth listener is never removed"))
            continue
        if not re.search(r"\.addSnapshotListener\s*[({]", ln):
            continue
        # the chain starts on the nearest earlier line that does not begin with '.'
        j = i
        while j > 0 and lines[j].lstrip().startswith("."):
            j -= 1
        head = lines[j]
        if j == i or lines[j].lstrip().startswith("."):
            pass
        m = re.search(r"(?:(?:val|var)\s+)?(\w+)\s*=\s*(?!=)", head)
        prev = lines[j - 1] if j > 0 else ""
        if re.search(r"fun \w+\(.*\)\s*:\s*ListenerRegistration", head + " " + prev) or re.search(r"\bListenerRegistration\s*=\s*$", head):
            continue  # the caller releases the returned registration
        if not m:
            out.append((i + 1, "listener is not stored, so it can never be released"))
        elif not re.search(r"\b%s\??\.remove\(\)" % re.escape(m.group(1)), text):
            out.append((i + 1, f"'{m.group(1)}' is never released with .remove()"))
    return out

def self_test():
    ok = "val reg = ref.addSnapshotListener { a, b -> }\nawaitClose { reg.remove() }\n"
    bad = "val reg = ref.addSnapshotListener { a, b -> }\nawaitClose { }\n"
    ret = "fun listen(u: String): ListenerRegistration =\n  col(u).addSnapshotListener { s, e -> }\n"
    leak = "col.addSnapshotListener { s, e -> }\n"
    assert not findings(ok), "released listener flagged"
    assert findings(bad), "leak not caught"
    assert not findings(ret), "returned registration flagged"
    assert findings(leak), "unstored listener not caught"
    print("listener-audit self-test PASSED")

def main():
    if "--self-test" in sys.argv:
        return self_test()
    bad = 0
    for p in sorted(ROOT.rglob("*.kt")):
        rel = str(p.relative_to(ROOT))
        for line, why in findings(p.read_text()):
            if f"{rel}:{line}" in ALLOWED:
                continue
            print(f"{rel}:{line}: {why}"); bad += 1
    if bad:
        print(f"FAILED: {bad} listener(s) not released"); sys.exit(1)
    print("listener audit PASSED")

if __name__ == "__main__":
    main()
