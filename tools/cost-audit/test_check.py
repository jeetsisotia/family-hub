import json
import tempfile
import unittest
from pathlib import Path

from check import MANIFEST, validate


class CostInventoryTests(unittest.TestCase):
    def setUp(self):
        self.manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
        # The tests exercise the validator, not the current review state: start Gemini (the first path)
        # and distribution as unverified, whatever the real manifest records today.
        for path in self.manifest["paths"]:
            if path["id"] in ("gemini", "distribution"):
                for field in ("scope", "source_sdk", "license_or_terms", "last_reviewed"):
                    path.pop(field, None)
                path.update(status="unverified", billing_required=None, payment_method_required=None,
                            free_limits=None, expected_usage=None, hard_stop=None,
                            remaining_verification="Fixture: account-level verification pending.")

    def test_recorded_manifest_clears_release(self):
        errors, blockers = validate(json.loads(MANIFEST.read_text(encoding="utf-8")))
        self.assertEqual(errors, [])
        self.assertEqual(blockers, [])

    def test_incomplete_inventory_blocks_release(self):
        self.manifest["coverage"] = "partial"
        errors, blockers = validate(self.manifest)
        self.assertEqual(errors, [])
        self.assertIn("Runtime and infrastructure inventory is incomplete.", blockers)
        self.assertTrue(any(blocker.startswith("gemini:") for blocker in blockers))

    def test_paid_path_blocks_release(self):
        self.manifest["coverage"] = "complete"
        self.manifest["paths"][0]["status"] = "paid"
        _, blockers = validate(self.manifest)
        self.assertTrue(any(blocker.startswith("gemini: paid.") for blocker in blockers))

    def test_claiming_a_verified_review_requires_budget_evidence(self):
        self.manifest["paths"][0]["status"] = "verified_zero"
        errors, blockers = validate(self.manifest)
        self.assertEqual(errors, [])
        self.assertIn("gemini: missing hard_stop for verified path.", blockers)

    def test_complete_zero_cost_inventory_can_clear_release(self):
        self.manifest["coverage"] = "complete"
        distribution = next(p for p in self.manifest["paths"] if p["id"] == "distribution").copy()
        distribution.update(
            status="verified_zero",
            scope="Application release distribution and hosting",
            source_sdk="GitHub Actions and Pages",
            license_or_terms="Reviewed account plan and usage conditions",
            last_reviewed="2026-12-02",
            remaining_verification="",
            billing_required=False,
            payment_method_required=False,
            automatic_overage=False,
            paid_fallback=False,
            free_limits="Verified capped plan and published limits",
            expected_usage="Fewer operations than available at zero cost",
            hard_stop="Release gate blocks unverified overages",
            fallback="Hold publication",
        )
        # Synthetic reviewed fixture. Keep real dependency references and IDs.
        for path in self.manifest["paths"]:
            if path["status"] != "disabled":
                for field, value in distribution.items():
                    if field not in {"id", "name", "surfaces", "evidence", "depends_on"}:
                        path[field] = value
        for entry in self.manifest["roadmap"]:
            entry.update(cost_review="reviewed", cost_path_ids=["distribution"])
        self.assertEqual(validate(self.manifest), ([], []))

        # Removing every non-distribution entry used to produce the same pass.
        self.manifest["paths"] = [distribution]
        errors, blockers = validate(self.manifest)
        self.assertEqual(errors, [])
        self.assertIn("firebase-firestore: known cost path is missing from the complete inventory.", blockers)
        self.assertIn("gemini: known cost path is missing from the complete inventory.", blockers)

    def test_absent_gif_provider_is_an_inventory_error(self):
        self.manifest["paths"] = [p for p in self.manifest["paths"] if p["id"] != "gemini"]
        errors, _ = validate(self.manifest)
        self.assertIn("gif-ai-plan: missing cost dependency gemini.", errors)

    def test_verified_feature_cannot_rely_on_an_unverified_or_disabled_service(self):
        entries = {path["id"]: path for path in self.manifest["paths"]}
        feature = entries["gif-ai-plan"]
        feature["status"] = "verified_zero"
        for status in ("unverified", "disabled", "paid", "billing_required"):
            with self.subTest(status=status):
                entries["gemini"]["status"] = status
                _, blockers = validate(self.manifest)
                self.assertIn("gif-ai-plan: cost dependency gemini is not verified zero.", blockers)

    def test_malformed_cost_dependency_is_rejected(self):
        self.manifest["paths"][0]["depends_on"] = "firebase-services"
        errors, _ = validate(self.manifest)
        self.assertIn("gemini: depends_on must be a list of path IDs.", errors)

    def test_circular_cost_dependencies_fail_closed(self):
        entries = {entry["id"]: entry for entry in self.manifest["paths"]}
        entries["gemini"]["depends_on"] = ["gif-ai-plan"]
        errors, _ = validate(self.manifest)
        self.assertTrue(any("circular cost dependency" in error for error in errors))

    def test_self_dependency_cannot_clear_release(self):
        self.manifest["paths"][0]["depends_on"] = ["gemini"]
        errors, _ = validate(self.manifest)
        self.assertTrue(any("duplicate or self-referencing" in error for error in errors))
        self.assertTrue(any("circular cost dependency" in error for error in errors))

    def test_publication_workflows_fail_closed_before_effects(self):
        root = MANIFEST.parents[1]
        pages = (root / ".github/workflows/pages.yml").read_text(encoding="utf-8")
        apk = (root / ".github/workflows/build-apk.yml").read_text(encoding="utf-8")
        aab = (root / ".github/workflows/build-aab.yml").read_text(encoding="utf-8")
        guard = "python3 tools/cost-audit/check.py"
        self.assertIn(guard, pages)
        self.assertLess(pages.index(guard), pages.index("actions/deploy-pages@"))
        self.assertIn(guard, apk)
        self.assertLess(apk.index(guard), apk.index('git tag "$tag"'))
        self.assertIn(guard, aab)
        self.assertLess(aab.index(guard), aab.index("gradle bundleRelease"))

    def test_duplicate_or_missing_roadmap_entry_is_invalid(self):
        self.manifest["roadmap"][-1] = self.manifest["roadmap"][0].copy()
        errors, _ = validate(self.manifest)
        self.assertIn("The roadmap must list HK-01 through HK-45 exactly once.", errors)


    def test_invalid_manifest_and_nested_entries_fail_closed(self):
        self.assertIn("Cost manifest must be a JSON object.", validate([])[0])
        self.manifest["paths"].append(None)
        self.manifest["paths"][0]["surfaces"] = [["android"]]
        self.manifest["roadmap"].append(None)
        errors, _ = validate(self.manifest)
        self.assertIn("Each cost inventory path must be an object.", errors)
        self.assertIn("gemini: invalid platform coverage.", errors)
        self.assertIn("Malformed roadmap cost review entry.", errors)

    def test_unqualified_https_evidence_is_rejected(self):
        self.manifest["paths"][0]["evidence"] = ["https:/not-a-host"]
        errors, _ = validate(self.manifest)
        self.assertIn("gemini: invalid HTTPS evidence URL https:/not-a-host.", errors)

    def test_evidence_must_not_escape_repository(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "repo"
            root.mkdir()
            (Path(temp) / "outside.txt").write_text("not repository evidence")
            self.manifest["paths"][0]["evidence"] = ["../outside.txt"]
            errors, _ = validate(self.manifest, root=root)
            self.assertIn("gemini: missing evidence file ../outside.txt.", errors)

    def test_verified_zero_requires_review_metadata_and_no_open_verification(self):
        path = self.manifest["paths"][0]
        path["status"] = "verified_zero"
        path["last_reviewed"] = "invalid"
        _, blockers = validate(self.manifest)
        self.assertIn("gemini: missing scope for verified path.", blockers)
        self.assertIn("gemini: missing source_sdk for verified path.", blockers)
        self.assertIn("gemini: missing license_or_terms for verified path.", blockers)
        self.assertIn("gemini: verified path needs a valid review date.", blockers)
        self.assertIn("gemini: unresolved verification remains on a verified path.", blockers)

    def test_complete_inventory_cannot_bypass_unverified_distribution(self):
        self.manifest["coverage"] = "complete"
        _, blockers = validate(self.manifest)
        self.assertIn("distribution: release and hosting costs are not verified zero.", blockers)
        self.manifest["paths"] = [p for p in self.manifest["paths"] if p["id"] != "distribution"]
        _, blockers = validate(self.manifest)
        self.assertIn("distribution: no audited release and hosting path is recorded.", blockers)

if __name__ == "__main__":
    unittest.main()
