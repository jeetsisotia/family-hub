"""Regression tests: invoking or importing the legacy probe cannot contact a provider."""

import ast
import os
from pathlib import Path
import subprocess
import sys
import unittest


PROBE = Path(__file__).with_name("check.py")


class RetiredProbeTests(unittest.TestCase):
    def test_no_network_or_environment_imports(self):
        tree = ast.parse(PROBE.read_text(encoding="utf-8"))
        imports = [node for node in ast.walk(tree) if isinstance(node, (ast.Import, ast.ImportFrom))]
        self.assertEqual(len(imports), 1)
        self.assertIsInstance(imports[0], ast.Import)
        self.assertEqual([alias.name for alias in imports[0].names], ["sys"])

    def test_fails_closed_with_or_without_a_key(self):
        for key in (None, "synthetic-test-key"):
            with self.subTest(key_present=key is not None):
                env = dict(os.environ)
                env.pop("GEMINI_API_KEY", None)
                if key is not None:
                    env["GEMINI_API_KEY"] = key
                result = subprocess.run(
                    [sys.executable, "-I", str(PROBE)], env=env,
                    capture_output=True, text=True, timeout=5, check=False,
                )
                self.assertEqual(result.returncode, 2)
                self.assertEqual(result.stdout, "")
                self.assertIn("zero-cost policy", result.stderr)
                self.assertIn("run-free-tier.sh", result.stderr)
                self.assertNotIn("synthetic-test-key", result.stderr)

    def test_import_has_no_side_effects(self):
        result = subprocess.run(
            [sys.executable, "-I", "-c",
             "import runpy, sys; runpy.run_path(sys.argv[1])", str(PROBE)],
            capture_output=True, text=True, timeout=5, check=False,
        )
        self.assertEqual(result.returncode, 0)
        self.assertEqual(result.stdout, "")
        self.assertEqual(result.stderr, "")


if __name__ == "__main__":
    unittest.main()
