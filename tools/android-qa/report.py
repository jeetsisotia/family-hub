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
ap.add_argument("--planned", default="", help="routes.txt of the plan (targeted runs): every planned route must have a result")
ap.add_argument("--shards", default="0", help="shard result files expected (full mode); fewer = incomplete report")
a = ap.parse_args()
a.shards = len(json.loads(a.shards)) if a.shards.startswith("[") else int(a.shards)
KNOWN = {"pass", "warn", "fail", "blocked"}

HERE = pathlib.Path(__file__).parent
matrix = json.loads((HERE / "matrix.json").read_text())["routes"]
res, dupes, bad, files = {}, [], [], 0
known_routes = {m["route"] for m in matrix}
for d in a.dirs:
    for f in pathlib.Path(d).rglob("results.jsonl"):
        files += 1
        for line in f.read_text().splitlines():
            try:
                r = json.loads(line)
                r["route"], r["status"], r["taps"], r["findings"], r["id"], r["dt"]
            except (ValueError, KeyError, TypeError):
                bad.append(f"unreadable/incomplete record in {f}")
                continue
            if r["status"] not in KNOWN:
                bad.append(f"unknown status {r['status']!r} for {r['route']}")
                continue
            if r["route"] in res:
                dupes.append(r["route"])      # same route x variant reported twice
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
# Completeness: a full run must report every mandatory route x variant exactly once, from every shard, with known statuses.
problems = list(dict.fromkeys(bad))
problems += [f"duplicate result for {r}" for r in sorted(set(dupes))]
unknown = sorted(r for r in res if r.split(":", 1)[-1] not in known_routes and r not in known_routes)
problems += [f"result for route not in matrix: {r}" for r in unknown]
if a.mode == "full":
    for name, _ in VARIANTS:
        miss = [r["route"] for r in rows if r[name] == "untested"]
        if miss:
            problems.append(f"{name}: {len(miss)} mandatory route(s) missing: {', '.join(miss[:10])}{' …' if len(miss) > 10 else ''}")
    if a.shards and files < a.shards:
        problems.append(f"only {files}/{a.shards} shard result files present")
if a.mode != "full":
    # A targeted run is only evidence for the routes it selected: a shard that never reported (e.g. a runner/SDK error) or a
    # planned route without a result must fail the run, never pass silently.
    if a.shards and files < a.shards:
        problems.append(f"only {files}/{a.shards} shard result files present")
    if a.planned and pathlib.Path(a.planned).exists():
        planned = [l.strip() for l in open(a.planned) if l.strip()]
        lost = [r for r in planned if r not in res]
        if lost:
            problems.append(f"{len(lost)} planned route(s) have no result: {', '.join(lost[:10])}{' …' if len(lost) > 10 else ''}")
nblocked = sum(c["blocked"] for c in counts.values())
nwarn = sum(c["warn"] for c in counts.values())
if a.mode != "full":
    verdict = "TARGETED RUN INCOMPLETE — selected routes missing" if problems else "TARGETED RUN (not a full-coverage result)"
elif problems:
    verdict = "INCOMPLETE — not a full PASS"
elif nfail:
    verdict = "FAIL"
elif nblocked:
    verdict = f"COMPLETE, {nblocked} BLOCKED route run(s) — not a full PASS"
elif nwarn:
    verdict = f"COMPLETE WITH {nwarn} WARNING(s) — no failures; warnings need review"
else:
    verdict = "FULL PASS — every route, every variant, no failures or warnings"
lines = [f"**Verdict (API {a.api}): {verdict}**"] + [f"- ⚠ {p}" for p in problems[:20]]
if nblocked:
    lines.append("- Blocked routes: " + ", ".join(sorted({r["route"] for r in rows for n, _ in VARIANTS if r[n] == "blocked"})[:30]))
print("\n".join(lines))
if s:
    with open(s, "a") as fh:
        fh.write("\n".join(lines) + "\n\n")
(out / "verdict.txt").write_text("\n".join(lines) + "\n")
if a.gate and (nfail or problems):
    print(f"::error::{nfail} route run(s) failed; {len(problems)} completeness problem(s).")
    raise SystemExit(1)
