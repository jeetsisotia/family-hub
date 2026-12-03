"""Validate the cost inventory and report whether it permits release."""

import argparse
from datetime import date
import json
from pathlib import Path
from urllib.parse import urlparse


ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / "docs/sarah-cost-manifest.json"

# Keep the audited baseline visible even when a path is disabled. Removing a
# service from the manifest must not silently convert an incomplete review into
# a complete one. New runtime paths must extend this baseline as they are added.
REQUIRED_PATHS = frozenset({
    "gemini", "groq", "openrouter", "excluded-paid-ai", "gemini-live-ci",
    "firebase-firestore", "firebase-services", "distribution", "android-connectors",
    "android-public-data", "media-and-maps", "hiit-local", "gst-local",
    "photo-studio-local", "gps-track-local", "gif-caption-local", "gif-ai-plan",
    "gif-chat-delivery", "gif-external-preview",
})


def has_text(value):
    return isinstance(value, str) and bool(value.strip())


def validate(manifest, root=ROOT):
    """Return inventory errors separately from unresolved release blockers."""
    errors = []
    blockers = []
    if not isinstance(manifest, dict):
        return ["Cost manifest must be a JSON object."], []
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
        if not isinstance(path, dict):
            errors.append("Each cost inventory path must be an object.")
            continue
        path_id = path.get("id")
        if not has_text(path_id) or path_id in by_id:
            errors.append(f"Missing or duplicate path ID: {path_id}")
        else:
            by_id[path_id] = path
        if not has_text(path.get("name")):
            errors.append(f"{path_id}: missing path name.")
        surfaces = path.get("surfaces")
        if not isinstance(surfaces, list) or not surfaces or not all(
            isinstance(surface, str) and surface in {"android", "pwa", "ci"} for surface in surfaces
        ):
            errors.append(f"{path_id}: invalid platform coverage.")
        evidence = path.get("evidence")
        if not isinstance(evidence, list) or not evidence:
            errors.append(f"{path_id}: missing evidence.")
        else:
            for entry in evidence:
                if not has_text(entry):
                    errors.append(f"{path_id}: invalid evidence entry.")
                else:
                    url = urlparse(entry)
                    if url.scheme:
                        if url.scheme != "https" or not url.hostname or url.username or url.password:
                            errors.append(f"{path_id}: invalid HTTPS evidence URL {entry}.")
                    else:
                        evidence_path = (root / entry).resolve()
                        if not evidence_path.is_relative_to(root.resolve()) or not evidence_path.is_file():
                            errors.append(f"{path_id}: missing evidence file {entry}.")
        status = path.get("status")
        if status == "verified_zero":
            for field in ("billing_required", "payment_method_required", "automatic_overage", "paid_fallback"):
                if path.get(field) is not False:
                    blockers.append(f"{path_id}: {field} must be explicitly false.")
            for field in ("scope", "source_sdk", "license_or_terms", "free_limits", "expected_usage", "hard_stop", "fallback"):
                if not has_text(path.get(field)):
                    blockers.append(f"{path_id}: missing {field} for verified path.")
            try:
                date.fromisoformat(path["last_reviewed"])
            except (KeyError, TypeError, ValueError):
                blockers.append(f"{path_id}: verified path needs a valid review date.")
            if has_text(path.get("remaining_verification")):
                blockers.append(f"{path_id}: unresolved verification remains on a verified path.")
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

    if coverage == "complete":
        for missing in sorted(REQUIRED_PATHS - by_id.keys()):
            blockers.append(f"{missing}: required baseline cost path is absent.")
        distribution = by_id.get("distribution")
        if distribution is None:
            blockers.append("distribution: no audited release and hosting path is recorded.")
        elif distribution.get("status") != "verified_zero":
            blockers.append("distribution: release and hosting costs are not verified zero.")

    roadmap = manifest.get("roadmap", [])
    if not isinstance(roadmap, list):
        errors.append("Roadmap cost review entries must be a list.")
        roadmap = []
    expected = {f"HK-{n:02}" for n in range(1, 46)}
    ids = [entry.get("id") if isinstance(entry, dict) else None for entry in roadmap]
    if len(ids) != len(expected) or set(ids) != expected:
        errors.append("The roadmap must list HK-01 through HK-45 exactly once.")
    for entry in roadmap:
        if not isinstance(entry, dict):
            errors.append("Malformed roadmap cost review entry.")
        elif not has_text(entry.get("name")) or entry.get("cost_review") not in ("pending", "reviewed", "excluded"):
            errors.append(f"{entry.get('id')}: invalid roadmap cost review entry.")
        else:
            review_id = entry.get("id")
            review = entry["cost_review"]
            if review == "pending":
                blockers.append(f"{review_id}: roadmap cost review is pending.")
                continue
            refs = entry.get("cost_path_ids")
            if not isinstance(refs, list) or not refs or not all(has_text(ref) for ref in refs):
                blockers.append(f"{review_id}: review must identify audited cost paths.")
                continue
            if len(refs) != len(set(refs)):
                errors.append(f"{review_id}: duplicate reviewed cost path.")
            required_status = "verified_zero" if review == "reviewed" else "disabled"
            for ref in refs:
                if ref not in by_id:
                    blockers.append(f"{review_id}: reviewed cost path {ref} is missing.")
                elif by_id[ref].get("status") != required_status:
                    blockers.append(f"{review_id}: cost path {ref} must be {required_status}.")
            if review == "excluded" and not has_text(entry.get("exclusion_reason")):
                blockers.append(f"{review_id}: exclusion reason is missing.")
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
