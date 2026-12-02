import json
import unittest

from check import MANIFEST, validate


class CostInventoryTests(unittest.TestCase):
    def setUp(self):
        self.manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))

    def test_incomplete_inventory_blocks_release(self):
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
        path = self.manifest["paths"][0].copy()
        path.update(
            status="verified_zero",
            billing_required=False,
            payment_method_required=False,
            automatic_overage=False,
            paid_fallback=False,
            free_limits="10 operations a day",
            expected_usage="Fewer than 10 operations a day",
            hard_stop="Local counter stops operations 11 and above",
            fallback="Local assistant",
        )
        self.manifest["paths"] = [path]
        self.assertEqual(validate(self.manifest), ([], []))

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


if __name__ == "__main__":
    unittest.main()
