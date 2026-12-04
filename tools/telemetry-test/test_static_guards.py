#!/usr/bin/env python3
"""Repository guards for the optional PostHog diagnostics (PR #117, on hold).

Owner rules (4 Dec 2026): not enabled and not in a production release; anonymous, opt-in technical
diagnostics only; never family data, messages, AI prompts, personal information or credentials;
zero cost with no billing; exact dependency versions. Offline; reads tracked files only.
"""

from pathlib import Path
import json
import re
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
APP_GRADLE = ROOT / "app/build.gradle.kts"
ANALYTICS = ROOT / "app/src/main/java/com/familyhub/app/core/analytics"
WRAPPER = ANALYTICS / "PosthogTelemetry.kt"
POLICY = ANALYTICS / "DiagnosticsPolicy.kt"
PINNED = "3.38.2"


def tracked(*patterns):
    out = subprocess.check_output(["git", "ls-files", "-z", "--", *patterns], cwd=ROOT).decode()
    return [ROOT / p for p in out.split("\0") if p]


def code_lines(text):
    """Kotlin/Gradle lines with // comments removed (strings here never contain //)."""
    return [line.split("//", 1)[0] for line in text.splitlines()]


class GradleDependencies(unittest.TestCase):
    def setUp(self):
        self.text = APP_GRADLE.read_text(encoding="utf-8")

    def test_no_literal_escape_sequences_hiding_declarations(self):
        # PR #117 once had "\n" typed into a comment, which commented out the PostHog dependency
        # and the Compose BOM declaration and broke the build.
        for number, line in enumerate(self.text.splitlines(), 1):
            self.assertNotIn("\\n", line.replace('"\\n"', ""), f"app/build.gradle.kts:{number} has a literal \\n")

    def test_compose_bom_and_posthog_are_real_declarations(self):
        code = "\n".join(code_lines(self.text))
        self.assertRegex(code, r'(?m)^\s+val composeBom = platform\("androidx\.compose:compose-bom:[^"]+"\)')
        self.assertEqual(
            re.findall(r'implementation\("com\.posthog:posthog-android:([^"]+)"\)', code), [PINNED],
            "posthog-android must be declared once, uncommented, at the tested version",
        )

    def test_every_dependency_and_plugin_version_is_fixed(self):
        for path in tracked("*.gradle.kts", "gradle/*.toml"):
            for number, line in enumerate(code_lines(path.read_text(encoding="utf-8")), 1):
                for coordinate in re.findall(r'"([\w.-]+:[\w.-]+:[^"]*)"', line):
                    version = coordinate.rsplit(":", 1)[1]
                    self.assertNotRegex(version, r"\+|latest\.|^\[|^\(|SNAPSHOT",
                                        f"{path.relative_to(ROOT)}:{number} dynamic version {coordinate}")
                for version in re.findall(r'\bversion\s+"([^"]+)"', line):
                    self.assertNotRegex(version, r"\+|latest\.|SNAPSHOT", f"{path.relative_to(ROOT)}:{number}")

    def test_sdk_matches_the_app_kotlin_version(self):
        # posthog-android 3.39.0 and later depend on kotlin-stdlib 2.1, which Kotlin 1.x cannot read
        # ("binary version of its metadata is 2.1.0, expected version is 1.9.0").
        root = (ROOT / "build.gradle.kts").read_text(encoding="utf-8")
        kotlin = re.search(r'id\("org\.jetbrains\.kotlin\.android"\) version "([^"]+)"', root).group(1)
        if kotlin.startswith("1."):
            major, minor = (int(x) for x in PINNED.split(".")[:2])
            self.assertTrue((major, minor) <= (3, 38), f"posthog-android {PINNED} needs Kotlin 2.x; the app uses {kotlin}")

    def test_storage_paths_were_checked_for_the_pinned_version(self):
        # DiagnosticsPolicy wipes the SDK's files by name; re-check them in the SDK source when the pin moves.
        self.assertIn(f"posthog-android {PINNED}", POLICY.read_text(encoding="utf-8"))
        self.assertIn(f"posthog-android {PINNED}", WRAPPER.read_text(encoding="utf-8"))


