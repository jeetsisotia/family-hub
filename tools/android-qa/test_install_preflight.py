"""Local unit checks of the installation-preflight parsing in e2e.py (no device, no network). Run: python3 -I tools/android-qa/test_install_preflight.py"""
import importlib.util, os, sys, tempfile, hashlib
sys.argv = ["e2e"]
spec = importlib.util.spec_from_file_location("e2e", os.path.join(os.path.dirname(os.path.abspath(__file__)), "e2e.py"))
e = importlib.util.module_from_spec(spec); spec.loader.exec_module(e)
fails = 0
def check(n, ok, d=""):
    global fails
    print(("PASS " if ok else "FAIL ") + n + ("" if ok else f" [{d}]")); fails += (not ok)
cl = e.classify_install
check("Success with exit 0 is ok", cl(0, "Performing Streamed Install\nSuccess\n")[0] == "ok")
check("Success text with a non-zero exit is NOT ok", cl(1, "Success\n")[0] == "fail")
check("empty output with exit 0 is NOT ok (the 365 run's symptom)", cl(0, "Performing Streamed Install\n")[0] == "fail")
check("Failure code extracted", cl(1, "adb: failed to install x.apk: Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: Package signatures do not match]")[1] == "INSTALL_FAILED_UPDATE_INCOMPATIBLE")
check("a failure code beats a stray 'Success' line", cl(0, "Success\nFailure [INSTALL_FAILED_OLDER_SDK]")[0] == "fail")
check("parse failure has a plain reason", "not a readable APK" in cl(1, "Failure [INSTALL_PARSE_FAILED_NOT_APK]")[2])
check("no device", cl(1, "adb: no devices/emulators found")[1] == "NO_DEVICE")
check("unknown reason is reported with the exit code", cl(7, "weird")[1] == "UNKNOWN" and "7" in cl(7, "weird")[2])
check("retry sets only cover signature/duplicate/downgrade", e.RETRY_AFTER_UNINSTALL == {"INSTALL_FAILED_UPDATE_INCOMPATIBLE", "INSTALL_FAILED_ALREADY_EXISTS", "INSTALL_FAILED_VERSION_DOWNGRADE"})
D = """Packages:\n  Package [com.familyhub.app] (abc):\n    versionCode=365 minSdk=26 targetSdk=35\n    versionName=2.1.365\n    flags=[ HAS_CODE ALLOW_CLEAR_USER_DATA ALLOW_BACKUP ]\n    installerPackageName=null\n    lastUpdateTime=2026-12-18 14:20:00\n"""
p = e.parse_dumpsys_package(D, "com.familyhub.app")
check("release dumpsys: installed, not debuggable", p["installed"] and not p["debuggable"] and p["versionName"] == "2.1.365" and p["versionCode"] == "365", p)
pd = e.parse_dumpsys_package(D.replace("HAS_CODE", "DEBUGGABLE HAS_CODE"), "com.familyhub.app")
check("debuggable flag detected (guard still blocks)", pd["debuggable"], pd)
check("test-only flag detected", e.parse_dumpsys_package(D.replace("HAS_CODE", "TEST_ONLY HAS_CODE"), "com.familyhub.app")["testOnly"])
check("absent package", e.parse_dumpsys_package("Unable to find package: com.familyhub.app", "com.familyhub.app") == {"installed": False})
check("another package's dump is not mistaken for ours", not e.parse_dumpsys_package(D.replace("com.familyhub.app", "com.other"), "com.familyhub.app")["installed"])
check("empty dump", e.parse_dumpsys_package("", "com.familyhub.app") == {"installed": False})
with tempfile.NamedTemporaryFile(delete=False) as f: f.write(b"abc" * 1000)
check("apk_identity size and sha256", e.apk_identity(f.name) == (3000, hashlib.sha256(b"abc" * 1000).hexdigest())); os.unlink(f.name)
cr = e.classify_run_as
check("run-as refusal on stderr with exit 1 is refused", cr(1, "run-as: package not debuggable: com.familyhub.app") == "refused")
check("older wording 'is not debuggable' / 'Unknown package' refused", cr(1, "run-as: Package 'x' is not debuggable") == "refused" and cr(1, "run-as: unknown package: x") == "refused")
check("a shell uid answer means debuggable (REL-1 not closed)", cr(0, "uid=10190(u0_a190) gid=10190 groups=...") == "allowed" and cr(1, "uid=1") == "allowed")
check("EMPTY output is unclear, never a pass (the run 50366674701 symptom)", cr(1, "") == "unclear" and cr(0, "") == "unclear")
check("refusal text with exit 0 is unclear (cannot trust it)", cr(0, "run-as: package not debuggable: x") == "unclear")
check("garbage is unclear", cr(1, "something else") == "unclear")
print("ALL PASSED" if not fails else f"FAILURES: {fails}"); sys.exit(1 if fails else 0)
