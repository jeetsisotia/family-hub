"""Offline synthetic regression fixtures; not actual billing evidence."""
import unittest

from check import KNOWN_COST_PATHS, validate


def fixture():
    paths = []
    for name in sorted(KNOWN_COST_PATHS):
        paths.append(dict(id=name, name=name, surfaces=["android", "pwa", "ci"],
                          evidence=["https://example.invalid/synthetic-fixture"],
                          status="verified_zero", billing_required=False,
                          payment_method_required=False, automatic_overage=False,
                          paid_fallback=False, scope="Synthetic only", source_sdk="fixture",
                          license_or_terms="fixture", free_limits="fixture",
                          expected_usage="fixture", hard_stop="fixture", fallback="fixture",
                          last_reviewed="2026-12-03"))
    return dict(schema_version=1, last_reviewed="2026-12-03", coverage="complete",
                paths=paths, roadmap=[dict(id=f"HK-{i:02}", name="Synthetic review",
                  cost_review="reviewed", cost_path_ids=["distribution"])
                  for i in range(1, 46)])


class RoadmapReleaseGateTests(unittest.TestCase):
    def setUp(self):
        self.m = fixture()

    def test_complete_synthetic_positive(self):
        self.assertEqual(validate(self.m), ([], []))

    def test_pending_reviews_cannot_clear_release(self):
        for e in self.m["roadmap"][:44]:
            e["cost_review"] = "pending"
        errors, blockers = validate(self.m)
        self.assertEqual(errors, [])
        self.assertEqual(sum("roadmap cost review is pending" in b for b in blockers), 44)

    def test_single_pending_review_blocks(self):
        self.m["roadmap"][0]["cost_review"] = "pending"
        self.assertIn("HK-01: roadmap cost review is pending.", validate(self.m)[1])

    def test_partial_stays_structurally_valid(self):
        self.m["coverage"] = "partial"
        self.m["roadmap"][0]["cost_review"] = "pending"
        self.m["paths"] = [p for p in self.m["paths"] if p["id"] == "distribution"]
        errors, blockers = validate(self.m)
        self.assertEqual(errors, [])
        self.assertIn("Runtime and infrastructure inventory is incomplete.", blockers)

    def test_distribution_only_not_complete(self):
        self.m["paths"] = [p for p in self.m["paths"] if p["id"] == "distribution"]
        errors, blockers = validate(self.m)
        self.assertEqual(errors, [])
        self.assertEqual(sum("known cost path is missing from the complete inventory" in b for b in blockers), len(KNOWN_COST_PATHS) - 1)

    def test_missing_review_link(self):
        self.m["roadmap"][0].pop("cost_path_ids")
        self.assertIn("HK-01: review must identify audited cost paths.", validate(self.m)[1])

    def test_invalid_review_link(self):
        self.m["roadmap"][0]["cost_path_ids"] = ["not-a-path"]
        self.assertIn("HK-01: reviewed cost path not-a-path is missing.", validate(self.m)[1])

    def test_review_link_must_be_verified(self):
        self.m["roadmap"][0]["cost_path_ids"] = ["gemini"]
        path = next(p for p in self.m["paths"] if p["id"] == "gemini")
        for status in ("paid", "billing_required", "unverified", "disabled"):
            with self.subTest(status=status):
                path["status"] = status
                self.assertIn("HK-01: cost path gemini must be verified_zero.", validate(self.m)[1])

    def test_exclusion_needs_disabled_path_and_reason(self):
        entry = self.m["roadmap"][42]
        entry.update(cost_review="excluded", cost_path_ids=["excluded-paid-ai"])
        _, blockers = validate(self.m)
        self.assertIn("HK-43: exclusion reason is missing.", blockers)
        self.assertIn("HK-43: cost path excluded-paid-ai must be disabled.", blockers)
        entry["exclusion_reason"] = "Synthetic disabled capability"
        next(p for p in self.m["paths"] if p["id"] == "excluded-paid-ai")["status"] = "disabled"
        self.assertEqual(validate(self.m), ([], []))

    def test_duplicate_review_link(self):
        self.m["roadmap"][0]["cost_path_ids"] = ["distribution", "distribution"]
        self.assertIn("HK-01: duplicate reviewed cost path.", validate(self.m)[0])

    def test_malformed_review_link(self):
        self.m["roadmap"][0]["cost_path_ids"] = [["distribution"]]
        self.assertIn("HK-01: review must identify audited cost paths.", validate(self.m)[1])

    def test_dependency_blocker_preserved(self):
        p = next(p for p in self.m["paths"] if p["id"] == "distribution")
        p["depends_on"] = ["gemini"]
        next(p for p in self.m["paths"] if p["id"] == "gemini")["status"] = "paid"
        self.assertIn("distribution: cost dependency gemini is not verified zero.", validate(self.m)[1])


if __name__ == "__main__":
    unittest.main()