class PrivacyBoundaries(unittest.TestCase):
    def test_only_the_wrapper_touches_the_sdk(self):
        for path in tracked("app/src/*.kt", "app/src/*.java"):
            if path == WRAPPER:
                continue
            text = path.read_text(encoding="utf-8")
            self.assertNotRegex(text, r"\bcom\.posthog\b", f"{path.relative_to(ROOT)} must use PosthogTelemetry")

    def test_wrapper_never_identifies_or_sends_content(self):
        code = "\n".join(code_lines(WRAPPER.read_text(encoding="utf-8")))
        for api in ("identify", "alias", "group", "screen", "register", "captureAi", "captureException",
                    "setPersonProperties", "setAppLanguage", "startSessionReplay", "reloadFeatureFlags", "flush"):
            self.assertNotRegex(code, rf"PostHog(Android)?\.{api}\b", f"PosthogTelemetry must not call {api}")
        captures = re.findall(r"PostHog\.capture\(([^,)]+)", code)
        self.assertEqual(captures, ["DiagnosticsPolicy.AI_REQUEST_COMPLETED"], "only allowlisted event names")
        self.assertEqual(len(re.findall(r"PostHogAndroid\.setup\(", code)), 1)

    def test_no_build_or_release_workflow_supplies_a_token(self):
        # Without POSTHOG_PROJECT_TOKEN the SDK is never set up: CI artifacts and every release stay inert.
        for path in tracked(".github/workflows/*.yml", ".github/workflows/*.yaml"):
            self.assertNotIn("POSTHOG", path.read_text(encoding="utf-8").upper(), str(path.relative_to(ROOT)))

    def test_no_project_token_committed(self):
        token = re.compile(r"\bph[cx]_[A-Za-z0-9]{20,}")
        for path in tracked():
            if path.is_relative_to(ROOT / "tools/telemetry-test"):
                continue
            try:
                text = path.read_text(encoding="utf-8")
            except (UnicodeError, OSError):
                continue
            self.assertIsNone(token.search(text), f"{path.relative_to(ROOT)} contains a PostHog key")

    def test_consent_and_sdk_ids_never_leave_the_phone_in_backups(self):
        for name in ("backup_rules.xml", "data_extraction_rules.xml"):
            text = (ROOT / "app/src/main/res/xml" / name).read_text(encoding="utf-8")
            self.assertNotIn("sarah_diagnostics", text)
            self.assertNotIn("posthog", text.lower())
            self.assertNotRegex(text, r'domain="(root|file|database|sharedpref)"\s*/>', f"{name} must not back up a whole domain")

    def test_web_has_no_telemetry(self):
        for path in tracked("web/*"):
            try:
                text = path.read_text(encoding="utf-8")
            except (UnicodeError, OSError):
                continue
            self.assertNotIn("posthog", text.lower(), str(path.relative_to(ROOT)))


class ZeroCost(unittest.TestCase):
    def test_posthog_is_inventoried_as_disabled_with_no_billing(self):
        manifest = json.loads((ROOT / "docs/sarah-cost-manifest.json").read_text(encoding="utf-8"))
        path = next((p for p in manifest["paths"] if p["id"] == "posthog-diagnostics"), None)
        self.assertIsNotNone(path, "posthog-diagnostics must be in the cost inventory")
        self.assertEqual(path["status"], "disabled")
        for field in ("billing_required", "payment_method_required", "automatic_overage", "paid_fallback"):
            self.assertIs(path[field], False, field)
        check = (ROOT / "tools/cost-audit/check.py").read_text(encoding="utf-8")
        self.assertIn('"posthog-diagnostics"', check, "keep the path under review after it is disabled")


if __name__ == "__main__":
    result = unittest.main(exit=False, verbosity=1).result
    print("ALL PASSED (telemetry repository guards)" if result.wasSuccessful() else "FAILED")
    sys.exit(0 if result.wasSuccessful() else 1)
