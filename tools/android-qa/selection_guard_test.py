#!/usr/bin/env python3
"""Focused regression: targeted QA must not silently lose coverage when planning fails."""
import pathlib
import subprocess
import tempfile
from unittest.mock import patch

import impact
import scope


def run():
    # A helper can reach a route through another helper, not just through an entry screen.
    with tempfile.TemporaryDirectory() as d:
        root = pathlib.Path(d)
        src = root / impact.APP
        def write(name, text):
            p = src / name
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(text)
        write("ui/ExtraRoutes.kt", '"demo" -> DemoScreen()\n')
        write("ui/DemoScreen.kt", "fun DemoScreen() = DirectHelper()\n")
        write("logic/DirectHelper.kt", "fun DirectHelper() = DeepHelper()\n")
        write("logic/DeepHelper.kt", "fun DeepHelper() = 42\n")
        changed = [f"{impact.APP}/logic/DeepHelper.kt", f"{impact.APP}/logic/Deleted.kt"]
        result = impact.analyse(changed, ["demo"], root)
        assert "demo" in result["routes"], result
        assert "logic/Deleted.kt" in result["shared"], result

    # A recognized screen must not hide another unmapped file during a parser failure.
    with patch.object(impact, "analyse", side_effect=ValueError("synthetic parser error")):
        _, areas, _ = scope.targeted([scope.APP_KT + "ui/money/Example.kt",
                                      scope.APP_KT + "unknown/Deleted.kt"], None)
        assert areas == {"*"}, areas
        _, areas, _ = scope.targeted([scope.APP_KT + "ui/money/Example.kt"], None)
        assert areas == {"Money"}, areas

    # Native Java under the source root cannot vanish from the Kotlin-only analyzer.
    with patch.object(impact, "analyse", return_value={"routes": {}, "shared": {}, "quiet": []}):
        _, areas, _ = scope.targeted([scope.APP_KT + "work/Example.java"], None)
        assert areas == {"*"}, areas

    with patch("subprocess.run", return_value=subprocess.CompletedProcess([], 0, "scenario_name\n", "")):
        assert scope.e2e_selection({"Health"}) == "Health"
    with patch("subprocess.run", return_value=subprocess.CompletedProcess([], 0, "", "")):
        assert scope.e2e_selection({"Health"}) == "skip"
    with patch("subprocess.run", return_value=subprocess.CompletedProcess([], 1, "", "synthetic failure")):
        try:
            scope.e2e_selection({"Health"})
        except RuntimeError as e:
            assert "synthetic failure" in str(e)
        else:
            raise AssertionError("failed scenario discovery unexpectedly skipped testing")
    assert scope.e2e_selection({"*"}) == "all"
    assert scope.e2e_selection(set()) == "skip"
    print("PASS: transitive helper, deleted/native source, mixed fallback and E2E listing guards")


if __name__ == "__main__":
    run()
