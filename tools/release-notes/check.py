#!/usr/bin/env python3
"""Release-notes gate for a published APK.

    check.py --build N --previous P      (in build-apk before the release tag is reserved)
    check.py --self-test

Build N may be published only if:
  * web/whats-new.json is byte-for-byte the Android asset (one shared file, kept in sync), and every line is short and
    plain (the same limits the app's own tests use);
  * when any app source changed since the previous published build P, the notes have at least one release with
    P < build <= N, so people learn what changed. Notes may be written ahead with the expected build number; an entry
    for a run number that failed still counts at the next published build (the app shows notes for builds <= its own).
"""
import json, pathlib, re, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
ANDROID = "app/src/main/assets/whats-new.json"
WEB = "web/whats-new.json"
TECH = re.compile(r"(?i)\b(api|sse|json|regex|firestore|null|exception)\b")


def problems(android_text, web_text, n, p, app_changed):
    out = []
    if android_text != web_text:
        out.append(f"{WEB} differs from {ANDROID}: copy the Android file over the web one")
    try:
        rel = json.loads(android_text)["releases"]
    except Exception as e:  # noqa: BLE001
        return out + [f"{ANDROID} is not readable: {e}"]
    ids = [r.get("id") for r in rel]
    if len(set(ids)) != len(ids) or ids != sorted(ids, reverse=True):
        out.append("release ids must be unique and listed newest first")
    for r in rel:
        for it in r.get("items", []):
            t = it.get("text", "")
            if not t or len(t) > 220 or TECH.search(t):
                out.append(f"release {r.get('id')}: a line is empty, longer than 220 characters or uses a technical word: {t[:60]!r}")
    if app_changed and not any(p < int(r.get("build", 0)) <= n for r in rel):
        out.append(f"app source changed since build {p} but {ANDROID} has no release with {p} < build <= {n}: "
                   f"add plain-language notes (build {n}) to both files before publishing")
    return out


def self_test():
    ok = {"releases": [{"id": 2, "build": 12, "web": False, "date": "", "title": "t", "items": [{"emoji": "x", "text": "Plain words."}]},
                       {"id": 1, "build": 10, "web": True, "date": "", "title": "t", "items": [{"emoji": "x", "text": "Older."}]}]}
    s = json.dumps(ok)
    assert problems(s, s, 12, 10, True) == [], "notes for the build pass"
    assert problems(s, s, 13, 10, True) == [], "notes written for a failed run number count at the next build"
    assert problems(s, s, 14, 12, True), "app changed, no new notes: fail"
    assert problems(s, s, 14, 12, False) == [], "no app change: no notes needed"
    assert problems(s, s + " ", 12, 10, True), "web copy must match"
    bad = json.loads(s); bad["releases"][0]["items"][0]["text"] = "Fixed a Firestore exception"
    assert problems(json.dumps(bad), json.dumps(bad), 12, 10, True), "technical words fail"
    rev = json.loads(s); rev["releases"].reverse()
    assert problems(json.dumps(rev), json.dumps(rev), 12, 10, True), "order is checked"
    print("release-notes self-test: PASS")


def main(argv):
    if "--self-test" in argv:
        self_test(); return 0
    n = int(argv[argv.index("--build") + 1]); p = int(argv[argv.index("--previous") + 1])
    changed = subprocess.run(["git", "diff", "--quiet", f"build-{p}", "HEAD", "--", "app/src/main", f":(exclude){ANDROID}"], cwd=ROOT).returncode != 0
    errs = problems((ROOT / ANDROID).read_text(encoding="utf-8"), (ROOT / WEB).read_text(encoding="utf-8"), n, p, changed)
    for e in errs:
        print(f"::error::Release notes: {e}")
    print(f"release-notes: {'FAIL' if errs else 'PASS'} (build {n}, previous published {p}, app changed: {changed})")
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
