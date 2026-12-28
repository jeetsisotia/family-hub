#!/usr/bin/env python3
"""Choose which routes to test.

    scope.py full                      every route in matrix.json
    scope.py targeted FILE_LIST        routes affected by the changed files (one path per line)
    scope.py ... --shards N            write routes-1.txt..routes-N.txt (round-robin) and routes.txt

Targeted rules (impact.py derives which routes a changed Kotlin file can reach from the sources; new or rewired routes are
always selected): a screen file -> exactly its routes; a helper -> the routes of the screens that use it; foundation code
(theme, navigation, data layer, build/resources, QA tooling) -> the smoke set plus one route per group; a file nothing
reaches -> the smoke set; no app code changed -> nothing. e2e scenarios follow the affected workspace areas (all for shared
code, skipped when none). Analysis failure or anything unmapped widens the run, never narrows it. Full runs (weekly,
[qa-full], release gates) always test everything.
"""
import json, sys, pathlib, re
sys.path.insert(0, str(pathlib.Path(__file__).parent))

HERE = pathlib.Path(__file__).parent
M = json.loads((HERE / "matrix.json").read_text())["routes"]
SMOKE = ["home", "assistant", "finance", "settings", "health_hub", "calendar", "chat_list", "more", "appearance", "search"]
FOLDER_GROUP = {
    "ui/money": "Money", "money": "Money", "ui/health": "Health", "health": "Health", "ui/family": "Family", "family": "Family",
    "calling": "Family", "ui/chat": "Family", "ui/calls": "Family", "ui/ai": "SARAH & Search", "ui/search": "SARAH & Search",
    "ai": "SARAH & Search", "ui/browser": "Studio & Tools", "ui/home": "Settings & You", "update": "Settings & You", "onboarding": "Settings & You",
}
SHARED = re.compile(r"^(app/src/main/(AndroidManifest|res/)|app/build|build\.gradle|gradle|settings\.gradle|app/src/main/java/com/familyhub/app/(core|data|DemoActivity|MainActivity|ui/(modules/Module|Extra|Nav)))")


def pick(groups, shared):
    routes = [r["route"] for r in M if r["group"] in groups and not r["route"].startswith("form:")]
    routes += [r for r in SMOKE if any(m["route"] == r for m in M)]
    if shared:
        seen = set()
        for r in M:
            if r["group"] not in seen and not r["route"].startswith("form:"):
                seen.add(r["group"]); routes.append(r["route"])
    return sorted(set(routes))


APP_KT = "app/src/main/java/com/familyhub/app/"
NO_ENTRY_HUBS = ["apps_hub", "home_hub", "life_hub", "reminders_hub"]   # hub routes rendered outside the route tables
SHARED_TOOLS = ("tools/android-qa/", ".github/workflows/android-qa")


def targeted(changed, base_src):
    """Returns (routes, areas, note). areas = e2e areas to run ("*" = all, empty = skip the e2e job)."""
    app = [c for c in changed if c.startswith(("app/", "build.gradle", "gradle", "settings.gradle")) or c.startswith(SHARED_TOOLS)]
    app = [c for c in app if not c.startswith(("app/src/test/", "app/src/androidTest/"))]
    if not app:
        return [], set(), "no Android code changed: nothing to test"
    shared = [c for c in app if c.startswith(SHARED_TOOLS)] + [c for c in app if SHARED.match(c) and not c.startswith(APP_KT)]
    other_native = [c for c in app if (not c.startswith(APP_KT) or not c.endswith(".kt")) and c not in shared]  # resources, Java, assets, gradle: widen
    shared += other_native
    kt = [c for c in app if c.startswith(APP_KT) and c.endswith(".kt")]
    routes, why, quiet = set(), {}, []
    try:
        import impact
        res = impact.analyse(kt, [m["route"] for m in M], impact.ROOT, base_src)
        routes |= set(res["routes"]); why = res["routes"]; quiet = res["quiet"]
        shared += list(res["shared"])
        impacted = set(res["routes"])
    except Exception as e:   # analysis failure never narrows the run: use the folder rules
        print(f"impact analysis unavailable ({type(e).__name__}: {e}); falling back to workspace-group rules")
        groups = set()
        for c in kt:
            matched = {g for f, g in FOLDER_GROUP.items() if c.startswith(APP_KT + f + "/")}
            groups |= matched
            if not matched:
                shared.append(c)
        impacted = {r["route"] for r in M if r["group"] in groups}
        routes |= impacted
    if kt and not (impacted or quiet or shared):
        shared += kt
    if kt:
        routes |= {r for r in NO_ENTRY_HUBS if any(m["route"] == r for m in M)} if (impacted or shared) else set()
    routes |= set(pick(set(), bool(shared)))          # smoke set, plus one route per group when shared code changed
    groups_hit = {m["group"] for m in M if m["route"] in impacted}
    areas = {"*"} if shared else groups_hit
    note = f"targeted: {len(impacted)} route(s) reached by the change, shared={'yes (' + str(len(shared)) + ' file(s))' if shared else 'no'}, quiet={len(quiet)}"
    return sorted(routes), areas, note


def e2e_selection(areas):
    if "*" in areas:
        return "all"
    if not areas:
        return "skip"
    import subprocess
    joined = ",".join(sorted(areas))
    listed = subprocess.run([sys.executable, str(HERE / "e2e.py"), "--list", "--areas", joined],
                            capture_output=True, text=True)
    # An empty successful listing means no scenarios. A failed listing is NOT
    # proof that no tests are needed; fail the planning job rather than skip.
    if listed.returncode != 0:
        raise RuntimeError(f"E2E scenario listing failed (exit {listed.returncode}): {listed.stderr.strip()}")
    return joined if listed.stdout.split() else "skip"


def main():
    mode = sys.argv[1]
    shards = int(sys.argv[sys.argv.index("--shards") + 1]) if "--shards" in sys.argv else 1
    base = sys.argv[sys.argv.index("--base-src") + 1] if "--base-src" in sys.argv else None
    areas = {"*"}
    if mode == "full":
        routes = [r["route"] for r in M]
        note = "full: every route"
    else:
        changed = [l.strip() for l in open(sys.argv[2]) if l.strip()]
        routes, areas, note = targeted(changed, base)
    print(note, f"({len(routes)} routes)")
    (HERE / "routes.txt").write_text("\n".join(routes) + ("\n" if routes else ""))
    for i in range(shards):
        (HERE / f"routes-{i+1}.txt").write_text("\n".join(routes[i::shards]) + ("\n" if routes[i::shards] else ""))
    print(f"count={len(routes)}")
    print("e2e=" + e2e_selection(areas))


if __name__ == "__main__":
    main()
