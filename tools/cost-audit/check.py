"""Validate the cost inventory and report whether it permits release."""

import argparse
from datetime import date
import json
from pathlib import Path
from urllib.parse import urlparse


ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / "docs/sarah-cost-manifest.json"


def has_text(value):
    return isinstance(value, str) and bool(value.strip())


def validate(manifest, root=ROOT):
    """Return inventory errors separately from unresolved release blockers."""
    errors = []
    blockers = []
    if manifest.get("schema_version") != 1:
        errors.append("Unsupported cost manifest schema version.")
    try:
        date.fromisoformat(manifest["last_reviewed"])
    except (KeyError, TypeError, ValueError):
        errors.append("Invalid manifest review date.")
    coverage = manifest.get("coverage")
    if coverage not in {"partial", "complete"}:
        errors.append("Inventory coverage must be partial or complete.")
    elif coverage != "complete":
        blockers.append("Runtime and infrastructure inventory is incomplete.")

    by_id = {}
    paths = manifest.get("paths")
    if not isinstance(paths, list) or not paths:
        return errors + ["At least one runtime or infrastructure path is required."], blockers
    for path in paths:
        path_id = path.get("id")
        if not has_text(path_id) or path_id in by_id:
            errors.append(f"Missing or duplicate path ID: {path_id}")
        else:
            by_id[path_id] = path
        if not has_text(path.get("name")):
            errors.append(f"{path_id}: missing path name.")
        surfaces = path.get("surfaces")
        if not isinstance(surfaces, list) or not surfaces or set(surfaces) - {"android", "pwa", "ci"}:
            errors.append(f"{path_id}: invalid platform coverage.")
        evidence = path.get("evidence")
        if not isinstance(evidence, list) or not evidence:
            errors.append(f"{path_id}: missing evidence.")
        else:
            for entry in evidence:
                if not has_text(entry):
                    errors.append(f"{path_id}: invalid evidence entry.")
                elif urlparse(entry).scheme != "https" and not (root / entry).is_file():
                    errors.append(f"{path_id}: missing evidence file {entry}.")
        status = path.get("status")
        if status == "verified_zero":
            for field in ("billing_required", "payment_method_required", "automatic_overage", "paid_fallback"):
                if path.get(field) is not False:
                    blockers.append(f"{path_id}: {field} must be explicitly false.")
            for field in ("free_limits", "expected_usage", "hard_stop", "fallback"):
                if not has_text(path.get(field)):
                    blockers.append(f"{path_id}: missing {field} for verified path.")
        elif status in {"unverified", "paid", "billing_required"}:
            blockers.append(f"{path_id}: {status}. {path.get('remaining_verification', '')}".strip())
        elif status != "disabled":
            errors.append(f"{path_id}: unsupported cost status {status}.")

    # A feature can use several separately billed services. Validate references
    # after the first pass so paths may appear in any order in the manifest.
    for path_id, path in by_id.items():
        dependencies = path.get("depends_on", [])
        if not isinstance(dependencies, list) or not all(has_text(dep) for dep in dependencies):
            errors.append(f"{path_id}: depends_on must be a list of path IDs.")
            continue
        if len(dependencies) != len(set(dependencies)) or path_id in dependencies:
            errors.append(f"{path_id}: duplicate or self-referencing cost dependency.")
        for dep in dependencies:
            if dep not in by_id:
                errors.append(f"{path_id}: missing cost dependency {dep}.")
            elif path.get("status") == "verified_zero" and by_id[dep].get("status") != "verified_zero":
                blockers.append(f"{path_id}: cost dependency {dep} is not verified zero.")

    # Circular dependencies conceal transitive billable paths and must fail closed.
    visiting = set()
    visited = set()

    def visit(node):
        if node in visiting:
            errors.append(f"{node}: circular cost dependency.")
            return
        if node in visited:
            return
        visiting.add(node)
        deps = by_id[node].get("depends_on", [])
        if isinstance(deps, list):
            for dep in deps:
                if isinstance(dep, str) and dep in by_id:
                    visit(dep)
        visiting.remove(node)
        visited.add(node)

    for node in by_id:
        visit(node)

    roadmap = manifest.get("roadmap", [])
    expected = {f"HK-{n:02}" for n in range(1, 46)}
    ids = [entry.get("id") for entry in roadmap]
    if len(ids) != len(expected) or set(ids) != expected:
        errors.append("The roadmap must list HK-01 through HK-45 exactly once.")
    for entry in roadmap:
        if not has_text(entry.get("name")) or entry.get("cost_review") not in {"pending", "reviewed", "excluded"}:
            errors.append(f"{entry.get('id')}: invalid roadmap cost review entry.")
    return errors, blockers


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inventory-only", action="store_true", help="Validate inventory structure without requiring release clearance.")
    args = parser.parse_args()
    try:
        errors, blockers = validate(json.loads(MANIFEST.read_text(encoding="utf-8")))
    except (OSError, ValueError, TypeError, AttributeError) as error:
        print(f"Invalid cost inventory: {error}")
        return 2
    for message in errors:
        print(f"ERROR: {message}")
    for message in blockers:
        print(f"BLOCKED: {message}")
    if errors:
        return 2
    if args.inventory_only:
        print("Cost inventory structure passed.")
        return 0
    if blockers:
        return 1
    print("Recorded zero-cost release requirements passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
