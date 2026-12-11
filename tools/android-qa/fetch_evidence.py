#!/usr/bin/env python3
"""Read QA evidence from a finished run's job logs (works where artifact downloads are blocked).

    fetch_evidence.py RUN_ID OUT_DIR   (needs the gh CLI and read access)

Writes OUT_DIR/evidence.txt (route results, findings, labels, taps, e2e steps) and OUT_DIR/shots/<id>.jpg decoded from
SHOT_<id>:<base64> lines. Contains only synthetic-data screens; secrets are masked by Actions in the log itself.
"""
import base64, json, pathlib, re, subprocess, sys

run, out = sys.argv[1], pathlib.Path(sys.argv[2])
(out / "shots").mkdir(parents=True, exist_ok=True)
import os
repo = os.environ.get("GITHUB_REPOSITORY") or re.search(r"github.com[:/]([^/]+/[^/.]+?)(?:\.git)?$", subprocess.run(["git", "config", "--get", "remote.origin.url"], capture_output=True, text=True).stdout.strip().split("@")[-1]).group(1)
jobs = json.loads(subprocess.run(["gh", "api", f"repos/{repo}/actions/runs/{run}/jobs?per_page=100"], capture_output=True, text=True).stdout)["jobs"]
ev = open(out / "evidence.txt", "w")
for j in jobs:
    ev.write(f"\n===== {j['name']} [{j['conclusion']}] =====\n")
    log = subprocess.run(["gh", "api", f"repos/{repo}/actions/jobs/{j['id']}/logs"], capture_output=True, text=True).stdout
    for line in log.splitlines():
        line = re.sub(r"^\S+Z ", "", line)
        m = re.match(r"SHOT_(\S+?):([A-Za-z0-9+/=]+)$", line)
        if m:
            (out / "shots" / (m.group(1) + ".jpg")).write_bytes(base64.b64decode(m.group(2))); ev.write(f"[screenshot shots/{m.group(1)}.jpg]\n")
        elif re.match(r"(PASS|WARN|FAIL) |FINDING|TAP |labels:|E2E |  - |::group::(EVIDENCE|E2E)|UI nodes|    \w+ t=|##\[error\]", line):
            ev.write(line[:400] + "\n")
print("wrote", out / "evidence.txt")
