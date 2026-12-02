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

    def test_duplicate_or_missing_roadmap_entry_is_invalid(self):
        self.manifest["roadmap"][-1] = self.manifest["roadmap"][0].copy()
        errors, _ = validate(self.manifest)
        self.assertIn("The roadmap must list HK-01 through HK-45 exactly once.", errors)


if __name__ == "__main__":
    unittest.main()
