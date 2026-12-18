"""Regression tests for release_inert() in e2e.py with a fake device, fake database and fake clock (no device, no network).
Run: python3 -I tools/android-qa/test_release_inert_flow.py [path-to-an-older-e2e.py-to-prove-the-tests-catch-its-bug]
Covers: unchanged state, changed existing record, addition, deletion, unexpected notification, run-as allowed / rejected / ambiguous,
install failures, debuggable install, database moving by itself, SHA mismatch, package missing after 'Success'."""
import importlib.util, os, sys, tempfile, copy, hashlib, types
HERE = os.path.dirname(os.path.abspath(__file__))
path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "e2e.py")
sys.argv = ["e2e"]
spec = importlib.util.spec_from_file_location("e2e_under_test", path); e = importlib.util.module_from_spec(spec); spec.loader.exec_module(e)
PKG = e.PKG
apk = tempfile.NamedTemporaryFile(delete=False, suffix="-2.1.366-sms.apk"); apk.write(b"synthetic apk bytes"); apk.close()
APK_SHA = hashlib.sha256(b"synthetic apk bytes").hexdigest()

DUMP_DEBUG = f"Packages:\n  Package [{PKG}] (x):\n    versionCode=366\n    versionName=2.1.366\n    flags=[ DEBUGGABLE HAS_CODE ]\n    installerPackageName=null\n"
DUMP_RELEASE = DUMP_DEBUG.replace("DEBUGGABLE ", "")
BASE_DB = {("expenses", "family"): {"e1": {"title": "QA Rice", "amountInr": 50.0}}, ("expenses", "private"): {}, ("items", "family"): {"i1": {"title": "QA item", "type": "medicine"}}, ("items", "private"): {}}

class FakeCtx:
    def __init__(self, world): self.w, self.steps = world, []
    def step(self, m): self.steps.append(m)
    def warn(self, m): self.steps.append("WARN " + m)
    def db(self, k, sc): return [{"_id": i, **copy.deepcopy(f)} for i, f in self.w.db.get((k, sc), {}).items()]

class World:
    def __init__(self, **o):
        self.db = copy.deepcopy(BASE_DB); self.installed = DUMP_DEBUG; self.after_install = DUMP_RELEASE
        self.install_out = (0, b"Performing Streamed Install\nSuccess\n", b""); self.install_results = None
        self.run_as = (1, b"", b"run-as: package not debuggable: " + PKG.encode()); self.start_mutation = None; self.notif = False
        self.control_mutation = False; self.reads = 0; self.__dict__.update(o)

def run(world, sha=None):
    """Returns None when the scenario passes, else the Fail message."""
    c = FakeCtx(world)
    def fake_adb(*a, timeout=60, binary=False):
        if a[:3] == ("shell", "dumpsys", "package"): return world.installed
        if a[:3] == ("shell", "dumpsys", "notification"): return "QA dose fixture" if world.notif else ""
        if a[:3] == ("shell", "pm", "list"): return f"package:{PKG}\n" if "Package [" in world.installed else ""
        if a[:2] == ("shell", "getprop"): return "34\n"
        if a[:2] == ("shell", "df"): return "Filesystem 1 2 3 4% /data\nx 6082144 630220 5309712 11% /data/user/0\n"
        if a[:3] == ("shell", "am", "start"):
            if world.start_mutation: world.start_mutation(world.db)
            return "Starting: Intent\nStatus: ok\n"
        if a[:1] == ("logcat",): return "I DemoActivity: started\n"
        return ""
    def fake_run(argv, capture_output=True, timeout=60):
        if argv[:2] == ["adb", "uninstall"]: world.installed = ""; return types.SimpleNamespace(returncode=0, stdout=b"Success", stderr=b"")
        if argv[:3] == ["adb", "install", "-d"]:
            res = world.install_results.pop(0) if world.install_results else world.install_out
            if res[0] == 0 and b"Success" in res[1]: world.installed = world.after_install
            return types.SimpleNamespace(returncode=res[0], stdout=res[1], stderr=res[2])
        if argv[:3] == ["adb", "shell", "run-as"]: return types.SimpleNamespace(returncode=world.run_as[0], stdout=world.run_as[1], stderr=world.run_as[2])
        return types.SimpleNamespace(returncode=0, stdout=b"", stderr=b"")
    # the control snapshot reads the database twice before any release step; let a scenario change it in between
    real_db = FakeCtx.db
    def db(self, k, sc):
        out = real_db(self, k, sc)
        if world.control_mutation and world.reads == 0 and (k, sc) == ("items", "private"):
            world.reads = 1; world.db[("expenses", "family")]["e1"]["amountInr"] = 99.0
        return out
    FakeCtx.db = db
    saved = (e.adb, e.subprocess.run, e.time.sleep, e._notif_present)
    e.adb, e.subprocess.run, e.time.sleep, e._notif_present = fake_adb, fake_run, (lambda s: None), (lambda text="QA dose fixture": world.notif)
    os.environ["QA_RELEASE_APK"] = apk.name
    if sha: os.environ["QA_RELEASE_SHA256"] = sha
    else: os.environ.pop("QA_RELEASE_SHA256", None)
    try:
        e.release_inert(c); return None
    except e.Fail as f: return str(f)
    finally:
        e.adb, e.subprocess.run, e.time.sleep, e._notif_present = saved; FakeCtx.db = real_db

