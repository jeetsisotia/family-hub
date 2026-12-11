#!/usr/bin/env python3
"""Decide whether a PR may merge from its check runs (JSON on stdin, GitHub check-runs API shape).

Merges only when every required check is present, completed and successful, and no other check failed.
Exit 0 = merge allowed, 1 = refused (reason printed). Used by tools/merge/waitmerge.sh; tested by gate_test.py.
"""
import json, sys

REQUIRED = ("android-compile", "assemble-debug", "tests", "rules")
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
    ok, problems = decide(json.load(sys.stdin).get("check_runs", []))
    print("MERGE ALLOWED" if ok else "NOT MERGED: " + ", ".join(problems))
    sys.exit(0 if ok else 1)
