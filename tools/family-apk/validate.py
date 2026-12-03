"""Check a standard family APK against Build 214 on two disposable local emulators."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile

import yaml

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = ROOT / ".github/workflows/build-apk.yml"
PACKAGE = "com.familyhub.app"
SIGNER_SHA1 = "a07fc102a4b6c6258b7336cf5365ff4bdb82140d"
SUITES = (
    ("smoke-test", "34", "smoke.sh", "Check the emulator results"),
    ("android9-check", "28", "a9.sh", "Check Android 9 results"),
)


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def identity(apk):
    certs = output("apksigner", "verify", "--print-certs", apk)
    def digests(algorithm):
        return re.findall(rf"^Signer #\d+ certificate {algorithm} digest: ([0-9a-f]+)$",
                          certs, re.MULTILINE)
    sha256 = digests("SHA-256")
    if digests("SHA-1") != [SIGNER_SHA1] or len(sha256) != 1 or len(sha256[0]) != 64:
        raise ValueError("Unexpected signing certificate")
    manifest = output("aapt2", "dump", "badging", apk)
    match = re.search(r"^package: name='com\.familyhub\.app' versionCode='(\d+)'", manifest, re.M)
    if not match:
        raise ValueError("Unexpected package identity")
    if "android.permission.READ_SMS" in manifest:
        raise ValueError("Use the standard edition for this validation")
    return int(match[1]), sha256[0]


def validate(baseline, candidate, serials):
    old_version, old_cert = identity(baseline)
    new_version, new_cert = identity(candidate)
    if old_version != 214 or new_version <= old_version or new_cert != old_cert:
        raise ValueError("Expected Build 214 and a higher version with its signing certificate")
    jobs = yaml.safe_load(WORKFLOW.read_text())["jobs"]
    for serial, (_, api, _, _) in zip(serials, SUITES):
        if not re.fullmatch(r"emulator-\d+", serial):
            raise ValueError("Use a disposable local emulator")
        prop = ("adb", "-s", serial, "shell", "getprop")
        if output(*prop, "ro.kernel.qemu") != "1" or output(*prop, "ro.build.version.sdk") != api:
            raise ValueError(f"Expected an API {api} emulator")
        packages = output("adb", "-s", serial, "shell", "pm", "list", "packages", "-u")
        if "package:android" not in packages.splitlines() or f"package:{PACKAGE}" in packages.splitlines():
            raise ValueError("Use a fresh emulator without existing Family Hub data")

    for serial, (job, _, script, gate) in zip(serials, SUITES):
        adb = ("adb", "-s", serial)
        output(*adb, "install", baseline)
        token = secrets.token_hex(16)
        marker = "files/family-upgrade-check"
        output(*adb, "shell", "run-as", PACKAGE, "mkdir", "-p", "files")
        subprocess.run([*adb, "shell", f"run-as {PACKAGE} sh -c 'cat > {marker}'"],
                       input=token, text=True, check=True)
        output(*adb, "install", "-r", candidate)
        if output(*adb, "shell", "run-as", PACKAGE, "cat", marker) != token:
            raise ValueError("App-private test data did not survive replacement")
        with tempfile.TemporaryDirectory(prefix="family-apk-") as tmp:
            work = Path(tmp)
            (work / "apk").mkdir()
            (work / "apk/app-debug.apk").symlink_to(candidate.resolve())
            steps = {step.get("name"): step for step in jobs[job]["steps"]}
            env = dict(os.environ, ANDROID_SERIAL=serial)
            for name, command in (("prepare", steps["Write test script"]["run"]),
                                  ("run emulator", "./" + script),
                                  ("check results", steps[gate]["run"])):
                result = subprocess.run(["bash", "-e", "-c", command], cwd=work,
                                        env=env, stdout=subprocess.DEVNULL)
                if result.returncode:
                    raise ValueError(f"{job}: {name} failed (exit {result.returncode})")
        print(f"{job}: retained app-private marker and passed emulator checks")
    with candidate.open("rb") as file:
        print("Validated candidate SHA-256", hashlib.file_digest(file, "sha256").hexdigest())


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("baseline", "candidate"):
        p.add_argument(name, type=Path)
    p.add_argument("--api34", required=True)
    p.add_argument("--api28", required=True)
    args = p.parse_args()
    try:
        # Verify, install and hash the same private snapshots even if Gradle rebuilds.
        with tempfile.TemporaryDirectory(prefix="family-input-") as directory:
            baseline = Path(directory) / "baseline.apk"
            candidate = Path(directory) / "candidate.apk"
            shutil.copyfile(args.baseline, baseline)
            shutil.copyfile(args.candidate, candidate)
            validate(baseline, candidate, (args.api34, args.api28))
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        print(f"Validation stopped: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
