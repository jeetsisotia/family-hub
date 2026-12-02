"""Keep the former live diagnostic on the same offline fixtures as CI."""

from pathlib import Path
import runpy
import unittest
from unittest.mock import patch


class OfflineDiagnosticTest(unittest.TestCase):
    def test_legacy_command_runs_local_suite_and_propagates_result(self):
        root = Path(__file__).resolve().parents[2]
        entrypoint = root / "tools/ai-live/check.py"
        suite = root / "tools/ai-test/run-free-tier.sh"
        with patch("socket.socket.connect", side_effect=AssertionError("Unexpected network call")), \
             patch("subprocess.run") as run:
            run.return_value.returncode = 7
            with self.assertRaises(SystemExit) as exited:
                runpy.run_path(str(entrypoint), run_name="__main__")
        run.assert_called_once_with(["bash", str(suite)], cwd=root)
        self.assertEqual(exited.exception.code, 7)
