#!/usr/bin/env python3
"""Exact coverage and status counts of a finished full QA run, read from the job logs (artifact downloads are blocked here).

    GITHUB_REPOSITORY=owner/repo count_run.py RUN_ID [OUT.md]

One EVIDENCE line per route-run is printed by crawl.py ("::group::EVIDENCE <route> [<status>]"; dark runs are "dark:<route>").
Counts are per Android version and appearance against the 195-route matrix (tools/android-qa/matrix.json); anything in the
matrix that no job reported is NOT TESTED. Also prints job wall/runner minutes for the shard benchmark.
"""
import collections, datetime as dt, json, os, pathlib, re, subprocess, sys

run = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else None
repo = os.environ["GITHUB_REPOSITORY"]
matrix = [m["route"] for m in json.loads((pathlib.Path(__file__).parent / "matrix.json").read_text())["routes"]]
gh = lambda path: subprocess.run(["gh", "api", path], capture_output=True, text=True).stdout
info = json.loads(gh(f"repos/{repo}/actions/runs/{run}"))
jobs = json.loads(gh(f"repos/{repo}/actions/runs/{run}/jobs?per_page=100"))["jobs"]
seen = collections.defaultdict(dict)       # (api, variant) -> route -> status
iso = lambda t: dt.datetime.fromisoformat(t.replace("Z", "+00:00"))
minutes = {}
for j in jobs:
    m = re.match(r"emulator \((\d+), (\d+)", j["name"])
    if j["started_at"] and j["completed_at"]:
        minutes[j["name"]] = (iso(j["completed_at"]) - iso(j["started_at"])).total_seconds() / 60
    if not m:
        continue
    api = m.group(2)
    for line in subprocess.run(["gh", "api", f"repos/{repo}/actions/jobs/{j['id']}/logs"], capture_output=True, text=True).stdout.splitlines():
        g = re.search(r"(?:::group::|##\[group\])EVIDENCE (\S+) \[(\w+)\]", line)
        if g:
            route, status = g.groups()
            variant = "dark" if route.startswith("dark:") else "light"
            seen[(api, variant)][route.removeprefix("dark:")] = status
lines = [f"# Full QA run {run} — commit {info['head_sha']}", "", f"Workflow run: {info['html_url']}", "",
         "| Android | Appearance | Covered | PASS | FAIL | WARNING | BLOCKED | NOT TESTED |", "|---|---|---|---|---|---|---|---|"]
for api in ("34", "36"):
    for variant in ("light", "dark"):
        d = seen[(api, variant)]
        c = collections.Counter(d.get(r, "untested") for r in matrix)
        ran = len(matrix) - c["untested"]
        lines.append(f"| {api} | {variant} | {ran}/{len(matrix)} | {c['pass']} | {c['fail']} | {c['warn']} | {c['blocked']} | {c['untested']} |")
em = {k: v for k, v in minutes.items() if k.startswith("emulator")}
if em:
    starts = [iso(j["started_at"]) for j in jobs if j["name"].startswith("emulator") and j["started_at"]]
    ends = [iso(j["completed_at"]) for j in jobs if j["name"].startswith("emulator") and j["completed_at"]]
    lines += ["", f"Emulator jobs: {len(em)}; runner minutes {sum(em.values()):.0f}; longest job {max(em.values()):.1f} min; "
              f"first start to last end {(max(ends) - min(starts)).total_seconds() / 60:.1f} min."]
bad = [(a, v, r, s) for (a, v), d in seen.items() for r, s in d.items() if s in ("fail", "blocked", "warn")]
lines += ["", "## Non-pass route runs", ""] + [f"- Android {a} {v}: `{r}` {s}" for a, v, r, s in sorted(bad)]
text = "\n".join(lines) + "\n"
print(text)
if out:
    pathlib.Path(out).write_text(text)
