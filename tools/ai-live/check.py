"""Retired live provider probe. Kept as a compatibility entry point that runs the offline suite.

Live Gemini checks are disabled by SARAH's zero-cost policy (AR-04). This file makes no network
request; it runs tools/ai-test/run-free-tier.sh and returns that suite's exit status.
"""
import subprocess
import sys
from pathlib import Path


def main():
    root = Path(__file__).resolve().parents[2]
    suite = root / "tools/ai-test/run-free-tier.sh"
    result = subprocess.run(["bash", str(suite)], cwd=root)
    return result.returncode


if __name__ == "__main__":
    sys.exit(main())
