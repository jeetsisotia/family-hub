#!/usr/bin/env python3
"""Which QA routes can a code change affect? Derived from the app source, so new routes and new code are picked up
automatically (nothing to maintain by hand).

    impact.py FILE_LIST [--base-src DIR]        print the affected routes and the reason for each

How it works
  * Every route has "entry symbols": the composables its branch in ExtraRoutes.kt / DemoActivity.kt calls, or (module
    routes) the module definition file plus the shared module renderer.
  * A file-level usage graph is built from the sources: file A -> file B when A mentions a symbol B declares. Hub files
    that mention everything (route tables, MainActivity) are not graph nodes, otherwise every route would reach every file.
  * A route is affected by a changed file when that file is reachable from the route's entry files.
  * Route tables themselves are compared with the BASE version (--base-src): a route that is new, or whose branch calls
    something different, is affected. New routes are therefore always tested, with no matrix edit needed.
Over-approximation is deliberate (names are matched as words, ambiguous names link every declaring file): a change can
select a route it cannot reach, never miss one it can. Callers decide what to do when the answer is "most routes".
"""
import json, pathlib, re, sys

HERE = pathlib.Path(__file__).parent
ROOT = HERE.parents[1]
APP = "app/src/main/java/com/familyhub/app"
HUBS = {"ui/ExtraRoutes.kt", "DemoActivity.kt", "MainActivity.kt"}
MODULE_RENDERER = "ui/modules/ModuleScreen.kt"
MODS = r"(?:(?:private|internal|public|protected|data|sealed|open|abstract|enum|inline|const|suspend|override|@Composable)\s+)*"
# Shared symbols only: types/objects anywhere, functions and vals at the top level of a file (column 0). Local variables
# and member names (items, data, name...) are not links between files.
DECL_TYPE = re.compile(r"^" + MODS + r"(?:class|object|interface|typealias)\s+([A-Z]\w*)", re.M)
DECL_TOP = re.compile(r"^" + MODS + r"(?:fun(?:\s+<[^>]+>)?\s+(?:[A-Za-z0-9_.]+\.)?|val\s+|var\s+)([A-Za-z_]\w*)", re.M)
WORD = re.compile(r"[A-Za-z_]\w*")
BRANCH_EXTRA = re.compile(r'^\s*((?:"[a-z0-9_]+"\s*,\s*)*"[a-z0-9_]+")\s*->', re.M)
BRANCH_DEMO = re.compile(r'^\s*((?:route\s*==\s*"[a-z0-9_]+"\s*\|\|\s*)*route\s*==\s*"[a-z0-9_]+")\s*->', re.M)
MIN_SYMBOL = 4
MAX_DECLARING_FILES = 6   # a name declared in more files than this is generic (overloads, previews): not a link


def read_sources(src_root):
    base = pathlib.Path(src_root) / APP
    return {str(p.relative_to(base)): p.read_text(encoding="utf-8", errors="replace") for p in base.rglob("*.kt")}


def declarations(files):
    decl = {}
    for f, text in files.items():
        for s in set(DECL_TYPE.findall(text)) | set(DECL_TOP.findall(text)):
            if len(s) >= MIN_SYMBOL:
                decl.setdefault(s, set()).add(f)
    return {s: fs for s, fs in decl.items() if len(fs) <= MAX_DECLARING_FILES}


def graph(files, decl):
    """file -> set of files whose declarations it mentions (hubs excluded as both ends)."""
    edges = {}
    for f, text in files.items():
        if f in HUBS:
            continue
        out = set()
        for w in set(WORD.findall(text)):
            for g in decl.get(w, ()):
                if g != f and g not in HUBS:
                    out.add(g)
        edges[f] = out
    return edges


def branches(text, rx):
    """route -> entry symbols (every identifier in the branch body; resolved against declarations later)."""
    marks = [(m.start(), m.end(), re.findall(r'"([a-z0-9_]+)"', m.group(1))) for m in rx.finditer(text)]
    out = {}
    for i, (s, e, routes) in enumerate(marks):
        body = text[e:marks[i + 1][0]] if i + 1 < len(marks) else text[e:e + 1500]
        syms = set(WORD.findall(body[:1500]))
        for r in routes:
            out.setdefault(r, set()).update(syms)
    return out