fails = 0
def expect(name, got, want_substr=None, forbid=()):
    global fails
    ok = (got is None) if want_substr is None else (got is not None and want_substr in got)
    ok = ok and not any(f in (got or "") for f in forbid)
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f" [got: {got!r}]")); fails += (not ok)

def mutate(fn):
    def m(db): fn(db)
    return m
expect("unchanged state, run-as rejected: PASS (the shape that failed in run 50371722149)", run(World()))
expect("changed existing record: FAIL naming record and FIELD, not the value", run(World(start_mutation=mutate(lambda d: d[("expenses", "family")]["e1"].update(amountInr=51.0)))), "~expenses/family/e1[amountInr]", forbid=("51.0", "QA Rice"))
expect("added record: FAIL", run(World(start_mutation=mutate(lambda d: d[("items", "private")].update(new1={"title": "x"})))), "+items/private/new1")
expect("deleted record: FAIL", run(World(start_mutation=mutate(lambda d: d[("items", "family")].pop("i1")))), "-items/family/i1")
expect("unexpected QA notification: FAIL", run(World(notif=True)), "QA dose notification")
expect("run-as succeeds (uid=): REL-1 NOT CLOSED", run(World(run_as=(0, b"uid=10190(u0_a190) gid=10190", b""))), "REL-1 NOT CLOSED")
expect("run-as rejected (older wording): PASS", run(World(run_as=(1, b"", b"run-as: Package '" + PKG.encode() + b"' is not debuggable"))))
expect("run-as ambiguous (empty, exit 1): BLOCKED, never a pass", run(World(run_as=(1, b"", b""))), "BLOCKED")
expect("run-as refusal text with exit 0: BLOCKED (cannot trust)", run(World(run_as=(0, b"run-as: package not debuggable", b""))), "BLOCKED")
expect("install fails with a signature mismatch twice: BLOCKED with the mapped reason", run(World(install_results=[(1, b"", b"Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE]")] * 2)), "INSTALL_FAILED_UPDATE_INCOMPATIBLE")
expect("install says Success but the package is missing: BLOCKED", run(World(after_install="")), "not installed")
expect("installed package is debuggable: BLOCKED, not a pass", run(World(after_install=DUMP_DEBUG)), "debuggable")
expect("database changes by itself before the release steps: BLOCKED", run(World(control_mutation=True)), "changed on its own")
expect("APK on disk does not match the announced SHA-256: BLOCKED", run(World(), sha="0" * 64), "not the announced build")
expect("APK on disk matches the announced SHA-256: PASS", run(World(), sha=APK_SHA))
os.unlink(apk.name)
print("ALL PASSED" if not fails else f"FAILURES: {fails}"); sys.exit(1 if fails else 0)
