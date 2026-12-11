#!/usr/bin/env python3
"""Decide whether a PR may merge from its check runs (JSON on stdin, GitHub check-runs API shape).

Merges only when every required check is present, completed and successful, and no other check failed.
Exit 0 = merge allowed, 1 = refused (reason printed). Used by tools/merge/waitmerge.sh; tested by gate_test.py.
"""
import json, sys

REQUIRED = ("assemble-debug", "tests", "rules")
# android-compile runs only for changes to these paths (see android-compile.yml); then it is required too.
ANDROID_PATHS = ("app/", "build.gradle.kts", "settings.gradle.kts", "gradle.properties", ".github/workflows/android-compile.yml")

def required_for(changed_files):
    android = any(f.startswith(ANDROID_PATHS) or f in ANDROID_PATHS for f in changed_files)
    return REQUIRED + (("android-compile",) if android else ())
OK = {"success", "skipped", "neutral"}

def decide(runs, required=REQUIRED):
    latest = {}
    for r in runs:  # a re-run creates a newer run with the same name; the newest wins
        n = r.get("name", "")
        if n not in latest or (r.get("id") or 0) > (latest[n].get("id") or 0):
            latest[n] = r
    problems = []
    for name in required:
        r = latest.get(name)
        if r is None: problems.append(name + ":missing")
        elif r.get("status") != "completed": problems.append(name + ":" + str(r.get("status")))
        elif r.get("conclusion") != "success": problems.append(name + ":" + str(r.get("conclusion")))
    for name, r in latest.items():
        if name in required: continue
        if r.get("status") != "completed": problems.append(name + ":" + str(r.get("status")))
        elif r.get("conclusion") not in OK: problems.append(name + ":" + str(r.get("conclusion")))
    return (not problems), problems

if __name__ == "__main__":
    # argv[1]: file listing the PR's changed paths, one per line (missing file = assume Android changed).
    try: changed = open(sys.argv[1]).read().split()
    except (IndexError, OSError): changed = ["app/"]
    ok, problems = decide(json.load(sys.stdin).get("check_runs", []), required_for(changed))
    print("MERGE ALLOWED" if ok else "NOT MERGED: " + ", ".join(problems))
    sys.exit(0 if ok else 1)