def entries(files, decl, routes):
    """route -> frozenset of entry files, and route -> frozenset of entry symbols (for comparing with the base)."""
    tables = {}
    for f, rx in (("ui/ExtraRoutes.kt", BRANCH_EXTRA), ("DemoActivity.kt", BRANCH_DEMO)):
        for r, syms in branches(files.get(f, ""), rx).items():
            tables.setdefault(r, set()).update(syms)
    ent_files, ent_syms = {}, {}
    for route in routes:
        base = route.split(":", 1)[1] if route.startswith("form:") else route
        syms = tables.get(base, set()) & set(decl)
        efiles = {g for s in syms for g in decl[s]} - HUBS
        src = None
        for f, text in files.items():
            if f.startswith("ui/modules/") and re.search(r'route = "%s"' % re.escape(base), text):
                src = f
        if src:
            efiles |= {src, MODULE_RENDERER}
        ent_files[route] = frozenset(efiles)
        ent_syms[route] = frozenset(syms | ({"module:" + src} if src else set()))
    return ent_files, ent_syms


SCREEN_FANIN = 40      # a file used by more files than this is foundation code (theme, models, repositories)
HELPER_CAP = 45        # a helper whose direct users cover more routes than this is treated as shared


def analyse(changed, routes, head_src, base_src=None):
    """-> {"routes": {route: reason}, "shared": {file: reason}, "quiet": [file]}.

    Per changed Kotlin file F (rules, in order):
      route table (ExtraRoutes/DemoActivity): routes whose branch is new or differs from the base version;
      screen file: F is an entry file of some routes -> exactly those routes (if F is not foundation code);
      helper: routes of screens reachable through F's users, if that is at most HELPER_CAP routes;
      otherwise (foundation, or a helper used almost everywhere): "shared", the caller runs its sampled tier;
      F is used by nothing and renders nothing: "quiet" (smoke only).
    Non-Kotlin app files (resources, manifest, Gradle) are shared by nature and are decided by the caller.
    """
    files = read_sources(head_src)
    decl = declarations(files)
    edges = graph(files, decl)
    fanin = {}
    reverse = {}
    for f, out in edges.items():
        for g in out:
            fanin[g] = fanin.get(g, 0) + 1
            reverse.setdefault(g, set()).add(f)
    ent_files, ent_syms = entries(files, decl, routes)
    by_entry = {}
    for r, fs in ent_files.items():
        for f in fs:
            by_entry.setdefault(f, set()).add(r)
    prefix = APP + "/"
    changed_kt = sorted({c[len(prefix):] for c in changed if c.startswith(prefix) and c.endswith(".kt")})
    out = {"routes": {}, "shared": {}, "quiet": []}

    def add(rs, why):
        for r in rs:
            out["routes"].setdefault(r, why)

    for f in changed_kt:
        if f in HUBS:
            if base_src and (pathlib.Path(base_src) / APP).exists():
                bfiles = read_sources(base_src)
                _, base_syms = entries(bfiles, declarations(bfiles), routes)
                add([r for r in routes if ent_syms[r] != base_syms[r]], f"new or rewired in {pathlib.Path(f).name}")
            else:
                out["shared"][f] = "route table changed and there is no base to compare with"
            continue
        if f not in files:
            out["shared"][f] = "deleted or unmapped Kotlin source"
            continue
        direct = by_entry.get(f, set())
        users = reverse.get(f, set())
        if direct and fanin.get(f, 0) <= SCREEN_FANIN:
            add(direct, f"renders {pathlib.Path(f).name}")
            continue
        via = set(direct)
        # Helpers may be consumed through another helper. Walk reverse dependencies
        # once (cycles are common), retaining the existing conservative shared-tier cap.
        seen = {f}
        pending = list(users)
        while pending and len(via) <= HELPER_CAP:
            u = pending.pop()
            if u in seen:
                continue
            seen.add(u)
            via |= by_entry.get(u, set())
            pending.extend(reverse.get(u, set()) - seen)
        if not via and not users:
            out["quiet"].append(f)
        elif via and len(via) <= HELPER_CAP and fanin.get(f, 0) <= SCREEN_FANIN:
            add(via, f"used by screens of {pathlib.Path(f).name}")
        else:
            out["shared"][f] = f"foundation or widely used ({fanin.get(f, 0)} files, {len(via)} routes)"
    return out


def main():
    changed = [l.strip() for l in open(sys.argv[1]) if l.strip()]
    base = sys.argv[sys.argv.index("--base-src") + 1] if "--base-src" in sys.argv else None
    routes = [r["route"] for r in json.loads((HERE / "matrix.json").read_text())["routes"]]
    res = analyse(changed, routes, ROOT, base)
    for r in sorted(res["routes"]):
        print(f"{r}\t{res['routes'][r]}")
    for f, why in res["shared"].items():
        print(f"SHARED\t{f}\t{why}")
    for f in res["quiet"]:
        print(f"QUIET\t{f}")
    print(f"# {len(res['routes'])} of {len(routes)} routes; {len(res['shared'])} shared file(s); {len(res['quiet'])} quiet", file=sys.stderr)


if __name__ == "__main__":
    main()
