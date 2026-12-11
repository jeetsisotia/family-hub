#!/usr/bin/env python3
"""Merge shard results into the Android QA matrix and defect list.

    report.py RESULTS_DIR... --out qa-report [--mode targeted|full] [--api 34] [--gate]

Writes qa-matrix.md / qa-matrix.json (one row per route: status, group, taps, findings, evidence) and defects.md
(every fail/warn finding, grouped, with the screenshot path to confirm). With --gate, exits 1 on any fail.
Also appends to GITHUB_STEP_SUMMARY when set. Status meanings: pass, warn (design/accessibility candidate to confirm
on the screenshot), fail (crash, ANR, unwired route, empty screen, hang), untested (in matrix, not run this time).
"""
import argparse, json, os, pathlib, collections

ap = argparse.ArgumentParser()
ap.add_argument("dirs", nargs="+")
ap.add_argument("--out", default="qa-report")
ap.add_argument("--mode", default="targeted")
ap.add_argument("--api", default="34")
ap.add_argument("--gate", action="store_true")
a = ap.parse_args()

HERE = pathlib.Path(__file__).parent
matrix = json.loads((HERE / "matrix.json").read_text())["routes"]
res = {}
for d in a.dirs:
    for f in pathlib.Path(d).rglob("results.jsonl"):
        for line in f.read_text().splitlines():
            try:
                r = json.loads(line)
            except ValueError:
                continue
            res[r["route"]] = r
out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)
rows, defects = [], []
for m in matrix:
    r = res.get(m["route"])
    if r is None:
        rows.append({**m, "status": "untested", "findings": [], "taps": 0}); continue
    rows.append({**m, "status": r["status"], "findings": r["findings"], "taps": len(r["taps"]), "seconds": r["dt"],
                 "evidence": f"{r['id']}/base.jpg"})
    for kind, msg in r["findings"]:
        defects.append({"route": m["route"], "group": m["group"], "kind": kind, "message": msg, "evidence": f"{r['id']}/base.jpg"})
extra = [r for rt, r in res.items() if rt not in {m["route"] for m in matrix} and not rt.split(":")[0] in ("dark", "solid")]
count = collections.Counter(r["status"] for r in rows)
(out / "qa-matrix.json").write_text(json.dumps({"mode": a.mode, "api": a.api, "summary": count, "rows": rows}, indent=1))
icon = {"pass": "✅", "warn": "⚠️", "fail": "❌", "blocked": "⛔", "untested": "·"}
md = [f"# Android QA matrix — {a.mode}, API {a.api}", "",
      f"Pass {count['pass']} · Warn {count['warn']} · Fail {count['fail']} · Blocked {count['blocked']} · Not run {count['untested']} (of {len(rows)} routes)", "",
      "| Workspace | Route | Status | Taps | Findings |", "|---|---|---|---|---|"]
for r in sorted(rows, key=lambda x: (x["group"], x["route"])):
    f = "; ".join(m for _, m in r["findings"])[:140]
    md.append(f"| {r['group']} | `{r['route']}` | {icon[r['status']]} {r['status']} | {r['taps']} | {f} |")
(out / "qa-matrix.md").write_text("\n".join(md) + "\n")
dm = ["# Candidate defects", "", "Each item is a detector finding. Confirm it on the screenshot before fixing; record the confirmed ones in docs/ANDROID_QA_MATRIX.md.", ""]
by = collections.defaultdict(list)
for d in defects:
    by[(d["kind"], d["message"].split(",")[0].split(" e.g.")[0])].append(d)
for (kind, msg), ds in sorted(by.items(), key=lambda kv: (kv[0][0] not in ("crash", "anr", "functional"), -len(kv[1]))):
    dm.append(f"## [{kind}] {msg} — {len(ds)} screen(s)")
    dm += [f"- `{d['route']}` ({d['group']}) — {d['evidence']}" for d in ds[:40]]
    dm.append("")
if not defects:
    dm.append("None detected.")
(out / "defects.md").write_text("\n".join(dm) + "\n")
print("\n".join(md[:4]))
s = os.environ.get("GITHUB_STEP_SUMMARY")
if s:
    with open(s, "a") as fh:
        fh.write("\n".join(md[:60]) + ("\n\n…full matrix in the qa-report artifact.\n" if len(md) > 60 else "\n") + "\n" + "\n".join(dm[:80]) + "\n")
if a.gate and count["fail"]:
    print(f"::error::{count['fail']} route(s) failed.")
    raise SystemExit(1)
