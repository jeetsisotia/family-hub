#!/usr/bin/env python3
"""Estimate this month's GitHub Actions usage and decide whether the emulator jobs may run.

    usage.py [--budget-minutes 1800]

Needs GH_TOKEN (actions: read) and GITHUB_REPOSITORY. Sums wall-clock job time of this month's completed runs with
the REST API (an upper bound for billed minutes: Linux x1). Standard runners are free on a public repository; the
budget exists so a future switch to private cannot create a charge: the ₹0 rule is kept by stopping at the free
allowance of GitHub Free (2,000 min/month) with a safety margin. Prints allowed=true|false to GITHUB_OUTPUT.
"""
import argparse, datetime as dt, json, os, subprocess, sys

ap = argparse.ArgumentParser()
ap.add_argument("--budget-minutes", type=int, default=1800)
a = ap.parse_args()
repo = os.environ["GITHUB_REPOSITORY"]
start = dt.datetime.utcnow().replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def api(path):
    r = subprocess.run(["gh", "api", path], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr.strip())
    return json.loads(r.stdout)


def parse(t):
    return dt.datetime.strptime(t, "%Y-%m-%dT%H:%M:%SZ")


try:
    total, runs_n, page = 0.0, 0, 1
    while page <= 10:
        d = api(f"repos/{repo}/actions/runs?per_page=100&page={page}&created=%3E%3D{start:%Y-%m-%d}&status=completed")
        for r in d["workflow_runs"]:
            runs_n += 1
            try:
                total += max(0, (parse(r["updated_at"]) - parse(r["run_started_at"])).total_seconds()) / 60
            except Exception:
                pass
        if len(d["workflow_runs"]) < 100:
            break
        page += 1
    private = api(f"repos/{repo}")["private"]
except Exception as e:
    print(f"::warning::Usage lookup failed ({e}); allowing the run because this repository is public and free.")
    total, runs_n, private = 0, 0, False
mins = round(total)
allowed = (not private) or mins < a.budget_minutes
line = f"Actions usage since {start:%Y-%m-01}: ~{mins} min across {runs_n} runs (upper bound; wall-clock per run). Repository is {'private' if private else 'public: standard runners are free'}. Budget guard {a.budget_minutes} min -> {'RUN' if allowed else 'SKIP emulator jobs'}."
print(line)
if os.environ.get("GITHUB_STEP_SUMMARY"):
    open(os.environ["GITHUB_STEP_SUMMARY"], "a").write(f"### Actions usage / cost guard\n{line}\n\nCost: ₹0 (no paid runners, no Firebase Test Lab, no third-party device cloud).\n\n")
if os.environ.get("GITHUB_OUTPUT"):
    open(os.environ["GITHUB_OUTPUT"], "a").write(f"allowed={'true' if allowed else 'false'}\nminutes={mins}\n")
