"""Exercise diagnostic redaction with synthetic data and no repository writes."""

from contextlib import redirect_stdout
import importlib.util
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location(
    "repository_guard", Path(__file__).resolve().parents[1] / "security-check.py"
)
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


class RepositoryGuardTest(unittest.TestCase):
    def run_guard(self, content):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "fixture.txt").write_text(content, encoding="utf-8")
            output = io.StringIO()
            with patch.object(guard, "ROOT", root), patch.object(
                guard.subprocess, "check_output", return_value=b"fixture.txt\0"
            ), redirect_stdout(output):
                result = guard.main()
            return result, output.getvalue()

    def test_matches_fail_with_only_location_and_fixed_diagnostics(self):
        # Assemble fake matches at runtime so this test does not track a token.
        samples = (
            "-----BEGIN " + "PRIVATE KEY-----",
            "gh" + "p_" + "A" * 36,
            "AK" + "IA" + "A" * 16,
            '{"type": "' + "service_" + 'account"}',
        )
        for index, sample in enumerate(samples):
            with self.subTest(pattern_index=index):
                result, output = self.run_guard("ordinary text\n" + sample + "\n")
                self.assertEqual(result, 1)
                # Exact permitted fields exclude file contents and pattern labels.
                self.assertEqual(
                    output,
                    "fixture.txt:2: possible credential material (value redacted)\n"
                    "FAILED: 1 repository security guardrail(s)\n",
                )

    def test_clean_file_passes(self):
        result, output = self.run_guard("ordinary text\n")
        self.assertEqual(result, 0)
        self.assertEqual(
            output, "PASS: tracked credential patterns and workflow security guardrails\n"
        )


if __name__ == "__main__":
    unittest.main()
