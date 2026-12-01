#!/usr/bin/env python3
"""Small, offline guardrails; not a substitute for secret scanning or code review.

Inspect tracked files without printing credential values. Firebase client API
identifiers are public configuration and deliberately not treated as admin keys.
"""

from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
SECRET_PATTERNS = {
    "private key": re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----"),
    "GitHub access token": re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b"),
    "AWS access key ID": re.compile(r"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b"),
    "service-account credential": re.compile(r'"type"\s*:\s*"service_account"'),
}
PRIVATE_SUFFIXES = {".jks", ".keystore", ".p12", ".pfx", ".pem", ".key"}


def main():
    problems = []
    paths = subprocess.check_output(
        ["git", "ls-files", "-z"], cwd=ROOT
    ).decode().split("\0")
    for relative in filter(None, paths):
        path = ROOT / relative
        if path.suffix.lower() in PRIVATE_SUFFIXES or (
            path.name.startswith(".env") and path.name != ".env.example"
        ) or path.name.startswith("fhbundle") and path.suffix == ".tgz":
            problems.append(f"{relative}: private material or retired bundle must not be tracked")
        try:
            content = path.read_text(encoding="utf-8")
        except (UnicodeError, OSError):
            continue
        for pattern in SECRET_PATTERNS.values():
            for match in pattern.finditer(content):
                line = content.count("\n", 0, match.start()) + 1
                problems.append(f"{relative}:{line}: possible credential material (value redacted)")

    for path in sorted((ROOT / ".github/workflows").glob("*.yml")):
        content = path.read_text()
        relative = path.relative_to(ROOT)
        for match in re.finditer(r"\buses:\s*([^\s#]+)", content):
            action = match.group(1)
            if not action.startswith("./") and not re.fullmatch(
                r"[A-Za-z0-9_.-]+/[A-Za-z0-9_./-]+@[0-9a-f]{40}", action
            ):
                problems.append(f"{relative}: pin external actions to a verified full commit SHA")
        permissions = re.search(r"(?m)^permissions:\s*(?:\{\}|\n  contents: read\b)", content)
        if not permissions:
            problems.append(f"{relative}: set explicit read-only or empty default permissions")
        if re.search(r"\$\{\{\s*secrets\.[^}]+\}\}", content):
            # Shell commands must receive secrets through env, not code substitution.
            for line in content.splitlines():
                if re.search(r"\$\{\{\s*secrets\.", line) and not re.match(
                    r"\s+[A-Z][A-Z0-9_]*:\s*\$\{\{\s*secrets\.[A-Z0-9_]+\s*\}\}\s*$", line
                ):
                    problems.append(f"{relative}: pass secrets through environment variables")
        if "pull_request_target:" in content:
            problems.append(f"{relative}: privileged pull_request_target requires a separate security review")

    for problem in problems:
        print(problem)
    if problems:
        print(f"FAILED: {len(problems)} repository security guardrail(s)")
        return 1
    print("PASS: tracked credential patterns and workflow security guardrails")
    return 0


if __name__ == "__main__":
    sys.exit(main())
