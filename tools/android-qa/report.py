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
VARIANTS = [("light", ""), ("dark", "dark:")] if a.mode == "full" else [("light", "")]
rows, defects = [], []
counts = {name: collections.Counter() for name, _ in VARIANTS}
for m in matrix:
    row = {**m, "taps": 0, "findings": []}
    for name, prefix in VARIANTS:
        r = res.get(prefix + m["route"])
        if r is None:
            row[name] = "untested"
        else:
            row[name] = r["status"]
            if name == "light":
                row.update({"taps": len(r["taps"]), "seconds": r["dt"], "evidence": f"{r['id']}/base.jpg"})
            row["findings"] += [(name, k, msg) for k, msg in r["findings"]]
            for kind, msg in r["findings"]:
                defects.append({"route": m["route"], "group": m["group"], "kind": kind, "message": msg, "variant": name,
                                "evidence": f"{r['id']}/base.jpg"})
        counts[name][row[name]] += 1
    order = ["fail", "blocked", "warn", "untested", "pass"]   # worst status of the route's variants
    row["status"] = min((row[n] for n, _ in VARIANTS), key=order.index)
    rows.append(row)
count = collections.Counter(r["status"] for r in rows)
(out / "qa-matrix.json").write_text(json.dumps({"mode": a.mode, "api": a.api, "summary": count,
                                                "by_variant": {k: dict(v) for k, v in counts.items()}, "rows": rows}, indent=1))
icon = {"pass": "✅", "warn": "⚠️", "fail": "❌", "blocked": "⛔", "untested": "·"}
head = []
for name, _ in VARIANTS:
    c = counts[name]; ran = len(rows) - c["untested"]
    head.append(f"**{name.capitalize()}**: covered {ran}/{len(rows)} · PASS {c['pass']} · FAIL {c['fail']} · WARNING {c['warn']} · "
                f"BLOCKED {c['blocked']} · NOT TESTED {c['untested']}")
md = [f"# Android QA matrix — {a.mode}, API {a.api}", "", *[h + "  " for h in head], "",
      "| Workspace | Route | " + " | ".join(n.capitalize() for n, _ in VARIANTS) + " | Taps | Findings |",
      "|---|---|" + "---|" * len(VARIANTS) + "---|---|"]
for r in sorted(rows, key=lambda x: (x["group"], x["route"])):
    f = "; ".join(f"{v}: {m}" for v, _, m in r["findings"])[:140]
    md.append(f"| {r['group']} | `{r['route']}` | " + " | ".join(f"{icon[r[n]]} {r[n]}" for n, _ in VARIANTS) + f" | {r['taps']} | {f} |")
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
print("\n".join(md[:5]))
s = os.environ.get("GITHUB_STEP_SUMMARY")
if s:
    with open(s, "a") as fh:
        fh.write("\n".join(md[:60]) + ("\n\n…full matrix in the qa-report artifact.\n" if len(md) > 60 else "\n") + "\n" + "\n".join(dm[:80]) + "\n")
nfail = sum(c["fail"] for c in counts.values())
if a.gate and nfail:
    print(f"::error::{nfail} route run(s) failed.")
    raise SystemExit(1)
