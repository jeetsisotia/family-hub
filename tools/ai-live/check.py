"""Retired live provider probe; retained as a fail-closed compatibility entry point."""

import sys


def main():
    print(
        "Live AI provider checks are disabled by SARAH's zero-cost policy. "
        "Run bash tools/ai-test/run-free-tier.sh for offline provider checks.",
        file=sys.stderr,
    )
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
