#!/usr/bin/env python3
"""Fail closed when a direct Explore destination has no single scope classification."""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
YOU = ROOT / "app/src/main/java/com/familyhub/app/ui/home/YouScreen.kt"
REGISTRY = ROOT / "app/src/main/java/com/familyhub/app/ui/navigation/RouteScopeRegistry.kt"


def quoted_set(source: str, name: str) -> set[str]:
    match = re.search(rf"val\s+{name}:\s*Set<String>\s*=\s*setOf\((.*?)\n\s*\)", source, re.S)
    if not match:
        raise AssertionError(f"RouteScopeRegistry.{name} is missing or not an explicit set")
    routes = re.findall(r'"([^"]+)"', match.group(1))
    if len(routes) != len(set(routes)):
        raise AssertionError(f"Duplicate route inside RouteScopeRegistry.{name}")
    return set(routes)


def verify_sources(library_source: str, registry_source: str) -> tuple[int, dict[str, set[str]]]:
    direct = re.findall(r'LibItem\("([^"]+)"', library_source)
    if len(direct) != len(set(direct)):
        raise AssertionError("Explore contains a duplicate direct destination")

    groups = {
        "familyOnly": quoted_set(registry_source, "familyOnly"),
        "both": quoted_set(registry_source, "both"),
        "personalOnly": quoted_set(registry_source, "personalOnly"),
    }
    classified = set().union(*groups.values())
    overlaps = {
        route for route in classified
        if sum(route in routes for routes in groups.values()) != 1
    }
    if overlaps:
        raise AssertionError(f"Routes classified more than once: {sorted(overlaps)}")
    missing = set(direct) - classified
    extra = classified - set(direct)
    if missing or extra:
        raise AssertionError(f"Scope registry mismatch; missing={sorted(missing)}, extra={sorted(extra)}")

    expected = "offered(item, category) && com.familyhub.app.ui.navigation.RouteScopeRegistry.visibleIn(item.route, fam)"
    # The hint about the other space must pass the same permission, hidden and search check.
    if library_source.count("offered(item, category) && ") != 2 or library_source.count("RouteScopeRegistry.visibleIn(item.route, ") != 3:
        raise AssertionError("Every Explore listing must use the one shared check")
    # Match the new normalized catalog search without loosening any permission/scope guard.
    offered_body = re.search(r"fun offered\(item: LibItem, category: LibCategory\): Boolean =\s*(.*?)\n    val cats", library_source, re.S)
    search_filter = (
        "item.route !in hiddenRoutes && routeVisible(item.route, access) && "
        "com.familyhub.app.ui.navigation.ExploreSearch.matches( item.route, item.label, category.title, words, "
        "com.familyhub.app.core.theme.Lang.w(item.label), com.familyhub.app.core.theme.Lang.w(category.title) )"
    )
    if expected not in library_source or not offered_body or " ".join(offered_body.group(1).split()) != search_filter:
        raise AssertionError("Explore discovery must apply scope, permissions, hidden state and search together")
    if "null -> false" not in registry_source:
        raise AssertionError("Unclassified direct destinations must be denied")
    return len(direct), groups


def selftest(library: str, registry: str) -> None:
    # Mutate known routes/filters in the real source, and require rejection.
    cases = [
        ("duplicate library", library.replace('LibItem("finance",', 'LibItem("transactions",', 1), registry),
        ("duplicate within class", library, registry.replace('"family",', '"family",\n        "family",', 1)),
        ("overlapping classes", library, registry.replace('"transfer",', '"family",\n        "transfer",', 1)),
        ("missing classification", library, registry.replace('"transfer",', '', 1)),
        ("unknown extra classification", library, registry.replace('"transfer",', '"transfer",\n        "unknown-test-route",', 1)),
        ("scope bypass", library.replace("offered(item, category) && com.familyhub.app.ui.navigation.RouteScopeRegistry.visibleIn", "offered(item, category) || com.familyhub.app.ui.navigation.RouteScopeRegistry.visibleIn", 1), registry),
        ("permission bypass", library.replace("routeVisible(item.route, access) &&", "", 1), registry),
        ("hidden bypass", library.replace("item.route !in hiddenRoutes &&", "", 1), registry),
        ("search bypass", library.replace("item.route, item.label, category.title, words,", "item.route, item.label, category.title, emptyList(),", 1), registry),
        ("unknown allowed", library, registry.replace("null -> false", "null -> true", 1)),
        ("other-space hint skips the check", library.replace("offered(item, category) && !com.familyhub", "!com.familyhub", 1), registry),
    ]
    for name, edited_library, edited_registry in cases:
        if (edited_library, edited_registry) == (library, registry):
            raise AssertionError(f"Negative control did not change source: {name}")
        try:
            verify_sources(edited_library, edited_registry)
        except AssertionError:
            continue
        raise AssertionError(f"Negative control accepted: {name}")
    print(f"ALL PASSED: {len(cases)} scope audit negative controls")


def main() -> int:
    library = YOU.read_text(encoding="utf-8")
    registry = REGISTRY.read_text(encoding="utf-8")
    count, groups = verify_sources(library, registry)
    if "--selftest" in sys.argv:
        selftest(library, registry)
    print(
        f"ALL PASSED: {count} direct routes; "
        f"{len(groups['familyOnly'])} family-only, {len(groups['both'])} both, "
        f"{len(groups['personalOnly'])} personal-only"
    )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except AssertionError as error:
        print(f"FAIL: {error}", file=sys.stderr)
        raise SystemExit(1)
