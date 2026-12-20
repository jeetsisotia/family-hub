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
    return set(re.findall(r'"([^"]+)"', match.group(1)))


def main() -> int:
    library_source = YOU.read_text(encoding="utf-8")
    registry_source = REGISTRY.read_text(encoding="utf-8")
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

    home_source = (ROOT / "app/src/main/java/com/familyhub/app/ui/home/HomeScreen.kt").read_text(encoding="utf-8")
    if "RouteScopeRegistry.familyVisible" not in home_source or "RouteScopeRegistry.familyOnly" not in home_source:
        raise AssertionError("Explore discovery is not using the central route scope registry")

    print(
        f"ALL PASSED: {len(direct)} direct routes; "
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
