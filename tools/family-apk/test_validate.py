import contextlib
import io
import sys
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import validate as v


class FamilyValidationTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / "base.apk"
        self.new = self.base.with_name("candidate.apk")
        self.base.write_bytes(b"old")
        self.new.write_bytes(b"new")
        self.calls = []
        self.marker = None
        self.existing = False
        self.lose_marker = False
        self.cert = v.SIGNER_SHA1
        self.version = 215
        self.smoke_exit = 0

    def command(self, *args):
        self.calls.append(args)
        if args[0] == "apksigner":
            signer = self.cert if args[-1].read_bytes() == b"new" else v.SIGNER_SHA1
            return f"Signer #1 certificate SHA-1 digest: {signer}\nSigner #1 certificate SHA-256 digest: " + "a" * 64
        if args[0] == "aapt2":
            version = self.version if args[-1].read_bytes() == b"new" else 214
            return f"package: name='com.familyhub.app' versionCode='{version}'"
        if args[-1] == "ro.kernel.qemu":
            return "1"
        if args[-1] == "ro.build.version.sdk":
            return "34" if args[2] == "emulator-5554" else "28"
        if "packages" in args:
            return "package:android" + ("\npackage:com.familyhub.app" if self.existing else "")
        if "cat" in args:
            return "" if self.lose_marker else self.marker
        return ""

    def run_command(self, args, **kwargs):
        if args[0] == "adb":
            self.marker = kwargs["input"]
        else:
            self.calls.append((kwargs["env"]["ANDROID_SERIAL"], args[-1]))
            return subprocess.CompletedProcess(args, self.smoke_exit if args[-1] == "./smoke.sh" else 0)

    def invoke(self):
        argv = ["validate.py", str(self.base), str(self.new), "--api34", "emulator-5554",
                "--api28", "emulator-5556"]
        with patch.object(sys, "argv", argv), patch.object(v, "output", self.command), \
             patch.object(v.subprocess, "run", self.run_command), \
             contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return v.main()

    def test_owner_command_runs_both_existing_suites_and_result_gates_in_order(self):
        self.assertEqual(self.invoke(), 0)
        smoke = [c for c in self.calls if c[0].startswith("emulator-")]
        self.assertEqual([c[0] for c in smoke], ["emulator-5554"] * 3 + ["emulator-5556"] * 3)
        self.assertEqual(smoke[1][1], "./smoke.sh")
        self.assertIn('"$pass" -ge 90', smoke[2][1])
        self.assertEqual(smoke[4][1], "./a9.sh")
        self.assertIn('expected=(', smoke[5][1])

    def test_signed_version_must_advance(self):
        self.version = 214
        self.assertEqual(self.invoke(), 1)
        self.assertFalse(any("install" in c for c in self.calls))

    def test_reject_wrong_signer_before_install(self):
        self.cert = "b" * 40
        self.assertEqual(self.invoke(), 1)
        self.assertFalse(any("install" in c for c in self.calls))

    def test_existing_install_is_never_replaced(self):
        self.existing = True
        self.assertEqual(self.invoke(), 1)
        self.assertFalse(any("install" in c for c in self.calls))

    def test_smoke_failure_stops_before_api28_install(self):
        self.smoke_exit = 1
        self.assertEqual(self.invoke(), 1)
        self.assertFalse(any("emulator-5556" in c and "install" in c for c in self.calls))

    def test_lost_data_stops_before_smoke(self):
        self.lose_marker = True
        self.assertEqual(self.invoke(), 1)
        self.assertFalse(any(c[0].startswith("emulator-") for c in self.calls))
