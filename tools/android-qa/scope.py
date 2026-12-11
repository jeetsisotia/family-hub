#!/usr/bin/env python3
"""Choose which routes to test.

    scope.py full                      every route in matrix.json
    scope.py targeted FILE_LIST        routes affected by the changed files (one path per line)
    scope.py ... --shards N            write routes-1.txt..routes-N.txt (round-robin) and routes.txt

Targeted rules: a change under a mapped source folder tests that workspace group plus the smoke set; a change to shared
code (theme, navigation, data, build files, DemoActivity) tests the smoke set plus one route from every group; a change
that touches no app code tests nothing. Anything unmapped falls back to the wider run, never to a narrower one.
"""
import json, sys, pathlib, re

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


def main():
    mode = sys.argv[1]
    shards = int(sys.argv[sys.argv.index("--shards") + 1]) if "--shards" in sys.argv else 1
    if mode == "full":
        routes = [r["route"] for r in M]
        note = "full: every route"
    else:
        changed = [l.strip() for l in open(sys.argv[2]) if l.strip()]
        app = [c for c in changed if c.startswith(("app/", "build.gradle", "gradle", "settings.gradle", "tools/android-qa/", ".github/workflows/android-qa"))]
        if not app:
            routes, note = [], "no Android code changed: nothing to test"
        else:
            shared = any(SHARED.match(c) for c in app) or any(c.startswith(("tools/android-qa/", ".github/workflows/android-qa")) for c in app)
            groups = set()
            for c in app:
                for folder, g in FOLDER_GROUP.items():
                    if f"/{folder}/" in c or c.endswith(f"/{folder}"):
                        groups.add(g)
            if not groups and not shared:
                shared = True  # unmapped Android change: widen, do not narrow
            routes = pick(groups, shared)
            note = f"targeted: groups={sorted(groups) or '-'} shared={shared}"
    print(note, f"({len(routes)} routes)")
    (HERE / "routes.txt").write_text("\n".join(routes) + ("\n" if routes else ""))
    for i in range(shards):
        (HERE / f"routes-{i+1}.txt").write_text("\n".join(routes[i::shards]) + ("\n" if routes[i::shards] else ""))
    print(f"count={len(routes)}")


if __name__ == "__main__":
    main()
