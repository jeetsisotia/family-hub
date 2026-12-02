"""Run the offline provider fixtures through the original diagnostic entry point."""

from pathlib import Path
import subprocess


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[2]
    suite = root / "tools" / "ai-test" / "run-free-tier.sh"
    raise SystemExit(subprocess.run(["bash", str(suite)], cwd=root).returncode)
