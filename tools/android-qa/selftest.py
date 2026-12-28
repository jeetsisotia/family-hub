#!/usr/bin/env python3
"""Self-test of the change-based selection (runs in the plan job; no emulator, a few seconds).

Guards the rules the QA relies on: a screen change selects its own routes, a rewired or new route is always selected,
an identical route table selects nothing, foundation code widens, docs-only changes select nothing, and the e2e
areas follow. Fails loudly if the selection logic is changed in a way that would test less than it should.
"""
import json, pathlib, shutil, subprocess, sys, tempfile

HERE = pathlib.Path(__file__).parent
ROOT = HERE.parents[1]
APP = "app/src/main/java/com/familyhub/app"
sys.path.insert(0, str(HERE))
import impact

routes = [r["route"] for r in json.loads((HERE / "matrix.json").read_text())["routes"]]
bad = []


def check(name, cond, info=""):
    print(("ok   " if cond else "FAIL ") + name + (f"  {info}" if info and not cond else ""))
    if not cond:
        bad.append(name)


def base_copy(edit):
    d = pathlib.Path(tempfile.mkdtemp())
    shutil.copytree(ROOT / "app/src/main/java", d / "app/src/main/java")
    p = d / APP / "ui/ExtraRoutes.kt"
    s = p.read_text()
    p.write_text(edit(s))
    return d


table = [f"{APP}/ui/ExtraRoutes.kt"]
same = base_copy(lambda s: s)
check("identical route table selects nothing", not impact.analyse(table, routes, ROOT, same)["routes"])
rew = base_copy(lambda s: s.replace('"families" -> FamiliesScreen(', '"families" -> AssistantScreen(', 1))
check("rewired route is selected", "families" in impact.analyse(table, routes, ROOT, rew)["routes"])
new = base_copy(lambda s: s.replace('        "profile" -> ProfileScreen(', '        "profile_old" -> ProfileScreen(', 1))
check("new route (absent from base) is selected", "profile" in impact.analyse(table, routes, ROOT, new)["routes"])
check("route table without a base widens (never narrows)", bool(impact.analyse(table, routes, ROOT, None)["shared"]))
r = impact.analyse([f"{APP}/ui/money/InsightsScreen.kt"], routes, ROOT, None)
check("narrow screen file selects its own route", "insights" in r["routes"] and 0 < len(r["routes"]) < 40 and not r["shared"], len(r["routes"]))
# FinanceHome is now used by more than SCREEN_FANIN files. Its conservative shared classification
# protects the broader transaction form dependencies; do not increase the cap just to make this pass.
r = impact.analyse([f"{APP}/ui/money/FinanceHome.kt"], routes, ROOT, None)
check("widely used FinanceHome widens selection", bool(r["shared"]))
r = impact.analyse([f"{APP}/ui/money/TransactionUi.kt"], routes, ROOT, None)
check("foundation file is shared (widened tier)", bool(r["shared"]))
for shard_check in (("docs/X.md", "e2e=skip"), (f"{APP}/ui/money/InsightsScreen.kt", "e2e=Money"), (f"{APP}/ui/money/FinanceHome.kt", "e2e=all"), (f"{APP}/ui/health/HealthScreen.kt", "e2e=Health"),
                    ("app/src/main/res/values/strings.xml", "e2e=all")):
    f = pathlib.Path(tempfile.mkdtemp()) / "c.txt"
    f.write_text(shard_check[0] + "\n")
    out = subprocess.run([sys.executable, str(HERE / "scope.py"), "targeted", str(f), "--base-src", str(same)], capture_output=True, text=True).stdout
    check(f"{shard_check[0].split('/')[-1]} -> {shard_check[1]}", shard_check[1] in out.split(), out.strip().splitlines()[-1:] )
from selection_guard_test import run as selection_guard
selection_guard()
sys.exit(1 if bad else 0)
