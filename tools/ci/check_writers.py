"""Every new commit must come from an authorised writer, or be old work that was reviewed and pinned by its exact id.

Usage: check_writers.py <base> <head>   (needs GITHUB_REPOSITORY; GITHUB_TOKEN is optional and only reads)
All agents share one GitHub account, so names and dates prove nothing. GitHub's own signature check does.
"""
import json, os, subprocess, sys, urllib.request
from pathlib import Path

WRITERS = {"claude", "web-flow", "dependabot[bot]"}  # Claude sessions, GitHub's merge button, dependency updates
PINNED = Path(__file__).with_name("reviewed_commits.txt")


def judge(commit, pinned):
    """None when allowed, otherwise the reason it is refused."""
    if commit["sha"] in pinned:
        return None
    verification = commit["commit"]["verification"]
    login = (commit.get("committer") or {}).get("login")
    if not verification["verified"]:
        return f"not signed ({verification['reason']})"
    return None if login in WRITERS else f"signed by an account that is not an authorised writer ({login})"


def pinned_ids(text):
    rows = [line.split("#")[0].split() for line in text.splitlines()]
    rows = [r for r in rows if r]
    for r in rows:
        if len(r) != 2 or r[0] not in ("commit", "history") or len(r[1]) != 40:
            raise SystemExit(f"Bad line in {PINNED.name}: {' '.join(r)}")
    return rows


def git(*args):
    return subprocess.run(["git", *args], capture_output=True, text=True, check=True).stdout.split()


def main(base, head):
    commits = git("rev-list", f"{base}..{head}")
    pinned = set()
    for kind, sha in pinned_ids(PINNED.read_text()):
        present = subprocess.run(["git", "merge-base", "--is-ancestor", sha, head], capture_output=True).returncode == 0
        if present:
            pinned |= {sha} if kind == "commit" else set(git("rev-list", f"{base}..{sha}"))
    refused = 0
    for sha in commits:
        if sha in pinned:
            continue
        request = urllib.request.Request(f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}/commits/{sha}")
        if os.environ.get("GITHUB_TOKEN"):
            request.add_header("Authorization", "Bearer " + os.environ["GITHUB_TOKEN"])
        with urllib.request.urlopen(request, timeout=30) as answer:
            reason = judge(json.load(answer), pinned)
        if reason:
            refused += 1
            print(f"REFUSED {sha[:8]}: {reason}")
    print(f"{len(commits)} commits checked, {len(pinned & set(commits))} pinned as reviewed, {refused} refused")
    return 1 if refused else 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:3]))
