#!/usr/bin/env python3
"""Module end-to-end scenarios on the emulator: real UI actions, real saves, results verified in a test database.

    e2e.py --out e2e-results [--only name,name] [--pkg com.familyhub.app]

Isolation: the app opens DemoActivity (debug build only) with --es store emulator, which points Firestore at the
local test database (Firestore emulator on the runner, project demo-familyhub, family demo-family). No real account,
Google project or record is reachable; the database is empty at start and discarded with the runner.

Each scenario returns PASS/FAIL with evidence printed to the job log (labels seen, UI nodes on failure, a thumbnail).
Results: OUT/e2e-results.jsonl, one line per scenario: {name, area, status, steps, detail}.
"""
import calendar
import argparse, base64, json, os, re, subprocess, sys, time, urllib.error, urllib.request, pathlib, xml.etree.ElementTree as ET

PKG = "com.familyhub.app"
FAMILY = "demo-family"
UID = "demo-user"
def _project():
    """The emulator keeps data per project id: use the one the debug app was built with."""
    try:
        return json.load(open(os.path.join(os.path.dirname(__file__), "..", "..", "app", "google-services.json")))["project_info"]["project_id"]
    except Exception as e:
        sys.exit(f"e2e: cannot read the app's project id from app/google-services.json ({e}); the test database could not be checked")


DB_PORT = os.environ.get("E2E_DB_PORT", "8080")   # direct to the database; the app reaches it through the QA network proxy on 8080
FS = f"http://localhost:{DB_PORT}/v1/projects/{_project()}/databases/(default)/documents"
MODE_FILE = os.environ.get("QA_PROXY_MODE_FILE", "/tmp/qa-proxy-mode")
OWNER = {"Authorization": "Bearer owner"}  # the emulator's admin bypass (test database only)


def adb(*a, timeout=60, binary=False):
    r = subprocess.run(["adb", *a], capture_output=True, timeout=timeout)
    return r.stdout if binary else r.stdout.decode("utf-8", "replace")


def clear_system_dialogs():
    """Dismiss 'isn't responding' system dialogs so they cannot hide the app under test."""
    for _ in range(2):
        t = adb("exec-out", "uiautomator", "dump", "/dev/tty")
        if re.search(r"isn't responding|has stopped|keeps stopping", t):
            m = re.search(r'text="Wait"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', t)
            if m:
                x1, y1, x2, y2 = map(int, m.groups()); adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
            else:
                adb("shell", "input", "keyevent", "KEYCODE_BACK")
            time.sleep(2)
        else:
            return


class Screen:
    def __init__(self):
        clear_system_dialogs()
        for _ in range(3):
            adb("shell", "uiautomator", "dump", "/sdcard/e2e.xml")
            try:
                root = ET.fromstring(adb("exec-out", "cat", "/sdcard/e2e.xml"))
                break
            except Exception:
                root = None
                time.sleep(1)
        self._xml_root = root
        self.nodes = []
        for n in (root.iter("node") if root is not None else []):
            m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", n.get("bounds", ""))
            if m:
                self.nodes.append({"text": n.get("text", ""), "desc": n.get("content-desc", ""), "cls": n.get("class", "").rsplit(".", 1)[-1],
                                   "click": n.get("clickable") == "true", "b": tuple(map(int, m.groups())), "pkg": n.get("package", "")})

    def find(self, label, exact=False, clickable=None):
        lo = label.lower()
        out = []
        for n in self.nodes:
            for v in (n["text"], n["desc"]):
                if v and ((v.lower() == lo) if exact else (lo in v.lower())):
                    if clickable is None or n["click"] == clickable:
                        out.append(n); break
        return out

    def find_actionable(self, label):
        """An exact label can be a child TextView of an enabled clickable Compose tile.
        Use XML ancestry, not overlapping screen bounds or a neighbouring button.
        """
        if self._xml_root is None:
            return []
        root = self._xml_root
        parents = {child: parent for parent in root.iter() for child in parent}
        actions = set()
        lo = label.lower()
        for node in root.iter("node"):
            if not any(node.get(attr, "").lower() == lo for attr in ("text", "content-desc")):
                continue
            pkg = node.get("package", "")
            if pkg != PKG:
                continue
            bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
            if not bounds:
                continue
            x1, y1, x2, y2 = map(int, bounds.groups())
            if x1 >= x2 or y1 >= y2:
                continue
            x, y = (x1 + x2) // 2, (y1 + y2) // 2
            candidate = node
            while candidate is not None and candidate.tag == "node":
                if candidate.get("package") != pkg or candidate.get("enabled") != "true":
                    break
                if candidate.get("clickable") == "true":
                    b = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", candidate.get("bounds", ""))
                    if b:
                        a, c, d, e = map(int, b.groups())
                        if a <= x < d and c <= y < e:
                            actions.add(candidate)
                    break
                candidate = parents.get(candidate)
        return list(actions)

    def has(self, label, exact=False):
        return bool(self.find(label, exact))

    def center(self, n):
        return (n["b"][0] + n["b"][2]) // 2, (n["b"][1] + n["b"][3]) // 2

    def dump(self, limit=70):
        return [f"{n['cls']} t={n['text'][:40]!r} d={n['desc'][:40]!r} {'CLICK ' if n['click'] else ''}{n['b']}" for n in self.nodes if n["pkg"].startswith("com.familyhub")][:limit]


class Fail(Exception):
    pass


class Ctx:
    def __init__(self, name):
        self.name, self.steps, self.warnings = name, [], []

    def net(self, mode):
        """Put the app's network in a known state through the QA proxy: forward | stall_ack | down."""
        if not os.path.exists(MODE_FILE):
            raise Fail(f"harness: QA network proxy is not running (no {MODE_FILE})")
        open(MODE_FILE, "w").write(mode); time.sleep(0.6)
        self.step(f"network: {mode}")

    def warn(self, msg):
        """A finding that is not (yet) a confirmed defect: recorded and reported, never hidden, never a pass."""
        self.warnings.append(msg); self.step("WARNING: " + msg)

    def wait_stable(self, label, timeout=6):
        """Wait until the node labelled `label` has the same bounds in two dumps 0.7 s apart (dialog animation finished)."""
        end, last = time.time() + timeout, None
        while time.time() < end:
            n = self.screen().find(label, True)
            b = n[-1]["b"] if n else None
            if b and b == last:
                return b
            last = b; time.sleep(0.7)
        return last

    def rest(self, method, path, fields=None, owner=True):
        """Direct test-database write (owner = emulator admin; owner=False goes through the QA rules)."""
        body = None
        if fields is not None:
            def enc(v):
                if isinstance(v, dict) and "ts" in v:
                    return {"timestampValue": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(v["ts"] / 1000))}
                if isinstance(v, list):
                    return {"arrayValue": {"values": [enc(x) for x in v]}}
                if isinstance(v, dict):
                    return {"mapValue": {"fields": {k: enc(x) for k, x in v.items()}}}
                if isinstance(v, bool): return {"booleanValue": v}
                if isinstance(v, int): return {"integerValue": str(v)}
                if isinstance(v, float): return {"doubleValue": v}
                return {"stringValue": str(v)}
            body = json.dumps({"fields": {k: enc(v) for k, v in fields.items()}}).encode()
        req = urllib.request.Request(f"{FS}/{path}", data=body, method=method,
                                     headers={"Content-Type": "application/json", **(OWNER if owner else {})})
        try:
            return urllib.request.urlopen(req, timeout=10).status
        except urllib.error.HTTPError as e:
            return e.code

    def step(self, msg):
        self.steps.append(msg); print(f"  - {msg}", flush=True)

    def launch(self, route, store="emulator", extra=()):
        adb("shell", "am", "force-stop", PKG); adb("logcat", "-c")
        adb("shell", "am", "start", "-W", "-n", f"{PKG}/.DemoActivity", "--es", "route", route, "--es", "store", store, *extra, timeout=90)
        time.sleep(5)
        self.step(f"opened {route} (store={store})")

    def screen(self):
        return Screen()

    def tap(self, label, exact=False, wait=1.5, nth=0):
        s = self.screen()
        c = [n for n in s.find(label, exact, True)] or s.find(label, exact)
        if not c or len(c) <= nth:
            raise Fail(f"cannot find '{label}' to tap", s)
        x, y = s.center(c[nth]); adb("shell", "input", "tap", str(x), str(y)); time.sleep(wait)
        self.step(f"tapped '{label}'")

    def tap_scrolling(self, label, exact=True, swipes=5, wait=1.5):
        """Tap `label`, scrolling the sheet or list up until it is on screen."""
        for _ in range(swipes + 1):
            s = self.screen()
            if s.find(label, exact, True) or s.find(label, exact):
                return self.tap(label, exact, wait)
            w, h = s.size if hasattr(s, "size") else (1080, 2400)
            adb("shell", "input", "swipe", str(w // 2), str(int(h * 0.8)), str(w // 2), str(int(h * 0.35)), "400"); time.sleep(0.8)
        raise Fail(f"cannot find '{label}' even after scrolling", self.screen())

    def find_scrolling(self, pattern, swipes=6):
        """Scroll the page down until a node's text fully matches the regex `pattern`. Returns (screen, matching nodes);
        nodes is empty if it never appeared. Lists sort by date, so a just-made entry can sit below the fold."""
        s = self.screen()
        for i in range(swipes + 1):
            hits = [n for n in s.nodes if n["text"] and re.fullmatch(pattern, n["text"])]
            if hits or i == swipes:
                return s, hits
            w, h = s.size if hasattr(s, "size") else (1080, 2400)
            adb("shell", "input", "swipe", str(w // 2), str(int(h * 0.75)), str(w // 2), str(int(h * 0.4)), "400"); time.sleep(0.8)
            s = self.screen()
        return s, []

    def space(self, family):
        """Finance home: choose Personal or Family (shared) explicitly. The choice is saved on the phone, so a scenario
        must never inherit it from the previous one."""
        want = "Family (shared)" if family else "Personal"
        self.expect(want, wait=10)
        self.tap(want, exact=True, wait=2)

    def snap(self, note=""):
        """Print the visible labels so the log shows what each step produced."""
        s = self.screen()
        labels = [n["text"] or n["desc"] for n in s.nodes if (n["text"] or n["desc"]) and n["pkg"].startswith("com.familyhub")]
        print(f"    [screen{(' ' + note) if note else ''}] " + " | ".join(dict.fromkeys(labels))[:600], flush=True)
        return s

    def keyboard_up(self):
        return "mInputShown=true" in adb("shell", "dumpsys", "input_method")

    def fill(self, label, value, clear=False, first_edit_ok=False):
        """Type into the input whose caption (a text node drawn inside the field) starts with `label`.
        clear=True empties the field first (for edits)."""
        field = None
        for attempt in range(4):          # a long form keeps later fields below the fold: scroll and look again
            s = self.screen()
            caps = [n for n in s.nodes if n["text"].lower().startswith(label.lower()) and n["cls"] == "TextView"]
            for cap in caps:
                cx, cy = s.center(cap)
                inside = [n for n in s.nodes if n["cls"] == "EditText" and n["b"][0] <= cx <= n["b"][2] and n["b"][1] <= cy <= n["b"][3]]
                if inside:
                    field = inside[0]; break
            if field is not None or first_edit_ok:
                break
            adb("shell", "input", "swipe", "540", "1900", "540", "1000", "400"); time.sleep(0.8)
        if field is None and first_edit_ok:
            edits = [n for n in s.nodes if n["cls"] == "EditText"]
            if len(edits) == 1:
                field = edits[0]; self.step(f"no caption '{label}'; the screen has exactly one input field, using it")
        if field is None:
            raise Fail(f"no input field captioned '{label}'", s)
        x, y = s.center(field); adb("shell", "input", "tap", str(x), str(y)); time.sleep(0.8)
        if clear:
            adb("shell", "input", "keyevent", "KEYCODE_MOVE_END")
            adb("shell", "input", "keyevent", *(["KEYCODE_DEL"] * 40)); time.sleep(0.4)
        adb("shell", "input", "text", value.replace(" ", "%s")); time.sleep(0.6)
        if self.keyboard_up():
            adb("shell", "input", "keyevent", "KEYCODE_BACK"); time.sleep(0.6)
        self.step(f"typed '{value}' into '{label}'")

    def expect(self, label, present=True, wait=3):
        end = time.time() + wait
        while True:
            s = self.screen()
            if s.has(label) == present:
                self.step(f"saw '{label}'" if present else f"'{label}' is gone"); return s
            if time.time() > end:
                raise Fail(f"expected '{label}' to be {'visible' if present else 'absent'}", s)
            time.sleep(1)

    def db_path(self, path):
        """Documents under any collection path of the test database."""
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request(f"{FS}/{path}?pageSize=200", headers=OWNER), timeout=10))
        except Exception as e:
            print(f"  [db] read of {path} failed: {e}"); return []
        out = []
        for doc in d.get("documents", []):
            f = {k: next(iter(v.values())) for k, v in doc.get("fields", {}).items()}
            f["_id"] = doc["name"].rsplit("/", 1)[-1]; out.append(f)
        return out

    def db(self, collection, scope=None, strict=False):
        """Documents of a collection in the test database (the persisted truth, independent of the UI).
        Each document carries _scope: 'family' (families/<id>/<c>) or 'private' (users/<uid>/<c>, the Personal space)."""
        paths = {"family": f"families/{FAMILY}/{collection}", "private": f"users/{UID}/{collection}"}
        out = []
        for sc, path in paths.items():
            if scope and sc != scope:
                continue
            try:
                d = json.load(urllib.request.urlopen(urllib.request.Request(f"{FS}/{path}?pageSize=200", headers=OWNER), timeout=10))
            except Exception as e:
                if strict:
                    raise Fail(f"harness: could not read {path}: {e}") from e
                print(f"  [db] read of {path} failed: {e}")
                continue
            if strict and d.get("nextPageToken"):
                raise Fail(f"harness: incomplete snapshot of {path}; additional pages remain")
            for doc in d.get("documents", []):
                f = {k: next(iter(v.values())) for k, v in doc.get("fields", {}).items()}
                f["_id"] = doc["name"].rsplit("/", 1)[-1]; f["_scope"] = sc; out.append(f)
        return out


# ---------------- scenarios ----------------

def dump_db():
    """Diagnostic: what the test database holds under each project id (names only), plus the app's own database log lines."""
    for proj in sorted({_project(), "demo-familyhub", "family-hub-1465f"}):
        base = f"http://localhost:{DB_PORT}/v1/projects/{proj}/databases/(default)/documents"
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request(f"{base}/families?pageSize=20&showMissing=true", headers=OWNER), timeout=10))
            print(f"  [db] {proj}: families =", [x["name"].rsplit("/", 1)[-1] for x in d.get("documents", [])])
        except Exception as e:
            print(f"  [db] {proj}: {e}")
    base = FS
    for doc in (f"families/{FAMILY}", f"users/{UID}"):
        try:
            req = urllib.request.Request(f"{base}/{doc}:listCollectionIds", data=b"{}", headers={"Content-Type": "application/json", **OWNER})
            print(f"  [db] collections under {doc}:", " ".join(urllib.request.urlopen(req, timeout=10).read().decode().split()))
        except Exception as e:
            print(f"  [db] collections under {doc}: {e}")
    try:
        print("  [db] raw expenses:", urllib.request.urlopen(urllib.request.Request(f"{base}/families/{FAMILY}/expenses?pageSize=3", headers=OWNER), timeout=10).read().decode()[:300].replace("\n", " "))
    except Exception as e:
        print("  [db] raw expenses:", e)
    for proj in sorted({_project(), "demo-familyhub"}):
        for cg in ("items", "expenses", "tasks", "events"):
            try:
                body = json.dumps({"structuredQuery": {"from": [{"collectionId": cg, "allDescendants": True}], "limit": 50}}).encode()
                req = urllib.request.Request(f"http://localhost:{DB_PORT}/v1/projects/{proj}/databases/(default)/documents:runQuery", data=body, headers={"Content-Type": "application/json", **OWNER})
                docs = [r["document"]["name"].split("/documents/", 1)[1] for r in json.load(urllib.request.urlopen(req, timeout=10)) if "document" in r]
                print(f"  [db] {proj} any '{cg}': {len(docs)} {sorted({d.rsplit('/', 1)[0] for d in docs})}")
            except Exception as e:
                print(f"  [db] {proj} any '{cg}': {e}")
    out = adb("logcat", "-d", "-v", "brief")
    keep = [ln for ln in out.splitlines() if re.search(r"^[VDIWEF]/(Firestore|DemoStore|DemoActivity|RecordRepo\w*|GrpcCallProvider|ManagedChannel\w*)\b|PERMISSION_DENIED|UNAVAILABLE|[Cc]leartext", ln)]
    for ln in keep[-30:]:
        print("  [log]", ln[:220])


def crud(route, collection, fields, key, area, add_label="Add", ui_list=False):
    """UI create -> saved to the database -> (Finance only: appears in the live list and survives a cold restart).
    The demo harness feeds every module except Finance from static sample data, so for the others the saved
    document in the test database is the verified result."""
    def run(c):
        c.launch(route)
        before = len(c.db(collection))
        c.snap("list before")
        c.tap(add_label, exact=True)
        c.snap("add form")
        for label, value in fields:
            c.fill(label, value)
        c.tap("Save", exact=True, wait=3)
        c.snap("after save")
        end = time.time() + 8
        rows = []
        while time.time() < end and not rows:
            rows = [d for d in c.db(collection) if key in json.dumps(d)]
            time.sleep(1)
        if not rows:
            dump_db()
            raise Fail(f"'{key}' was not saved to the database ({before} -> {len(c.db(collection))} documents)", c.screen())
        c.step(f"record persisted in the test database, scope={rows[0]['_scope']} ({len(c.db(collection))} documents; fields: {sorted(k for k in rows[0] if not k.startswith('_'))[:10]})")
        if ui_list:
            c.expect(key)
            c.launch(route)
            c.expect(key)
            c.step("record retrieved after a cold restart")
            c.tap(key)
            c.snap("opened record")
    return run


def calendar_targets(c):
    """Regression: every day cell in the month grid is a tap target >= 44dp tall as drawn on this phone (was 33dp).
    The app renders compact phones (<420dp wide) at 0.92x on purpose (Theme.kt: touch targets stay >= 44dp), so a 48dp cell is ~44dp."""
    c.launch("calendar", store="none")
    s = c.screen()
    dens = int(re.findall(r"\d+", adb("shell", "wm", "density"))[-1])
    digits = [n for n in s.nodes if n["cls"] == "TextView" and re.fullmatch(r"\d{1,2}", n["text"])]
    days = []
    for t in digits:  # the tappable cell is the clickable View that contains the day number
        cx, cy = s.center(t)
        cell = [n for n in s.nodes if n["click"] and n["b"][0] <= cx <= n["b"][2] and n["b"][1] <= cy <= n["b"][3]]
        if cell:
            days.append({**cell[0], "text": t["text"]})
    if len(days) < 20:
        raise Fail(f"expected the month grid to expose >=20 tappable days, found {len(days)}", s)
    small = [(n["text"], round((n["b"][3] - n["b"][1]) * 160 / dens)) for n in days if (n["b"][3] - n["b"][1]) * 160 / dens < 43.5]
    if small:
        raise Fail(f"{len(small)} day cells shorter than 44dp: {small[:5]}", s)
    c.step(f"{len(days)} day cells, all >= 44dp tall as drawn")
    c.tap(days[10]["text"], exact=True)
    c.step("tapped a day; screen still alive")


def finance_edit_delete(c):
    """Finance: create -> edit the amount -> delete, each verified in the test database and in the live list
    (after a cold restart), so a change is only accepted once the server holds it."""
    key = "QA Taxi"
    def rows():
        return [d for d in c.db("expenses") if d.get("title") == key or key in str(d.get("notes", ""))]
    def wait_for(pred, what):
        end = time.time() + 10
        while time.time() < end:
            r = rows()
            if pred(r):
                return r
            time.sleep(1)
        dump_db(); raise Fail(f"{what} (database now: {[(d.get('title'), d.get('amountInr'), d.get('isDeleted')) for d in rows()]})", c.screen())
    c.launch("finance")
    c.tap("Add transaction", exact=True)
    c.fill("Amount", "200")
    c.tap_scrolling("Choose category (default: Other)", exact=False)
    c.fill("Search categories", "trans", first_edit_ok=True)
    c.tap("Transport", exact=True)
    c.fill("Description", key)
    c.tap("Save", exact=True, wait=3)
    r = wait_for(lambda r: any(float(d.get("amountInr") or 0) == 200 and d.get("category") == "Transport" for d in r), "new entry not saved with ₹200 and the searched category")
    c.step(f"created: {len(r)} document(s), amountInr=200, category=Transport")
    # Edit
    c.launch("finance"); c.expect(key); c.tap(key, exact=True, wait=2)
    c.tap_scrolling("Edit details"); c.snap("edit form")
    c.fill("Amount", "250", clear=True)
    c.tap("Save", exact=True, wait=3)
    wait_for(lambda r: len(r) == 1 and float(r[0].get("amountInr") or 0) == 250 and r[0].get("category") == "Transport", "edited amount ₹250 or unchanged category not in the database (or the edit made a duplicate)")
    c.step("edit persisted: amountInr=250, category unchanged, still one document")
    c.launch("finance"); c.expect("₹250"); c.step("edited amount shown after a cold restart")
    # Delete
    c.tap(key, exact=True, wait=2)
    c.tap_scrolling("Delete"); c.expect("Delete this entry?")
    b = c.wait_stable("Delete")  # W1: tap only once the dialog has stopped moving
    verdict, scr = press_delete(c)
    if verdict == "ignored":
        # W1 regression: the double confirmation is fixed, so one tap on the (single) confirm dialog must act.
        raise Fail(f"W1 regression: one tap on the confirm dialog's Delete (bounds {b}, settled) did nothing", scr)
    wait_for(lambda r: bool(r) and all(d.get("isDeleted") in (True, "true") for d in r), "deleted entry not soft-deleted in the database")
    c.step("delete persisted (removed or marked deleted)")
    c.launch("finance"); c.expect(key, present=False); c.step("deleted entry gone after a cold restart")


def finance_two_changes_one_sheet(c):
    """The transaction sheet stays open after a change, so a second and third change in it must also be saved.
    (Audit finding on Build 371: the stale-edit guard refused the person's own next change.)"""
    doc = "families/demo-family/expenses/qa-two-changes"
    now = int(time.time() * 1000)
    st = c.rest("PATCH", doc, {"type": "EXPENSE", "title": "QA Two Changes", "category": "Other", "amountInr": 88.0, "dateMillis": now,
                               "paymentMethod": "UPI", "memberName": "Demo User", "memberUid": UID, "isPaid": True, "isDeleted": False,
                               "familyId": FAMILY, "createdByUid": UID, "createdAt": now, "updatedAt": now})
    if st != 200:
        raise Fail(f"harness: could not create the entry (HTTP {st})")
    def wait_field(key, want, what):
        end = time.time() + 12
        row = {}
        while time.time() < end:
            row = next((d for d in c.db("expenses", "family") if d["_id"] == "qa-two-changes"), {})
            if str(row.get(key, False)).lower() == str(want).lower():
                c.step(what); return
            time.sleep(1)
        raise Fail(f"not saved: {what} ({key}={row.get(key)!r})", c.screen())
    open_entry(c, "QA Two Changes")
    c.tap_scrolling("More actions")
    c.tap_scrolling("Not an expense"); wait_field("notExpense", True, "first change saved")
    # The status line is at the top of the sheet; the button itself can be below the fold, so it is scrolled to.
    c.expect("Not counted", wait=8); c.step("the open sheet shows the saved change")
    c.tap_scrolling("Count it again"); wait_field("notExpense", False, "second change in the same sheet saved")
    c.tap_scrolling("Delete"); c.expect("Delete this entry?"); c.wait_stable("Delete")
    c.tap("Delete", exact=True, nth=-1, wait=1)
    wait_field("isDeleted", True, "delete after two changes in the same sheet saved")
    c.expect("Delete failed", present=False)


def finance_delete_refused(c):
    """W2 regression: when the server refuses a delete, the user sees why and can retry; nothing is removed silently.
    The QA rules (tools/android-qa/firestore.rules) refuse updates to an entry titled 'QA Locked'."""
    doc = "families/demo-family/expenses/qa-locked-w2"
    now = int(time.time() * 1000)
    st = c.rest("PATCH", doc, {"type": "EXPENSE", "title": "QA Locked", "category": "Other", "amountInr": 77.0, "dateMillis": now,
                               "paymentMethod": "UPI", "memberName": "Demo User", "memberUid": UID, "isPaid": True, "isDeleted": False,
                               "familyId": FAMILY, "createdByUid": UID, "createdAt": now, "updatedAt": now})
    if st != 200:
        raise Fail(f"harness: could not create the locked entry (HTTP {st})")
    refused = c.rest("PATCH", doc + "?updateMask.fieldPaths=isDeleted", {"isDeleted": True}, owner=False)
    if refused != 403:
        raise Fail(f"harness: QA rules not active (an update to the locked entry returned HTTP {refused}, expected 403)")
    c.step("locked entry created; the test database refuses updates to it (403)")
    open_entry(c, "QA Locked")
    c.tap_scrolling("Delete"); c.expect("Delete this entry?"); c.wait_stable("Delete")
    c.tap("Delete", exact=True, nth=-1, wait=1)
    s = c.expect("Delete failed", wait=12)
    c.expect("Retry"); c.snap("refusal shown")
    if not s.has("Could not delete"):
        raise Fail("refusal shown without the reason", s)
    rows = [d for d in c.db("expenses", "family") if d["_id"] == "qa-locked-w2"]
    if not rows or rows[0].get("isDeleted") not in (False, "false", None):
        raise Fail(f"entry changed although the delete was refused: {rows}")
    c.step("entry untouched in the database")
    c.rest("PATCH", doc + "?updateMask.fieldPaths=title", {"title": "QA Unlocked"})
    c.step("server now accepts the change (entry renamed by the test database admin)")
    c.tap("Retry", exact=True, wait=3)
    end = time.time() + 10
    while time.time() < end:
        rows = [d for d in c.db("expenses", "family") if d["_id"] == "qa-locked-w2"]
        if rows and rows[0].get("isDeleted") in (True, "true"):
            break
        time.sleep(1)
    else:
        raise Fail(f"Retry did not delete the entry: {rows}", c.screen())
    c.expect("Delete failed", present=False); c.step("Retry deleted it and the dialog closed")


def all_expenses(c):
    return c.db("expenses")


def sms_import_dedupe(c):
    """Bank SMS (DemoData.SAMPLE_SMS, made up) -> parsed -> added to Finance with the right amounts; importing the same
    messages again adds nothing (duplicate prevention)."""
    before_rows = all_expenses(c)
    before = len(before_rows)
    before_ids = {d["_id"] for d in before_rows}       # earlier scenarios leave their own documents (some with source keys)
    # Import needs a signed-in account: the synthetic demo user is signed into the local Auth emulator (no real account).
    if c.rest("PATCH", f"users/{UID}", {"activeFamilyId": FAMILY}) != 200:
        raise Fail("harness: could not seed the user's active family")
    c.launch("import", extra=AUTH); time.sleep(4)
    s = c.snap("import found")
    tab = [nd for nd in s.nodes if re.fullmatch(r"Transactions \(\d+\)", nd["text"] or "")]
    if not tab:
        raise Fail("no 'Transactions (N)' section after parsing the sample bank SMS", s)
    c.tap(tab[0]["text"], exact=True, wait=2)             # the screen opens on Bills & renewals
    s, hits = c.find_scrolling(r"Add \d+ to Finance")
    if not hits:
        raise Fail("no 'Add N to Finance' in the Transactions section after parsing the sample bank SMS", s)
    n = int(re.findall(r"\d+", hits[0]["text"])[0]); c.step(f"{tab[0]['text']}: parsed {n} transaction(s) from the sample SMS")
    time.sleep(1.5)                                       # let the scroll settle so the tap lands on the button
    c.tap(f"Add {n} to Finance", exact=True, wait=3)
    end = time.time() + 20
    while time.time() < end and len(all_expenses(c)) < before + n:
        time.sleep(1)
    rows = all_expenses(c)
    if len(rows) != before + n:
        for _ in range(6):                                # the result line is at the top of the list
            adb("shell", "input", "swipe", "540", "700", "540", "1900", "300"); time.sleep(0.5)
        s = c.screen()
        said = [nd["text"] for nd in s.nodes if re.search(r"\d+ added", nd["text"] or "")]
        log = [l for l in adb("logcat", "-d", "-v", "brief").splitlines()
               if re.search(r"DemoActivity|FirebaseAuth|Firestore.*(denied|PERMISSION|FAILED|rror)|Transaction", l)][-25:]
        print("    [logcat] " + "\n    [logcat] ".join(log), flush=True)
        for proj in (_project(), "demo-familyhub"):
            try:
                acc = json.load(urllib.request.urlopen(f"http://127.0.0.1:9099/emulator/v1/projects/{proj}/accounts", timeout=5))
                print(f"    [auth emulator {proj}] {[u.get('localId') for u in acc.get('userInfo', [])]}", flush=True)
            except Exception as e:
                print(f"    [auth emulator {proj}] {e}", flush=True)
        raise Fail(f"expected {n} new entries in the database, found {len(rows) - before}; the app said: {said or 'nothing'}"
                   f"; still offered: {s.has(f'Add {n} to Finance')}", s)
    amounts = {float(d.get("amountInr") or 0) for d in rows}
    for want in (450.0, 2199.0):
        if want not in amounts:
            raise Fail(f"imported amount ₹{want:g} missing from the database", c.screen())
    new = [d for d in rows if d["_id"] not in before_ids]
    new_keys = [d.get("sourceKey") for d in new]
    if len(new) != n or len(set(new_keys)) != n or not all(new_keys):
        raise Fail(f"the {n} different messages must be {n} different transactions: {len(new)} new documents, {len(set(new_keys))} distinct source keys")
    if not all(d["_id"].startswith("android_import_") for d in new):
        raise Fail(f"imported documents must carry the source-key based id: {[d['_id'] for d in new]}")
    total_new = round(sum(float(d.get("amountInr") or 0) for d in new), 2)
    # The 6 importable sample messages: 450 + 2,199 + 25,000 (credit) + 3,804 (card payment) + 120 + 1,840 = 33,413 in all.
    # The importer's "₹4,609 spent" headline counts only the spending (450 + 2,199 + 120 + 1,840).
    if abs(total_new - 33413.0) > 0.01:
        raise Fail(f"imported amounts add up to {total_new:g}, the 6 sample messages total 33413")
    by_type = {}
    for d in new:
        by_type[d.get("type")] = round(by_type.get(d.get("type"), 0) + float(d.get("amountInr") or 0), 2)
    ids_after_first = {d["_id"] for d in all_expenses(c)}
    c.step(f"{n} entries saved as {n} documents with distinct source keys and ids (android_import_*), amounts ₹450 and ₹2,199 present, total ₹33,413 ({by_type})")
    c.launch("import", extra=AUTH); time.sleep(4)
    s = c.snap("import again")
    def offered():
        sc, t = c.find_scrolling(r"Transactions \(\d+\)")
        if t:
            c.tap(t[0]["text"], exact=True, wait=2)
        sc, hits = c.find_scrolling(r"Add \d+ to Finance")
        return sc, (int(re.findall(r"\d+", hits[0]["text"])[0]) if hits else 0)
    # Give the screen time to learn what is already saved (it follows the live database), then look again.
    s, again = offered()
    for _ in range(4):
        if again == 0:
            break
        time.sleep(5); c.launch("import", extra=AUTH); time.sleep(4); s, again = offered()
    if again == 0:
        if not (s.has("already in Finance") or s.has("Everything found is already")):
            c.warn("re-import offered nothing new but did not say the messages are already in Finance")
        c.step("re-import: nothing offered again")
    else:
        # The screen still lists them. The requirement is that importing them again adds nothing: press Add and check
        # the database. A visible warning records that the list did not hide what was already saved.
        c.warn(f"re-import: the screen still offered {again} already-imported entries after settling (the database check follows)")
        c.tap(f"Add {again} to Finance", exact=True, wait=4)
        time.sleep(6)
    if len(all_expenses(c)) != before + n:
        raise Fail(f"duplicates created on re-import: {len(all_expenses(c)) - before} entries, expected {n}", c.screen())
    keys = [d.get("sourceKey") for d in all_expenses(c) if d.get("sourceKey")]
    if len(keys) != len(set(keys)):
        raise Fail("two documents share one source key after re-import", c.screen())
    final = all_expenses(c)
    if {d["_id"] for d in final} != ids_after_first:
        raise Fail("the set of stored documents changed after re-import")
    new_final = [d for d in final if d["_id"] not in before_ids]
    if abs(sum(float(d.get("amountInr") or 0) for d in new_final) - total_new) > 0.01:
        raise Fail(f"financial total of the imported entries changed after re-import: {total_new:g}")
    c.step(f"re-import added nothing: {n} entries, each source key once, total unchanged (duplicates prevented)")


def finance_private_isolation(c):
    """Personal vs Family: an 'Only me' entry is stored privately (users/<uid>/expenses), never in the family path,
    and appears only in the Personal view."""
    key = "QA Private Chai"
    c.launch("finance"); c.space(True)
    c.tap("Add transaction", exact=True)
    c.fill("Amount", "60"); c.fill("Description", key)
    c.tap_scrolling("Only me", wait=1)
    c.tap("Save", exact=True, wait=3)
    end = time.time() + 10
    while time.time() < end and not [d for d in c.db("expenses") if d.get("title") == key]:
        time.sleep(1)
    rows = [d for d in c.db("expenses") if d.get("title") == key]
    if not rows:
        raise Fail("private entry not saved", c.screen())
    scopes = sorted({d["_scope"] for d in rows})
    if scopes != ["private"]:
        raise Fail(f"'Only me' entry stored in {scopes}, expected only the private path")
    c.step("stored only under users/demo-user/expenses")
    c.launch("finance")
    if c.screen().has("Family (shared)"):
        c.tap("Family (shared)", exact=True, wait=2)
    c.expect(key, present=False); c.step("not visible in Family (shared)")
    c.tap("Personal", exact=True, wait=2)
    # The dashboard lists only the latest few; the full list is the Transactions screen, which opens in the view just
    # saved (Personal).
    c.launch("transactions"); time.sleep(3)
    s, hits = c.find_scrolling(re.escape(key), swipes=15)
    if len(hits) != 1:
        raise Fail(f"'{key}' listed {len(hits)} times in Personal (expected once)", s)
    c.step("visible in Personal (once)")


def private_recently_deleted(c):
    """An 'Only me' entry that is deleted waits in Recently deleted, comes back exactly as it was, and can be removed for good.
    A section moves the entry to the private bin; Finance keeps it and marks it."""
    now = int(time.time() * 1000)
    common = {"isDeleted": False, "createdByUid": UID, "createdAt": now, "updatedAt": now, "dateMillis": now, "visibility": "Only me", "memberName": "Demo User"}
    entries = {("items", "qa_bin_soup"): {"type": "food", "title": "QA Bin Soup", "meal": "Lunch", "kcal": 210.0, "notes": "with salt", **common},
               ("expenses", "qa_bin_tea"): {"type": "EXPENSE", "title": "QA Bin Tea", "category": "Other", "amountInr": 35.5, "paymentMethod": "UPI", "isPaid": True, "memberUid": UID, **common}}
    stored = lambda col, i: next((d for d in c.db(col, "private", strict=True) if d["_id"] == i), None)
    waiting = lambda: [d["_id"] for d in c.db_path(f"users/{UID}/deleted")]

    def near(row, label):
        """Tap the button on the same row as this title."""
        s, hits = c.find_scrolling(re.escape(row), swipes=15)
        if not hits:
            raise Fail(f"'{row}' is not in Recently deleted", s)
        time.sleep(1); s = c.screen()
        y = s.center(next(n for n in s.nodes if n["text"] == row))[1]
        if y > 1900:                # at the lower edge its buttons are not on the screen yet
            adb("shell", "input", "swipe", "540", "1800", "540", "1100", "500"); time.sleep(1.5); s = c.screen()
            y = s.center(next(n for n in s.nodes if n["text"] == row))[1]
        buttons = [n for n in s.nodes if (n["text"] == label or n["desc"] == label) and abs(s.center(n)[1] - y) < 90]
        if not buttons:
            raise Fail(f"no '{label}' beside '{row}'", s)
        x, y = s.center(buttons[0]); adb("shell", "input", "tap", str(x), str(y)); time.sleep(3)

    def delete(col, title):
        if col == "expenses":
            c.launch("finance", extra=AUTH); c.space(False)
            c.tap_scrolling(title, swipes=15, wait=2)
        else:
            c.launch("food", extra=AUTH + LIVE_MODULES)
            if len([d for d in c.db("items") if d.get("type") == "food" and d.get("isDeleted") not in (True, "true")]) != 1:
                raise Fail("harness: another food entry is in the test database")
            c.expect(title, wait=10)
        c.tap_scrolling("Delete"); c.expect("Delete this entry?", wait=5); c.wait_stable("Delete"); c.snap("delete question")
        c.tap("Delete", exact=True, nth=-1, wait=3)

    try:
        for (col, i), fields in entries.items():
            if c.rest("PATCH", f"users/{UID}/{col}/{i}", fields) != 200:
                raise Fail("harness: could not seed the entry")
        for (col, i), fields in [e for e in entries.items() if e[0][0] == "items"]:
            before, title = stored(col, i), fields["title"]
            delete(col, title)
            wait_until(lambda: stored(col, i) is None and waiting() == [f"{col}__{i}"], 20, f"{title}: not moved to the private bin (waiting: {waiting()})", c)
            c.step(f"{title}: gone from its section, one private copy waits")
            c.launch("data_tools", extra=AUTH); near(title, "Restore")
            wait_until(lambda: stored(col, i) == before and not waiting(), 20, f"{title}: did not come back exactly as it was: {stored(col, i)} instead of {before}", c)
            c.step(f"{title}: restored exactly as it was, nothing left waiting")
        # The Finance page keeps the entry and marks it; it is listed and restored on the same page.
        delete("expenses", "QA Bin Tea")
        wait_until(lambda: (stored("expenses", "qa_bin_tea") or {}).get("isDeleted") in (True, "true") and not waiting(), 20, "the Finance page did not mark the entry deleted", c)
        if abs(int(float(stored("expenses", "qa_bin_tea").get("deletedAt") or 0)) - int(time.time() * 1000)) > 3600_000:
            raise Fail("the Finance page stored no moment of deletion")
        c.launch("data_tools", extra=AUTH); near("QA Bin Tea", "Restore")
        wait_until(lambda: (stored("expenses", "qa_bin_tea") or {}).get("isDeleted") in (False, "false"), 20, "an entry deleted on the Finance page did not come back", c)
        c.step("QA Bin Tea: deleted on the Finance page and restored")
        delete("items", "QA Bin Soup")
        wait_until(lambda: waiting() == ["items__qa_bin_soup"], 20, "the second delete did not reach the bin", c)
        c.launch("data_tools", extra=AUTH); near("QA Bin Soup", "Delete for good"); c.expect("Delete for good?", wait=5)
        c.tap("Delete for good", exact=True, nth=-1, wait=3)
        wait_until(lambda: not waiting() and stored("items", "qa_bin_soup") is None, 20, "delete for good left something behind", c)
        c.step("deleted for good: nothing left in the section or the bin")
    finally:
        for col, i in entries:
            c.rest("DELETE", f"users/{UID}/{col}/{i}"); c.rest("DELETE", f"users/{UID}/deleted/{col}__{i}")


def family_handover(c):
    """The owner gives the family to another member: refused for someone still waiting, done after the typed word, in the test database."""
    fam, cards = f"families/{FAMILY}", f"families/{FAMILY}/members"
    card = lambda uid, **more: {"uid": uid, "familyId": FAMILY, "name": uid.title(), "role": "ADULT", "status": "ACTIVE", "isAdmin": False, **more}
    member = lambda uid: next((d for d in c.db_path(cards) if d["_id"] == uid), {})
    owner = lambda: next((d for d in c.db_path("families") if d["_id"] == FAMILY), {}).get("ownerUid")

    def ask(name):
        c.launch("family_tab", extra=AUTH)
        c.tap_scrolling(f"Options for {name}", wait=2); c.tap("Make family owner…", exact=True, wait=2)
        c.expect(f"Make {name} the family owner?", wait=5)

    try:
        for path, fields in ((fam, {"id": FAMILY, "name": "Demo Family", "ownerUid": UID}), (f"{cards}/{UID}", card(UID, role="OWNER")),
                             (f"{cards}/asha", card("asha", canEditFinance=False)), (f"{cards}/ravi", card("ravi", status="PENDING_APPROVAL"))):
            if c.rest("PATCH", path, fields) != 200:
                raise Fail("harness: could not seed the family")
        ask("Asha"); c.tap("Make owner", exact=True, wait=3)
        if owner() != UID:
            raise Fail("the family was handed over without the typed word")
        c.step("nothing happens without the typed word")
        ask("Ravi"); c.fill("Type HAND OVER", "HAND OVER"); c.tap("Make owner", exact=True, wait=4)
        if owner() != UID or member("ravi").get("role") != "ADULT" or member(UID).get("role") != "OWNER":
            raise Fail("handed over to someone who still waits for approval")
        c.step("refused for a member whose stored card still waits for approval")
        ask("Asha"); c.fill("Type HAND OVER", "hand over"); c.snap("hand over question"); c.tap("Make owner", exact=True, wait=2)
        wait_until(lambda: owner() == "asha", 20, "the family was not handed over", c)
        me, asha = member(UID), member("asha")
        if me.get("role") != "ADULT" or me.get("isAdmin") not in (True, "true") or asha.get("role") != "OWNER" or asha.get("canEditFinance") not in (True, "true"):
            raise Fail(f"the member cards are wrong after the hand-over: {me} {asha}")
        c.step("handed over: Asha owns the family, the former owner is a manager")
    finally:
        for uid in (UID, "asha", "ravi"):
            c.rest("DELETE", f"{cards}/{uid}")
        c.rest("DELETE", fam)


def finance_view_only(c):
    """Permissions: view-only Family Finance cannot be changed; saving a Personal entry is allowed."""
    # DemoStore populates both scopes when launched against an empty emulator database. A cold
    # standalone run must not count those sample writes as a restricted member's mutation.
    anchor_id = "qa-finance-view-only-anchor"
    anchor_title = "QA Finance permission fixture anchor"
    seed_expense(c, anchor_id, anchor_title)
    def snapshot(scope):
        return {d["_id"]: d for d in c.db("expenses", scope, strict=True)}
    family_before = snapshot("family")
    if family_before.get(anchor_id, {}).get("title") != anchor_title:
        raise Fail("harness: Finance permission fixture seed is missing")
    private_before = snapshot("private")
    key = f"QA Should Not Save {time.time_ns()}"
    c.launch("limited:finance"); c.space(True)
    s = c.snap("view-only finance")
    attempted = False
    if s.find("Add transaction", True):
        c.tap("Add transaction", exact=True, wait=2)
        s = c.snap("after tapping add")
        if s.has("Save") and not s.has("view-only"):
            c.fill("Amount", "11"); c.fill("Description", key)
            c.tap("Save", exact=True, wait=3)
            attempted = True
    if attempted:
        wait_until(lambda: any(d.get("title") == key for d in snapshot("private").values())
                   or snapshot("family") != family_before,
                   15, "view-only add did not reach Personal or Family Finance", c)
    family_after = snapshot("family")
    if anchor_id not in family_after:
        raise Fail("harness: Finance permission fixture seed disappeared", c.screen())
    if any(d.get("title") == key for d in family_after.values()) or family_after != family_before:
        raise Fail("a view-only member changed FAMILY Finance from the Family view (production rules would refuse it; "
                   "the app must not offer it)", c.screen())
    private_after = snapshot("private")
    added = [d for ident, d in private_after.items() if ident not in private_before and d.get("title") == key]
    if attempted and len(added) != 1:
        raise Fail("view-only add must save exactly one Personal entry, not zero or duplicates", c.screen())
    if not attempted and added:
        raise Fail("unexpected Personal entry without a save action", c.screen())
    c.step("no change reached Family Finance as a view-only member" + ("; one Personal entry saved (own space, allowed)" if attempted else ""))

def w3_row_icon_touch(c):
    """W3 measurement: the module row Delete icon is declared 36 dp. Measure its *effective* touch area on the device:
    tap its centre, then points 4 dp and 6 dp outside its drawn edge (inside the 48 dp minimum). Records evidence;
    a confirmed undersized target is a WARNING here until the UI is fixed, then this becomes a regression check."""
    c.launch("reminders", store="none")
    s = c.screen()
    dens = int(re.findall(r"\d+", adb("shell", "wm", "density"))[-1]); dp = dens / 160
    icons = [n for n in s.nodes if n["desc"] == "Delete"]
    if not icons:
        raise Fail("no row Delete icon on the Reminders list", s)
    n = icons[0]; (x1, y1, x2, y2) = n["b"]
    wd, hd = (x2 - x1) / dp, (y2 - y1) / dp
    c.step(f"Delete icon drawn {wd:.0f} x {hd:.0f} dp at {n['b']} (density {dens})")
    cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
    def probe(x, y, name):
        adb("shell", "input", "tap", str(int(x)), str(int(y))); time.sleep(1.5)
        sc = c.screen()
        hit = "delete" if sc.has("Delete this entry?") else ("other" if not sc.find("Delete", True) or sc.has("Save") else "nothing")
        c.step(f"tap {name}: {hit}")
        if hit != "nothing":
            adb("shell", "input", "keyevent", "KEYCODE_BACK"); time.sleep(1)
            if not c.screen().find("Delete", True):
                c.launch("reminders", store="none")
        return hit
    if probe(cx, cy, "centre") != "delete":
        raise Fail("tapping the centre of the Delete icon did not ask to delete", c.screen())
    res = {}
    for off in (4, 6):
        res[f"{off}dp above"] = probe(cx, y1 - off * dp, f"{off} dp above the drawn edge")
        res[f"{off}dp left"] = probe(x1 - off * dp, cy, f"{off} dp left of the drawn edge")
    misses = [k for k, v in res.items() if v != "delete"]
    if min(wd, hd) < 44 and misses:
        c.warn(f"W3 confirmed: Delete icon drawn {wd:.0f}x{hd:.0f} dp and taps {', '.join(misses)} (inside the 48 dp minimum) "
               f"do not reach it ({res})")
    else:
        c.step(f"effective touch area covers the probes ({res})")


def chat_send(c):
    """Chat: typing a message and pressing Send shows it in the thread, last, and empties the box.
    Demo chats are in memory (no account), so persistence and delivery to another phone are owner-device checks."""
    c.launch("chat:dm_asha_demo-user", store="none"); time.sleep(2)
    s = c.screen()
    box = [n for n in s.nodes if n["cls"] == "EditText"]
    if not box:
        raise Fail("no message box in the chat", s)
    x, y = s.center(box[-1]); adb("shell", "input", "tap", str(x), str(y)); time.sleep(0.8)
    adb("shell", "input", "text", "QA%shello%sfrom%sthe%semulator"); time.sleep(0.8)
    c.tap("Send", exact=True, wait=2)
    s = c.expect("QA hello from the emulator", wait=5)
    msgs = [n for n in s.nodes if n["text"] == "QA hello from the emulator" and n["cls"] == "TextView"]
    if not msgs:
        raise Fail("sent text is only in the box, not in the thread", s)
    others = [n for n in s.nodes if n["cls"] == "TextView" and n["b"][1] > msgs[-1]["b"][3] + 20 and n["text"] and n["b"][1] < box[-1]["b"][1] - 20]
    # Status lines are not messages: the demo's "<name> is typing…", the "Sent" receipt and the box hint "Message".
    others = [o for o in others if not re.fullmatch(r".* is typing…?|Sent|Delivered|Seen|Read|Message", o["text"])]
    if [o for o in others if len(o["text"]) > 12]:
        c.warn(f"sent message is not the last in the thread (below it: {[o['text'][:30] for o in others][:3]})")
    if [n for n in c.screen().nodes if n["cls"] == "EditText" and "QA hello" in n["text"]]:
        raise Fail("message box was not cleared after sending", c.screen())
    c.step("message shown in the thread, box cleared")


# ---- Finance delete: shared helpers -------------------------------------------------------------------------

def seed_expense(c, doc_id, title, amount=55.0):
    now = int(time.time() * 1000)
    st = c.rest("PATCH", f"families/{FAMILY}/expenses/{doc_id}",
                {"type": "EXPENSE", "title": title, "category": "Other", "amountInr": float(amount), "dateMillis": now,
                 "paymentMethod": "UPI", "memberName": "Demo User", "memberUid": UID, "isPaid": True, "isDeleted": False,
                 "familyId": FAMILY, "createdByUid": UID, "createdAt": now, "updatedAt": now})
    if st != 200:
        raise Fail(f"harness: could not seed '{title}' (HTTP {st})")


def doc_state(c, doc_id):
    rows = [d for d in c.db("expenses", "family") if d["_id"] == doc_id]
    return rows[0] if rows else None


def server_deleted(c, doc_id):
    d = doc_state(c, doc_id)
    return bool(d) and d.get("isDeleted") in (True, "true")


def wait_until(fn, seconds, what, c=None):
    end = time.time() + seconds
    while time.time() < end:
        if fn():
            return
        time.sleep(1)
    raise Fail(what, c.screen() if c else None)


def open_entry(c, title, family=True):
    """Open one Finance entry's detail sheet whatever the order of other entries, the time of day or the time zone.
    Finance home's Latest shows only the five newest entries, and entries made through the app's form are dated at
    local noon, so an entry seeded at "now" can be below the fold or outside Latest altogether (before 12:00 it is
    older than a noon entry made earlier in the run; seen 17 Dec 2026, run 49994365263). The Transactions list holds
    every entry of the month; searching its exact title leaves only that entry. The space is chosen on Finance home
    first because Transactions opens in the saved space."""
    c.launch("finance"); c.space(family)
    c.launch("transactions")
    s = c.screen()
    fields = [n for n in s.nodes if n["cls"] == "EditText"]
    if not fields:
        raise Fail("harness: no search field on the Transactions list", s)
    x, y = s.center(fields[0]); adb("shell", "input", "tap", str(x), str(y)); time.sleep(0.8)
    adb("shell", "input", "text", title.replace(" ", "%s")); time.sleep(1.5)
    c.step(f"searched the Transactions list for '{title}'")
    # Tap the list row, never the search field that now holds the same text; keep the keyboard closed so a scroll
    # swipe cannot type into the field (gesture typing).
    for _ in range(7):
        if c.keyboard_up():
            adb("shell", "input", "keyevent", "KEYCODE_BACK"); time.sleep(0.8)
        s = c.screen()
        rows = [n for n in s.nodes if n["text"] == title and n["cls"] != "EditText"]
        if rows:
            x, y = s.center(rows[0]); adb("shell", "input", "tap", str(x), str(y)); time.sleep(2)
            c.step(f"tapped the '{title}' row"); return
        w, h = s.size if hasattr(s, "size") else (1080, 2400)
        adb("shell", "input", "swipe", str(w // 2), str(int(h * 0.8)), str(w // 2), str(int(h * 0.4)), "400"); time.sleep(0.8)
    raise Fail(f"'{title}' is not in the searched Transactions list", c.screen())


def open_delete_dialog(c, title):
    c.launch("finance"); c.space(True)
    try:
        c.tap_scrolling(title, wait=2)
    except Fail:
        # Not among the five newest on Finance home (ordering, time of day): open it from the full list instead.
        open_entry(c, title)
    c.tap_scrolling("Delete"); c.expect("Delete this entry?"); c.wait_stable("Delete")


def press_delete(c):
    """One tap on the dialog's Delete, then classify what the app did (never retried here):
    'accepted' = the app reacted (Deleting…, Waiting to sync, Delete failed, or the sheet closed);
    'ignored'  = the dialog is exactly as before (the tap did nothing)."""
    c.tap("Delete", exact=True, nth=-1, wait=1.2)
    s = c.screen()
    if s.has("Deleting…") or s.has("Waiting to sync") or s.has("Delete failed") or not s.has("Delete this entry?"):
        return "accepted", s
    return "ignored", s


# ---- Finance delete: network states (delayed acknowledgement, offline, rejection after the 8 s timeout) --------

def delete_ack_delayed(c):
    """The server receives the delete but its answer is held back. The app must say 'Waiting to sync' (not 'deleted'),
    offer no second Delete, and finish cleanly (one document, soft-deleted) once the answer arrives."""
    seed_expense(c, "qa-del-delay", "QA Delay Entry")
    open_delete_dialog(c, "QA Delay Entry")
    c.net("stall_ack")
    verdict, s = press_delete(c)
    if verdict != "accepted":
        raise Fail("W1: the Delete tap was ignored (dialog unchanged) before any network effect", s)
    # Unanswered: the dialog must stay and say so ("Deleting…" first, "Waiting to sync" after 8 s; a slow UI dump can
    # miss the first). A closed dialog here would claim a deletion the server never confirmed.
    wait_until(lambda: (lambda x: x.has("Deleting…") or x.has("Waiting to sync"))(c.screen()), 5,
               "the dialog closed (or showed no progress) although the server had not answered", c)
    c.expect("Waiting to sync", wait=14)
    s = c.snap("pending state")
    if s.has("Cancel") or s.has("Retry"):
        raise Fail("second delete offered while the first is still unconfirmed (duplicate retry possible)", s)
    if not s.has("Close"):
        raise Fail("pending state has no way to close the dialog", s)
    end = time.time() + 10
    while time.time() < end and not server_deleted(c, "qa-del-delay"):
        time.sleep(1)
    if server_deleted(c, "qa-del-delay"):
        c.step("pending: the server already holds the change, the app has not been told yet and does not claim success")
    else:
        # Firestore opens its write stream on the first write; if that handshake fell inside the stall, the write is
        # still queued on the phone. Same requirement for the app (pending, no success claimed); checked the same way.
        c.step("pending: the write is still queued on the phone (its connection opened during the stall); no success claimed")
    c.net("forward")
    wait_until(lambda: not c.screen().has("Waiting to sync"), 20, "app stayed in 'Waiting to sync' after the answer arrived", c)
    s = c.screen()
    if s.has("Delete failed"):
        raise Fail("a delete the server accepted was reported as failed", s)
    c.step("answer arrived: pending state cleared without an error")
    c.launch("finance"); time.sleep(2)
    if c.screen().has("QA Delay Entry"):
        raise Fail("deleted entry still listed after a cold restart", c.screen())
    n = len([d for d in c.db("expenses", "family") if d.get("title") == "QA Delay Entry"])
    if n != 1:
        raise Fail(f"expected exactly one document for the entry, found {n}")
    c.step("gone from the list after a restart; exactly one document, soft-deleted")


def delete_offline_recovery(c):
    """Delete while offline: pending (never 'deleted'), nothing reaches the server, survives an app restart, and completes
    exactly once when the network returns."""
    seed_expense(c, "qa-del-off", "QA Offline Delete")
    open_delete_dialog(c, "QA Offline Delete")
    c.net("down")
    verdict, s = press_delete(c)
    if verdict != "accepted":
        raise Fail("W1: the Delete tap was ignored while offline", s)
    c.expect("Waiting to sync", wait=15)
    if server_deleted(c, "qa-del-off"):
        raise Fail("server shows the entry deleted although the phone was offline (test setup wrong)")
    c.step("offline: app says 'Waiting to sync'; the server still holds the entry as live")
    c.launch("finance")                       # app restart while still offline (pending change must survive)
    time.sleep(3)
    if server_deleted(c, "qa-del-off"):
        raise Fail("server deleted the entry although the network is down")
    c.step("restarted offline; server unchanged")
    c.net("forward")
    c.launch("finance")                       # restart so the app reconnects at once
    wait_until(lambda: server_deleted(c, "qa-del-off"), 40,
               "the pending delete never reached the server after the network returned (change lost)", c)
    rows = [d for d in c.db("expenses", "family") if d.get("title") == "QA Offline Delete"]
    if len(rows) != 1:
        raise Fail(f"expected one document, found {len(rows)} (duplicate or lost)")
    time.sleep(2)
    if c.screen().has("QA Offline Delete"):
        raise Fail("entry still listed after the delete completed", c.screen())
    c.step("after reconnect the delete reached the server exactly once and the entry is gone")


def edit_survives_restart_offline(c):
    """An edit saved while nothing reaches the server must be on the phone before the app is closed, and arrive once afterwards."""
    seed_expense(c, "qa-edit-off", "QA Offline Edit")
    open_entry(c, "QA Offline Edit")
    c.tap_scrolling("Edit details")
    c.fill("Amount", "77", clear=True)
    c.net("down")
    c.tap("Save", exact=True, wait=7)         # the app waits 4 s for the server, then keeps the change on the phone
    amount = lambda: next((float(d.get("amountInr") or 0) for d in c.db("expenses", "family") if d["_id"] == "qa-edit-off"), None)
    if amount() == 77:
        raise Fail("server has the edit although the network is down (test setup wrong)")
    c.launch("finance"); time.sleep(3)        # app restart while still offline
    c.net("forward")
    c.launch("finance")
    wait_until(lambda: amount() == 77, 40, "the offline edit never reached the server after a restart (change lost)", c)
    rows = [d for d in c.db("expenses", "family") if d.get("title") == "QA Offline Edit"]
    if len(rows) != 1:
        raise Fail(f"expected one document, found {len(rows)}")
    c.step("the edit survived the restart and reached the server once")


def delete_rejected_after_timeout(c):
    """The server refuses a delete, but only after the app has already been waiting past its 8 s timeout. The refusal must
    still reach the user (dialog with reason + Retry; or a notice if the sheet was closed) and nothing is removed."""
    # Variant A: dialog still open
    seed_expense(c, "qa-lock-a", "QA Locked A", 31)
    refused = c.rest("PATCH", f"families/{FAMILY}/expenses/qa-lock-a?updateMask.fieldPaths=isDeleted", {"isDeleted": True}, owner=False)
    if refused != 403:
        raise Fail(f"harness: QA rules not active (HTTP {refused}, expected 403)")
    open_delete_dialog(c, "QA Locked A")
    c.net("stall_ack")
    verdict, s = press_delete(c)
    if verdict != "accepted":
        raise Fail("W1: the Delete tap was ignored", s)
    c.expect("Waiting to sync", wait=14)
    c.net("forward")
    s = c.expect("Delete failed", wait=20)
    if not s.has("Could not delete") or not s.has("Retry"):
        raise Fail("late refusal shown without the reason or without Retry", s)
    if server_deleted(c, "qa-lock-a"):
        raise Fail("entry deleted although the server refused it")
    c.step("late refusal after the timeout: reason + Retry shown; server entry untouched")
    c.tap("Cancel", exact=True, wait=1)
    # Variant B: user closed the pending dialog before the refusal arrives
    seed_expense(c, "qa-lock-b", "QA Locked B", 32)
    open_delete_dialog(c, "QA Locked B")
    c.net("stall_ack")
    verdict, s = press_delete(c)
    if verdict != "accepted":
        raise Fail("W1: the Delete tap was ignored (variant B)", s)
    c.expect("Waiting to sync", wait=14)
    c.tap("Close", exact=True, wait=1.5)
    c.net("forward")
    s = c.expect("Delete not completed", wait=35)
    if not s.has("QA Locked B") or not s.has("not deleted"):
        raise Fail("late refusal notice did not name the undeleted entry", s)
    c.step("closed sheet: durable refusal notice identifies the entry")
    c.tap("OK", exact=True, wait=1.5)
    c.expect("QA Locked B", wait=10)
    locked_b = next((d for d in c.db("expenses", "family", strict=True) if d["_id"] == "qa-lock-b"), None)
    if not locked_b or locked_b.get("isDeleted") in (True, "true"):
        raise Fail("entry was removed on the server after its delete was refused (variant B)", c.screen())
    c.step("the refused entry is back in the list; server entry remains undeleted")


def delete_rejected_after_restart(c):
    """The server's refusal arrives only after the app PROCESS was killed and restarted. The pending delete must be
    recoverable and the refusal must reach the user as a persistent dialog from the next start (not a toast, not the
    original screen's coroutine), exactly once, with the entry back and the server untouched."""
    seed_expense(c, "qa-lock-r", "QA Locked Restart", 33)
    if c.rest("PATCH", f"families/{FAMILY}/expenses/qa-lock-r?updateMask.fieldPaths=isDeleted", {"isDeleted": True}, owner=False) != 403:
        raise Fail("harness: QA rules not active (expected 403)")
    open_delete_dialog(c, "QA Locked Restart")
    c.net("stall_ack")
    verdict, s = press_delete(c)
    if verdict != "accepted":
        raise Fail("W1: the Delete tap was ignored", s)
    c.expect("Waiting to sync", wait=14)
    adb("shell", "am", "force-stop", PKG)               # process killed while the delete is unanswered
    c.step("process killed while the delete was pending (server answer never delivered)")
    c.net("forward")
    c.launch("finance")                                  # restart: Firestore resends, the server refuses, the marker is reconciled
    s = c.expect("Delete not completed", wait=45)
    if not s.has("QA Locked Restart") or not s.has("not deleted"):
        raise Fail("the refusal notice does not say which entry was not deleted", s)
    c.step("after restart: persistent 'Delete not completed' dialog names the entry")
    if server_deleted(c, "qa-lock-r"):
        raise Fail("entry deleted on the server although it refused the change")
    c.launch("finance")                                  # restart again before acknowledging: notice must survive
    s = c.expect("Delete not completed", wait=30)
    if not s.has("QA Locked Restart"):
        raise Fail("unacknowledged refusal was lost or changed after another restart", s)
    c.tap("OK", exact=True, wait=1.5)
    s, hits = c.find_scrolling(r"QA Locked Restart")
    if len(hits) != 1:
        raise Fail(f"the refused entry is listed {len(hits)} times after the notice (expected once)", s)
    c.step("acknowledged; the entry is back in the list and the server copy is untouched")
    c.launch("finance"); time.sleep(8)
    if c.screen().has("Delete not completed"):
        raise Fail("the same refusal was announced again on a later start (marker not cleared)", c.screen())
    c.step("a further restart does not repeat the notice")


def w1_delete_tap_probe(c):
    """W1 investigation, no concealment: five fresh dialogs, ONE tap each on a settled dialog, no retries.
    Classifies every tap as accepted or ignored and reports the counts. All ignored = FAIL; some ignored = WARNING."""
    results = []
    for i in range(5):
        seed_expense(c, f"qa-w1-{i}", f"QA W1 Probe {i}")
        open_delete_dialog(c, f"QA W1 Probe {i}")
        b = c.wait_stable("Delete")
        verdict, s = press_delete(c)
        results.append(verdict)
        c.step(f"probe {i + 1}/5: {verdict} (Delete button bounds {b})")
        if verdict == "ignored":
            print("    [ignored tap, screen] " + " | ".join(n["text"] for n in s.nodes if n["text"])[:300], flush=True)
    n_ign = results.count("ignored")
    c.step(f"W1 result: {5 - n_ign} accepted, {n_ign} ignored of 5")
    if n_ign == 5:
        raise Fail("W1 confirmed: the Delete button ignored every tap (5/5)")
    if n_ign:
        raise Fail(f"W1 regression: {n_ign} of 5 single taps on a settled Delete dialog were ignored (never retried)")


def offline_recovery(c):
    """Offline add: the specific transaction must end up (a) in the database exactly once after the network returns, even
    across an app restart, or (b) be explicitly reported as not saved. Generic 'offline' wording is not evidence."""
    key = "QA Offline Tea"
    c.launch("finance"); c.space(True); time.sleep(2)   # Family view (saved choice); loads the live list, then the network drops
    c.net("down")
    c.tap("Add transaction", exact=True)
    c.fill("Amount", "99"); c.fill("Description", key)
    c.tap("Save", exact=True, wait=4)
    s = c.snap("after offline save")
    not_saved = [n["text"] for n in s.nodes if re.search(r"not saved|could not save|couldn.t save|failed to save|save failed", n["text"], re.I)]
    if [d for d in c.db("expenses") if d.get("title") == key]:
        raise Fail("the entry reached the server while the network was down (test setup wrong)")
    c.step(f"offline save: not on the server; explicit not-saved message: {not_saved or 'none'}; entry visible in the list: {s.has(key)}")
    c.launch("finance")                           # app restart while still offline
    time.sleep(3)
    c.step("restarted while offline")
    c.net("forward")
    c.launch("finance")
    end = time.time() + 45; rows = []
    while time.time() < end:
        rows = [d for d in c.db("expenses") if d.get("title") == key]
        if rows:
            break
        time.sleep(1)
    time.sleep(4)
    rows = [d for d in c.db("expenses") if d.get("title") == key]
    if len(rows) > 1:
        raise Fail(f"duplicated on recovery: {len(rows)} copies of '{key}'", c.screen())
    if len(rows) == 1:
        r = rows[0]
        problems = []
        try:
            if abs(float(r.get("amountInr")) - 99.0) > 0.001: problems.append(f"amount {r.get('amountInr')} != 99")
        except (TypeError, ValueError):
            problems.append(f"amount unreadable: {r.get('amountInr')!r}")
        if UID not in (r.get("createdByUid"), r.get("memberUid")): problems.append(f"identity wrong: createdByUid={r.get('createdByUid')} memberUid={r.get('memberUid')}")
        if r["_scope"] != "family": problems.append(f"storage scope {r['_scope']} (saved from the family form)")
        if r.get("isDeleted") in (True, "true"): problems.append("saved as deleted")
        if len([d for d in c.db("expenses") if d["_id"] == r["_id"]]) != 1: problems.append("same document in more than one scope")
        if problems:
            raise Fail("recovered entry is wrong: " + "; ".join(problems), c.screen())
        # the visible truth after reconnection AND after another restart (the database alone is not enough)
        shown = []
        for phase in ("after reconnection", "after restart"):
            c.launch("finance"); time.sleep(4)
            s, shown = c.find_scrolling(re.escape(key))
            if len(shown) != 1:
                raise Fail(f"'{key}' is listed {len(shown)} times {phase} (expected exactly once)", s)
            if not any(re.search(r"₹\s?99(\.00)?$", n["text"] or "") for n in s.nodes):
                raise Fail(f"the amount 99 is not shown for '{key}' {phase}", s)
        c.step(f"recovered: one document (amountInr=99, uid={UID}, scope=family, not deleted) and exactly one visible row with the amount, after reconnection and after a restart")
        return
    if not_saved:
        c.step(f"never reached the database, and the app had told the user so: {not_saved[0][:80]}")
        return
    raise Fail(f"'{key}' was lost: not in the database after the network returned and the app never said it was not saved", c.screen())


LIVE_CHAT = ("--es", "live_chat", "1")
AUTH = ("--es", "auth", "emulator")   # debug-only: sign the synthetic demo user into the Auth emulator


def chat_live(c):
    """Chat against the REAL chat code and the test database (not the in-memory demo): a message from another person is
    delivered and listed; a message I send is stored with my identity, shown once, survives a restart; a new message from
    someone else appears live; and a direct chat between two OTHER people is never listed for me."""
    now = int(time.time() * 1000)
    def put(path, fields): 
        st = c.rest("PATCH", path, fields)
        if st != 200: raise Fail(f"harness: seeding {path} failed (HTTP {st})")
    put(f"families/{FAMILY}/chats/family", {"type": "group", "title": "Family", "createdByUid": "asha", "lastText": "QA hello from Asha",
                                           "lastSenderUid": "asha", "lastAt": {"ts": now}})
    put(f"families/{FAMILY}/chats/family/messages/qa-m1", {"senderUid": "asha", "senderName": "Asha", "text": "QA hello from Asha", "at": {"ts": now}, "clientAt": now})
    put(f"families/{FAMILY}/chats/dm_asha_demo-user", {"type": "direct", "memberUids": ["asha", UID], "createdByUid": "asha",
                                                       "lastText": "QA dm to me", "lastSenderUid": "asha", "lastAt": {"ts": now}})
    put(f"families/{FAMILY}/chats/dm_asha_ravi", {"type": "direct", "memberUids": ["asha", "ravi"], "createdByUid": "asha",
                                                  "lastText": "QA SECRET between Asha and Ravi", "lastSenderUid": "ravi", "lastAt": {"ts": now}})
    put(f"families/{FAMILY}/chats/dm_asha_ravi/messages/qa-secret", {"senderUid": "ravi", "senderName": "Ravi", "text": "QA SECRET between Asha and Ravi", "at": {"ts": now}, "clientAt": now})
    c.step("seeded: family chat (1 message from Asha), my chat with Asha, and a chat between Asha and Ravi")
    # list: who sees which chat
    c.launch("chat_list", extra=LIVE_CHAT); c.expect("QA hello from Asha", wait=15)
    s = c.snap("chat list")
    if s.has("QA SECRET"):
        raise Fail("a direct chat between two other people is listed for me (isolation)", s)
    if not s.has("QA dm to me"):
        raise Fail("my own direct chat is missing from my chat list", s)
    c.step("list shows the family chat and my direct chat; the chat between Asha and Ravi is not listed")
    # A04: confirm filtering and clearing from the edge of a full-size accessible touch target.
    c.fill("Search chats", "QA hello from Asha", first_edit_ok=True)
    c.expect("QA hello from Asha", wait=5)
    c.expect("QA dm to me", present=False, wait=5)
    c.expect("Family", wait=5)  # actual matching chat row, not just the query text in the input
    s = c.expect("Clear search", wait=5)
    buttons = s.find("Clear search", exact=True, clickable=True)
    if len(buttons) != 1:
        raise Fail("search must expose exactly one clickable Clear search control", s)
    x1, y1, x2, y2 = buttons[0]["b"]
    dp = int(re.findall(r"\d+", adb("shell", "wm", "density"))[-1]) / 160
    if min(x2 - x1, y2 - y1) / dp < 47:
        raise Fail(f"Clear search target is smaller than 48 dp: {buttons[0]['b']}", s)
    adb("shell", "input", "tap", str(x2 - round(4 * dp)), str((y1 + y2) // 2))
    c.expect("Clear search", present=False, wait=5)
    c.expect("QA dm to me", wait=5)
    c.expect("QA SECRET", present=False, wait=5)
    c.step("48 dp clear-search target activates at its edge and restores only authorized chats")
    # open the family chat: delivered message from another person, then send
    c.launch("chat:family", extra=LIVE_CHAT); c.expect("QA hello from Asha", wait=15)
    s = c.screen()
    box = [n for n in s.nodes if n["cls"] == "EditText"]
    if not box:
        raise Fail("no message box in the live chat", s)
    x, y = s.center(box[-1]); adb("shell", "input", "tap", str(x), str(y)); time.sleep(0.8)
    adb("shell", "input", "text", "QA%slive%sreply"); time.sleep(0.8)
    c.tap("Send", exact=True, wait=3)
    def mine():
        return [d for d in c.db_path(f"families/{FAMILY}/chats/family/messages") if d.get("text") == "QA live reply"]
    wait_until(lambda: len(mine()) >= 1, 12, "sent message never reached the database", c)
    rows = mine()
    if len(rows) != 1 or rows[0].get("senderUid") != UID:
        raise Fail(f"sent message stored wrongly: {[(r.get('senderUid'), r.get('text')) for r in rows]}", c.screen())
    c.step("sent message stored once, with my identity")
    s = c.screen()
    if len([n for n in s.nodes if n["text"] == "QA live reply"]) != 1:
        raise Fail("sent message not shown exactly once in the thread", s)
    chat_doc = [d for d in c.db_path(f"families/{FAMILY}/chats") if d["_id"] == "family"]
    if not chat_doc or chat_doc[0].get("lastText") != "QA live reply":
        raise Fail(f"chat summary not updated: {chat_doc}", c.screen())
    c.step("shown once; the chat's last-message summary is updated")
    # persistence: cold restart
    c.launch("chat:family", extra=LIVE_CHAT); c.expect("QA live reply", wait=15); c.expect("QA hello from Asha", wait=5)
    c.step("both messages still there after a cold restart")
    # live delivery from another person while the chat is open
    put(f"families/{FAMILY}/chats/family/messages/qa-m2", {"senderUid": "asha", "senderName": "Asha", "text": "QA live from Asha", "at": {"ts": int(time.time() * 1000)}, "clientAt": int(time.time() * 1000)})
    c.expect("QA live from Asha", wait=15)
    c.step("a message sent by someone else while the chat is open appears without reopening")


def water_goal_touch_target(c):
    """The Health water-goal editor must expose a full-sized and independently tappable control."""
    c.launch("health_hub", store="none")
    dp = int(re.findall(r"\d+", adb("shell", "wm", "density"))[-1]) / 160
    # Use the actual window size; the first appearance may be clipped at either edge of the lazy list.
    w, h = map(int, re.findall(r"(\d+)x(\d+)", adb("shell", "wm", "size"))[-1])
    target = []
    for attempt in range(24):
        s = c.screen()
        labelled = s.find("Edit daily water goal", exact=True)
        if len(labelled) > 1:
            raise Fail("water-goal editor has duplicate accessible labels", s)
        target = []
        if labelled:
            # Compose can expose the accessible name on a clipped semantic child of the
            # enabled clickable layout. Resolve real XML ancestry, never nearby geometry.
            actions = s.find_actionable("Edit daily water goal")
            if len(actions) != 1:
                raise Fail("labelled water-goal editor has no unique enabled clickable action", s)
            bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", actions[0].get("bounds", ""))
            if not bounds:
                raise Fail("water-goal action has no physical bounds", s)
            ax1, ay1, ax2, ay2 = map(int, bounds.groups())
            lx1, ly1, lx2, ly2 = labelled[0]["b"]
            # Require the full action AND label region to be visible; clickable Android
            # containers may report unclipped bounds even when the lazy list clips their child.
            visible = (max(ax1, lx1), max(ay1, ly1), min(ax2, lx2), min(ay2, ly2))
            target = [{"b": visible}]
        if len(target) == 1:
            x1, y1, x2, y2 = target[0]["b"]
            size_dp = ((x2 - x1) / dp, (y2 - y1) / dp)
            c.step(f"water-goal scan {attempt + 1}: {target[0]['b']} = {size_dp[0]:.1f} × {size_dp[1]:.1f} dp")
            if min(size_dp) >= 47:
                break
            # Width is not vertically clipped; a short target well inside the viewport is an actual failure.
            if size_dp[0] < 47 or (y1 > h * 0.20 and y2 < h * 0.85):
                raise Fail(f"fully visible water-goal target is smaller than 48 dp: {target[0]['b']}", s)
            down = (y1 + y2) // 2 < h // 2
            a, b = (0.45, 0.60) if down else (0.60, 0.45)
        else:
            labels = [n["text"][:40] for n in s.nodes if n["text"] and n["pkg"].startswith("com.familyhub")]
            c.step(f"water-goal scan {attempt + 1}: label absent; viewport {labels[:3]} … {labels[-3:]}")
            # Small, slow swipes retain overlap across captures instead of flinging past the water card.
            a, b = 0.67, 0.45
        if attempt < 23:
            adb("shell", "input", "swipe", str(w // 2), str(int(h * a)),
                str(w // 2), str(int(h * b)), "650"); time.sleep(0.8)
    if len(target) != 1 or min(target[0]["b"][2] - target[0]["b"][0],
                               target[0]["b"][3] - target[0]["b"][1]) / dp < 47:
        raise Fail("water-goal action not visible as a unique 48 dp control", s)
    x1, y1, x2, y2 = target[0]["b"]
    adb("shell", "input", "tap", str(x2 - round(4 * dp)), str((y1 + y2) // 2))
    # A substring match here would also match "Edit daily water goal" behind a missed tap.
    wait_until(lambda: c.screen().has("Daily water goal", exact=True), 5,
               "edge tap did not open the water-goal dialog", c)
    adb("shell", "input", "keyevent", "KEYCODE_BACK")
    def returned_to_health():
        current = c.screen()
        return (not current.has("Daily water goal", exact=True)
                and current.has("Health & Fitness", exact=True)
                and len(current.find_actionable("Edit daily water goal")) == 1)
    wait_until(returned_to_health, 5, "water-goal dialog did not dismiss back to its own screen", c)
    c.step("48 dp water-goal target opens its own editor at the edge without changing the goal")


def explore_search_aliases(c):
    """Canonical synonyms stay searchable without offering Personal-only routes in Family space."""
    c.launch("more", store="none")
    c.tap("Personal", exact=True)
    try:
        c.fill("Search workspaces", "UPI-payment", first_edit_ok=True)
        c.expect("Transactions", wait=5)
        c.tap("Clear workspace search", exact=True)
        c.fill("Search workspaces", "BP", first_edit_ok=True)
        c.expect("Health readings", wait=5)
        c.tap("Demo Family", exact=True)
        s = c.expect("Show in Personal", wait=5)
        if s.find_actionable("Health readings"):
            raise Fail("Personal-only Health readings is actionable in Family Explore", s)
        c.tap("Show in Personal", exact=True)
        s = c.expect("Health readings", wait=5)
        if len(s.find_actionable("Health readings")) != 1:
            raise Fail("switching to Personal did not restore a unique actionable canonical result", s)
        c.tap("Clear workspace search", exact=True)
        c.expect("Clear workspace search", present=False, wait=5)
        c.step("synonyms find canonical destinations, Family cannot open Personal Health readings, and clear restores the catalogue")
    finally:
        if c.screen().find("Personal", exact=True):
            c.tap("Personal", exact=True)


def merchant_review_footer(c):
    """Open the real picker against sample data. Stop before saving any category."""
    c.launch("sheet_transaction", store="none")
    s = c.expect("Edit details")
    # The detail grid also says Category. Only the chip has a clickable ancestor.
    actions = s.find_actionable("Category") or s.find_actionable("Choose category")
    if len(actions) != 1:
        raise Fail("expected a single transaction category action", s)
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", actions[0].get("bounds")))
    adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
    s = c.expect("Search categories", wait=8)
    choice = next((name for name in ("Groceries", "Shopping", "Fuel", "Transport", "Health")
                   if s.find(name, exact=True)), "Groceries")
    c.tap_scrolling(choice, wait=2)
    c.expect("Review and apply", wait=8)
    c.tap("Let me choose", exact=True)
    c.tap_scrolling("Search these transactions")
    s = c.expect("Review and apply", wait=8)
    w, h = map(int, re.findall(r"(\d+)x(\d+)", adb("shell", "wm", "size"))[-1])
    for label in ("Review and apply", "Cancel"):
        nodes = s.find(label)
        if not nodes:
            raise Fail(f"missing merchant review action: {label}", s)
        l, top, right, bottom = nodes[0]["b"]
        if not (0 < l < right < w and 0 < top < bottom < h):
            raise Fail(f"clipped merchant review action: {label}", s)
    c.tap("Review and apply")
    c.expect("Only the category changes", wait=8)
    c.tap("Back", exact=True)
    c.tap("Cancel", exact=True)
    c.expect("Edit details", wait=8)
    c.step("merchant review actions visible and reachable without saving")


SCENARIOS = [
    ("merchant_review_footer", "Money", merchant_review_footer),
    ("calendar_tap_targets", "Life", calendar_targets),
    ("crud_notes", "Life", crud("notes", "items", [("Title", "QA Note Alpha")], "QA Note Alpha", "Life")),
    ("crud_wishlist", "Life", crud("wishlist", "items", [("Product", "QA Wish Alpha")], "QA Wish Alpha", "Life")),
    ("crud_finance", "Money", crud("finance", "expenses", [("Amount", "321"), ("Description", "QA Lunch")], "QA Lunch", "Money", add_label="Add transaction", ui_list=True)),
    ("finance_edit_delete", "Money", finance_edit_delete),
    ("finance_delete_refused", "Money", finance_delete_refused),
    ("finance_two_changes_one_sheet", "Money", finance_two_changes_one_sheet),
    ("sms_import_dedupe", "Money", sms_import_dedupe),
    ("finance_private_isolation", "Money", finance_private_isolation),
    ("finance_view_only", "Settings & You", finance_view_only),
    ("w3_row_icon_touch", "Life", w3_row_icon_touch),
    ("chat_send", "Family", chat_send),
    ("chat_live", "Family", chat_live),
    ("water_goal_touch_target", "Health", water_goal_touch_target),
    ("explore_search_aliases", "Settings & You", explore_search_aliases),
    ("offline_recovery", "Money", offline_recovery),
    ("delete_ack_delayed", "Money", delete_ack_delayed),
    ("delete_offline_recovery", "Money", delete_offline_recovery),
    ("edit_survives_restart_offline", "Money", edit_survives_restart_offline),
    ("delete_rejected_after_timeout", "Money", delete_rejected_after_timeout),
    ("delete_rejected_after_restart", "Money", delete_rejected_after_restart),
    ("w1_delete_tap_probe", "Money", w1_delete_tap_probe),
]


# Generic create scenarios for every module form the source describes (matrix.json "form", derived by build_matrix.py from
# ModuleDef), except the modules that already have a dedicated scenario. Off by default (opt-in `--modules`, or the
# workflow_dispatch input e2e_modules) until a validation run proves them; modules whose required fields need a picker are
# not attempted (listed as unsupported in matrix.json).
DEDICATED = {"finance", "notes", "wishlist", "calendar"}


def module_scenarios():
    out = []
    try:
        routes = json.loads((pathlib.Path(__file__).parent / "matrix.json").read_text())["routes"]
    except Exception:
        return out
    for r in routes:
        f = r.get("form")
        if not f or not f.get("supported") or r["route"] in DEDICATED or r["route"].startswith("form:"):
            continue
        marker = f"QA {r['route']}"
        fields, has_text = [], False
        for x in f["fill"]:
            if x["number"]:
                fields.append((x["label"], "15"))
            else:
                fields.append((x["label"], marker if not has_text else marker + " b")); has_text = True
        if not has_text:
            continue
        out.append((f"crud_module_{r['route']}", r["group"], crud(r["route"], f["collection"], fields, marker, r["group"])))
    return out


# ---------------- independent investigation fixtures (opt-in: --fixtures) ----------------
# Reproduce suspected defects from the QA findings register on the emulator with synthetic data and judge them by the
# persisted records, never by the screen alone. They run only on request (workflow input e2e_fixtures) in an agreed window.

def tap_any(c, labels, wait=2):
    for lb in labels:
        if c.screen().find(lb, True):
            c.tap(lb, exact=True, wait=wait)
            return lb
    raise Fail(f"none of {labels} is on the screen", c.screen())


def f6_assistant_retry(c):
    """F6: an assistant action card whose first save is not acknowledged (stalled ack) is retried. Exactly ONE new record may
    exist afterwards. The synthetic demo has no AI key, so the cards offered are the fixed sample cards (weight, workout, blood
    pressure), not the Rs. 40 expense: this checks persisted record ids and counts for the first card, NOT the expense total."""
    cols = ["items", "expenses", "vitals", "health", "workouts", "tasks", "events", "weights", "readings"]
    def ids():
        return {(d["_scope"], col, d["_id"]) for col in cols for d in c.db(col) if d.get("isDeleted") not in (True, "true")}
    before = ids(); c.net("stall_ack")
    c.launch("assistant")
    c.snap("assistant with cards")
    lb = tap_any(c, ["Add", "Save", "Confirm", "Add expense", "Log"])
    c.step(f"tapped the first card button '{lb}' with the server acknowledgement stalled")
    time.sleep(12); c.snap("after stalled save")
    c.net("forward")
    if c.screen().find("Retry", True):
        c.tap("Retry", exact=True, wait=4); c.step("tapped Retry")
    else:
        c.step("no Retry shown (the write was acknowledged once the network came back)")
    time.sleep(8)
    new = sorted(ids() - before)
    c.step(f"new live records after the stalled save and any Retry: {new}")
    if len(new) != 1:
        dump_db(); raise Fail(f"F6: {len(new)} new live records for ONE card (expected exactly 1): {new}", c.screen())
    if not str(new[0][2]).startswith("ai"):
        c.warn(f"record id '{new[0][2]}' does not start with 'ai' (the stable per-card id of Build 352+)")
    c.warn("expense total (4000 paise) NOT verified: the demo assistant has no AI key, so the Rs. 40 expense card is not offered")


# Opt-in debug extras the release owner may add to DemoActivity.kt (debug builds, store=emulator only). Until they exist the
# fixtures that need them end as BLOCKED, never as a pass and never as a product finding.
LIVE_MODULES = ("--es", "live_modules", "1")      # generic module screens follow the emulator database instead of static sample data
AI_SCRIPT_EXPENSE = ("--es", "ai_script", "expense40")   # the assistant answers with ONE fixed expense card (Rs. 40, travel, HDFC, UPI, Rajesh), no AI service


def f6_expense_total(c):
    """F6 complete: a deterministic expense card is saved with the acknowledgement stalled, then retried. Exactly ONE live expense
    may exist, its amount must be 4000 paise (Rs. 40.00) and its id must be the stable per-card id ('ai...')."""
    def mine():
        return [d for d in c.db("expenses") if "Rajesh" in json.dumps(d) and d.get("isDeleted") not in (True, "true")]
    before = len(mine()); c.net("stall_ack")
    c.launch("assistant", extra=AUTH + AI_SCRIPT_EXPENSE); time.sleep(4)
    if not c.screen().has("Rajesh"):
        c.net("forward")
        raise Fail("BLOCKED (not a product defect): no scripted expense card; needs the opt-in debug flag ai_script=expense40 in DemoActivity.kt (owner approval pending on #118)", c.screen())
    lb = tap_any(c, ["Add", "Save", "Confirm", "Add expense", "Log"])
    c.step(f"tapped '{lb}' on the expense card with the server acknowledgement stalled")
    time.sleep(12); c.snap("after stalled save")
    c.net("forward"); time.sleep(2)
    if c.screen().find("Retry", True):
        c.tap("Retry", exact=True, wait=4); c.step("tapped Retry")
    else:
        c.step("no Retry shown (the write was acknowledged once the network came back)")
    time.sleep(8)
    rows = mine(); ids = sorted(d["_id"] for d in rows)
    paise = [round(float(d.get("amountInr") or 0) * 100) for d in rows]
    c.step(f"persisted: {len(rows)} live Rajesh expense(s) {ids}, amounts {paise} paise (before: {before})")
    if len(rows) - before != 1:
        dump_db(); raise Fail(f"F6 reproduced: {len(rows) - before} new live expense records for ONE card (expected exactly 1): {ids}", c.screen())
    if sum(paise) - 0 != sum(paise[:before]) + 4000:
        raise Fail(f"F6: the live Rajesh total is {sum(paise)} paise, expected {sum(paise[:before]) + 4000}", c.screen())
    if not any(str(d["_id"]).startswith("ai") for d in rows):
        raise Fail(f"F6: record ids {ids} do not use the stable per-card 'ai' id", c.screen())


def _app_remote_peers():
    """Established TCP peers of the app uid other than the host loopback/emulator addresses, read from /proc/net/tcp{,6}.
    Returns (peers, readable). Not readable on some images: the caller then reports a WARNING, never a pass."""
    uid = adb("shell", "stat", "-c", "%u", f"/data/data/{PKG}", timeout=20).strip() or ""
    peers, readable = set(), False
    for f in ("/proc/net/tcp", "/proc/net/tcp6"):
        out = adb("shell", "cat", f, timeout=20)
        if "local_address" not in out:
            continue
        readable = True
        for line in out.splitlines()[1:]:
            parts = line.split()
            if len(parts) < 8 or parts[3] != "01":      # 01 = ESTABLISHED
                continue
            rem = parts[2].split(":")[0]
            if rem in ("0100007F", "00000000000000000000000001000000", "0A00022F") or rem.endswith("0100007F") and len(rem) == 32:
                continue
            if parts[7] == uid or not uid:
                peers.add(parts[2])
    return peers, readable


def search_no_egress(c):
    """A02: typing in Search must send nothing off the phone. The screen is opened, words are typed, and the app's TCP peers are
    sampled before, during and after: no new peer may appear while typing. (Taps on 'Wikipedia', 'Search connected apps' and
    'Search Google' are the ONLY allowed outbound paths and are deliberately not pressed.) Synthetic words only."""
    c.launch("search", extra=AUTH); time.sleep(3)
    base, readable = _app_remote_peers()
    c.step(f"before typing: {len(base)} remote peer(s) (readable={readable})")
    c.fill("Search everything", "paracetamol Rajesh HDFC 4321", clear=True, first_edit_ok=True)
    seen = set()
    for _ in range(6):
        time.sleep(1.5); peers, _r = _app_remote_peers(); seen |= peers
    new = sorted(seen - base)
    c.step(f"while typing: new remote peers = {new}")
    for lb in ("Wikipedia", "Search Google", "Ask AI"):
        if not c.screen().find(lb, True):
            c.warn(f"the outside-search choice '{lb}' is not offered after typing (expected)")
    if not readable:
        c.warn("connection table not readable on this image; no-egress proof is NOT established")
    elif new:
        raise Fail(f"search egress: new remote connection(s) while only typing: {new}", c.screen())
    else:
        c.step("no new remote connection while typing")



def s1_concurrent_edit(c):
    """S1: a person opens a record, someone else saves a new number, then the first person saves an unrelated edit and keeps
    both changes. The newer number must survive. The record is seeded with a whole number (stored as an integer, as older data is)."""
    wid, path = "qa_s1_wish", f"users/{UID}/items/qa_s1_wish"
    now = int(time.time() * 1000)
    base = {"type": "product", "title": "QA S1 Wish", "price": 100, "notes": "a", "isDeleted": False, "updatedAt": now - 120000, "updatedByUid": "someone-else", "updatedByName": "Asha",
            "visibility": "Only me", "_private": True, "createdByUid": UID, "createdByName": "Demo", "createdAt": now - 200000}
    if c.rest("PATCH", path, base) != 200:
        raise Fail("harness: could not seed the S1 record")
    c.launch("wishlist", extra=AUTH + LIVE_MODULES); time.sleep(3)
    if not c.screen().has("QA S1 Wish"):
        raise Fail("BLOCKED (not a product defect): the debug demo shows static sample data for this module; it needs the opt-in debug flag live_modules=1 in DemoActivity.kt (owner approval pending on #118)", c.screen())
    c.tap("QA S1 Wish", exact=True, wait=2); c.snap("opened record")
    try:
        c.tap_scrolling("Edit")
    except Exception:
        c.step("no Edit button; the tap on the row may have opened the form directly")
    c.snap("editor"); c.fill("Notes", "b by me", clear=True)
    c.rest("PATCH", path, {**base, "price": 150, "updatedAt": now, "updatedByUid": "someone-else"})
    c.step("another person saved price 150 while the form was open"); time.sleep(4)
    c.tap("Save", exact=True, wait=3); c.snap("after save")
    if c.screen().find("Keep both changes", True):
        c.step("conflict dialog shown"); c.tap("Keep both changes", exact=True, wait=3)
    else:
        c.warn("no 'Changed while you were editing' dialog appeared after the other person's save")
    time.sleep(3)
    row = [d for d in c.db("items", "private") if d["_id"] == wid]
    if not row:
        raise Fail("S1: the record vanished", c.screen())
    price = float(row[0].get("price") or 0); notes = row[0].get("notes")
    c.step(f"persisted: price={price}, notes={notes!r}")
    if price != 150.0:
        raise Fail(f"S1 reproduced on the emulator: the other person's newer price 150 was overwritten by {price}", c.screen())
    if notes != "b by me":
        raise Fail(f"S1: my notes edit was lost (notes={notes!r})", c.screen())


H2_SLOT = "20261218_0800"
H2_OTHER_FAMILY = "qa-notification-other"
H2_NOTIFICATION_ID = 91001


def _notif_present(text="QA dose fixture"):
    return text in adb("shell", "dumpsys", "notification", "--noredact", timeout=30)


def _h2_active_notification(dump):
    """Only inspect the live H2 record, not historical/enqueued notifications or other packages."""
    active = re.search(r"(?m)^[ \t]*Notification List:[ \t]*$", dump)
    if not active:
        raise Fail("harness: dumpsys does not expose its live Notification List")
    rest = dump[active.end():]
    boundary = re.search(r"(?m)^ {0,2}\S[^\n]*:[ \t]*$", rest)
    section = rest[:boundary.start()] if boundary else rest
    records = re.split(r"(?m)(?=^[ \t]*NotificationRecord\()", section)
    matches = []
    for record in records:
        header = record.splitlines()[0] if record else ""
        if (re.search(rf"\bpkg={re.escape(PKG)}(?:\s|,)", header)
                and re.search(rf"\bid={H2_NOTIFICATION_ID}(?:\s|,)", header)
                and re.search(r"\btag=null(?:\s|,)", header)):
            matches.append(record)
    if len(matches) > 1:
        raise Fail("harness: duplicate active H2 notification identity")
    return matches[0] if matches else ""


def _h2_notification_is(redacted):
    record = _h2_active_notification(adb("shell", "dumpsys", "notification", "--noredact", timeout=30))
    if not record or "timed_reminders" not in record:
        return False
    details = ("QA dose fixture", "Synthetic medicine, made-up data", "QA fixture Taken")
    if not redacted:
        return all(value in record for value in details)
    return ("Timed reminder" in record and "Open SARAH AI to review." in record
            and not any(value in record for value in details)
            and not re.search(r"(?mi)^[ \t]*Action\[\d+\]", record))


def _h2_marker(marker):
    log = adb("logcat", "-d", "-s", "QA-H2:I", timeout=30)
    if "QA_H2_FAILED" in log:
        raise Fail("H2 fixture could not obtain verified synthetic account/family scope")
    return marker in log


def _seed_h2_scope(c, family=FAMILY):
    # Use genuine test-database user profile and membership; never inject a scope grant.
    # A field mask preserves unrelated emulator fixture data.
    changes = []
    if family == H2_OTHER_FAMILY:
        changes.append((f"families/{family}", {"name": "QA Notification Family", "ownerUid": UID}))
        changes.append((f"families/{family}/members/{UID}", {"uid": UID, "status": "ACTIVE", "role": "ADULT"}))
    else:
        # The demo family's existing role/name and other state are not modified.
        changes.append((f"families/{family}/members/{UID}", {"uid": UID, "status": "ACTIVE"}))
    changes.append((f"users/{UID}", {"activeFamilyId": family}))
    for path, fields in changes:
        mask = "&".join("updateMask.fieldPaths=" + key for key in fields)
        if c.rest("PATCH", path + "?" + mask, fields) != 200:
            raise Fail("harness: could not seed synthetic account/family scope")


def _h2_extras(path, family=FAMILY, prepare=False):
    return AUTH + ("--es", "h2_prepare" if prepare else "h2", path,
                   "--es", "h2_slot", H2_SLOT, "--es", "h2_family", family)


def _dose_row(c, mid):
    rows = [d for d in c.db("items", "private", strict=True) if d["_id"] == mid]
    if len(rows) != 1:
        raise Fail(f"expected exactly one synthetic medicine {mid}, got {len(rows)}")
    return rows[0]


def _h2_saved(c, mid):
    row = _dose_row(c, mid)
    taken = row.get("taken", {}).get("fields", {}).get(H2_SLOT, {}).get("booleanValue")
    return float(row.get("stock") or 0) == 9 and taken is True


def _seed_dose(c, mid, title, scheduled=False):
    path = f"users/{UID}/items/{mid}"
    now = int(time.time() * 1000)
    fields = {"type": "medicine", "name": title, "title": title, "stock": 10, "isDeleted": False,
              "updatedAt": now, "createdAt": now, "createdByUid": UID, "_private": True}
    if scheduled:
        fields.update({"times": "08:00", "doseQty": "1", "status": "Active"})
    c.rest("DELETE", path)
    if c.rest("PATCH", path, fields) != 200:
        raise Fail("harness: could not seed the medicine")
    return path


def h2_taken(c):
    """The real scoped Taken action clears its notification only after the dose is saved, once."""
    _seed_h2_scope(c)
    mpath = _seed_dose(c, "qa_h2_ok", "QA H2 Med")
    missing = f"users/{UID}/items/qa_h2_missing"
    c.rest("DELETE", missing)
    c.launch("home", extra=_h2_extras(missing))
    wait_until(lambda: _h2_marker("QA_H2_FIRED"), 30, "scoped missing-dose test did not dispatch", c)
    time.sleep(6)
    if not _notif_present():
        raise Fail("H2: the notification was cleared although the dose write failed")
    if any(d["_id"] == "qa_h2_missing" for d in c.db("items", "private", strict=True)):
        raise Fail("H2: a document was created for a missing medicine")
    c.step("verified scoped missing medicine: notification kept, nothing written")
    c.launch("home", extra=_h2_extras(mpath))
    wait_until(lambda: _h2_marker("QA_H2_FIRED"), 30, "scoped dose test did not dispatch", c)
    wait_until(lambda: _h2_saved(c, "qa_h2_ok"),
               30, "H2: exact dose slot not recorded or stock not 9 after Taken", c)
    wait_until(lambda: not _notif_present(), 15, "H2: notification stayed after successful dose write", c)
    c.launch("home", extra=_h2_extras(mpath))
    wait_until(lambda: _h2_marker("QA_H2_FIRED"), 30, "scoped replay did not dispatch", c)
    time.sleep(8)
    if not _h2_saved(c, "qa_h2_ok"):
        raise Fail("H2: replaying Taken changed the stock or recorded dose")



H2_VIEW_FAMILY = "qa-view-only-family"


def dose_view_only(c):
    """A member who may only view Health cannot mark a family medicine: no buttons in Health, and Taken on a reminder saves nothing.
    Without a connection the phone must not show it as taken either. With Edit the same taps work."""
    # Health lists only the person's own medicines, so this one is kept for the family but is theirs.
    now, row = int(time.time() * 1000), f"families/{FAMILY}/items/qa_view_row"
    try:
        if c.rest("PATCH", row, {"type": "medicine", "title": "QA Family Med", "times": "08:00", "doseQty": "1", "status": "Active", "memberName": "Demo User",
                                 "isDeleted": False, "updatedAt": now, "createdAt": now, "createdByUid": UID}) != 200:
            raise Fail("harness: could not seed the family medicine")
        for route, wanted in (("health_hub", True), ("viewhealth:health_hub", False)):
            c.launch(route, extra=AUTH + LIVE_MODULES)
            s, hits = c.find_scrolling("QA Family Med", swipes=20)
            if not hits:
                raise Fail("harness: the family medicine is not in Health", s)
            for _ in range(4):      # a row cut off at the bottom edge shows no buttons for anyone: bring the whole row up first
                if hits and hits[0]["b"][3] < 1800:
                    break
                adb("shell", "input", "swipe", "540", "1500", "540", "1000", "600"); time.sleep(1)
                s = c.screen(); hits = [n for n in s.nodes if n["text"] == "QA Family Med"]
            if not hits or not any(n["text"].startswith("08:00") and 0 <= n["b"][1] - hits[0]["b"][1] < 200 for n in s.nodes):
                raise Fail("harness: the medicine's row is not completely on the screen", s)
            top, bottom = hits[0]["b"][1], hits[0]["b"][3]
            beside = [n for n in s.find("Skip", True) if n["b"][1] < bottom + 60 and n["b"][3] > top - 60]
            c.snap(f"medicines today, {route}")
            c.step(f"{route}: Skip beside the family medicine: {bool(beside)}")
            if bool(beside) != wanted:
                raise Fail("Skip must show beside a family medicine only for a member who may change it", s)
    finally:
        c.rest("DELETE", row)

    family, path = H2_VIEW_FAMILY, f"families/{H2_VIEW_FAMILY}/items/qa_view_only"
    now = int(time.time() * 1000)
    medicine = {"type": "medicine", "title": "QA View Med", "times": "08:00", "doseQty": "1", "status": "Active", "stock": 10, "isDeleted": False,
                "updatedAt": now, "createdAt": now, "createdByUid": "qa-other-owner"}
    for level, offline in (("view", False), ("view", True), ("edit", False), ("edit", True)):
        c.rest("DELETE", path)
        for where, what in ((f"families/{family}", {"name": "QA View Family", "ownerUid": "qa-other-owner"}),
                            (f"families/{family}/members/{UID}", {"uid": UID, "status": "ACTIVE", "role": "ADULT", "isAdmin": False, "perms": {"health": level}}),
                            (path, medicine), (f"users/{UID}", {"activeFamilyId": family})):
            mask = "&".join("updateMask.fieldPaths=" + key for key in what)
            if c.rest("PATCH", where + "?" + mask, what) != 200:
                raise Fail("harness: could not seed the view-only family")
        c.launch("home", extra=_h2_extras(path, family) + ("--es", "h2_network", "1"))
        wait_until(lambda: _h2_marker("QA_H2_NETWORK_WAIT"), 40, "harness: the notification was not prepared", c)
        try:
            if offline:
                c.net("down")
            wait_until(lambda: _h2_marker("QA_H2_FIRED"), 30, "Taken was not pressed", c)
            wait_until(lambda: _h2_marker("QA_H2_PHONE_SHOWS_"), 30, "harness: the phone's own copy was not read", c)
            on_phone = _h2_marker("QA_H2_PHONE_SHOWS_TAKEN")
        finally:
            if offline:
                c.net("forward")
        time.sleep(8)
        doc = json.load(urllib.request.urlopen(urllib.request.Request(f"{FS}/{path}", headers=OWNER), timeout=10))["fields"]
        on_server = doc.get("taken", {}).get("mapValue", {}).get("fields", {}).get(H2_SLOT, {}).get("booleanValue") is True
        c.step(f"{level}, {'no connection' if offline else 'online'}: taken on the phone {on_phone}, on the server {on_server}")
        if level == "view" and (on_phone or on_server or "ledger" in doc):
            raise Fail("a view-only member's phone showed or saved a dose of a family medicine", c.screen())
        # Online the dose is saved on the server in one step; this phone's stored copy follows only where a screen listens to the medicine,
        # which this fixture does not. Without a connection the phone's copy is where the dose is kept.
        if level == "edit" and not (on_phone if offline else on_server):
            raise Fail("a member with Edit could not mark the dose", c.screen())
    _seed_h2_scope(c)      # back to the usual family for the next check


def h2_alarm_new_process(c):
    """A medicine alarm that fires after Android ended the app keeps the medicine's name; its Taken button saves the dose once,
    and the second reminder for that dose stays silent."""
    _seed_h2_scope(c)
    mid = "qa_h2_alarm"
    path = _seed_dose(c, mid, "QA H2 Alarm", scheduled=True)
    adb("shell", "cmd", "appops", "set", PKG, "SCHEDULE_EXACT_ALARM", "allow")
    record = lambda: _h2_active_notification(adb("shell", "dumpsys", "notification", "--noredact", timeout=30))
    running = lambda: adb("shell", "pidof", PKG).strip()

    def alarm_then_end(second):
        c.launch("home", extra=AUTH + ("--es", "h2_alarm", path, "--es", "h2_slot", H2_SLOT, "--es", "h2_family", FAMILY,
                                       "--es", "h2_second", "1" if second else "0"))
        wait_until(lambda: _h2_marker("QA_H2_ALARM_SET"), 30, "the medicine alarm was not set", c)
        # am kill ends the process like Android does in the background; a force-stop would also remove the alarm.
        adb("shell", "input", "keyevent", "KEYCODE_HOME"); time.sleep(2)
        # Android refuses while it still counts the app as busy, so ask again until it is gone.
        def ended():
            adb("shell", "am", "kill", PKG); time.sleep(1)
            return not running()
        wait_until(ended, 18, "harness: the app process did not end", c)
        if record():
            raise Fail("harness: the reminder was there before the alarm")

    try:
        alarm_then_end(False)
        wait_until(record, 120, "no reminder came after the process had ended", c)
        shown = record()
        if "QA dose fixture" not in shown or "Taken" not in shown:
            raise Fail("the reminder lost the medicine's name or its Taken button after a process end: " + shown[:900])
        c.step("alarm after a process end shows the medicine and its Taken button")
        adb("shell", "cmd", "statusbar", "expand-notifications"); time.sleep(2)
        c.tap("Taken", exact=True, wait=2)
        adb("shell", "cmd", "statusbar", "collapse")
        wait_until(lambda: _h2_saved(c, mid), 30, "Taken after a process end was not saved in the medicine", c)
        wait_until(lambda: not record(), 15, "the reminder stayed after its dose was saved", c)
        c.step("Taken after a process end is saved once, and the reminder goes")
        alarm_then_end(True)
        wait_until(running, 120, "the second reminder's alarm never started the app", c)
        time.sleep(15)
        if record():
            raise Fail("the second reminder rang for a dose that was already taken")
        c.step("second reminder after a process end stays silent for a taken dose")
    finally:
        adb("shell", "cmd", "statusbar", "collapse")
        adb("shell", "run-as", PKG, "rm", "-f", "shared_prefs/qa_restart.xml")
        adb("shell", "am", "force-stop", PKG)          # the next scenario starts without the restart mark


def h2_family_switch(c):
    """A genuine producer-scoped action cannot mutate a private dose after a same-account family switch."""
    mid = "qa_h2_scope_switch"
    path = _seed_dose(c, mid, "QA H2 Family Switch")
    try:
        _seed_h2_scope(c, H2_OTHER_FAMILY)
        _seed_h2_scope(c, FAMILY)
        c.launch("home", extra=_h2_extras(path, prepare=True) + ("--es", "h2_switch_to", H2_OTHER_FAMILY))
        wait_until(lambda: _h2_marker("QA_H2_PREPARED") and _h2_marker("QA_H2_SWITCH_WAIT"), 30,
                   "old family action was not prepared and waiting for a verified switch", c)
        wait_until(lambda: _h2_notification_is(False), 15,
                   "old family notification did not show exact private title, body and Taken action", c)
        pid = adb("shell", "pidof", PKG).strip()
        if not pid:
            raise Fail("harness: no app process after preparing action")
        before = _dose_row(c, mid)
        if _h2_marker("QA_H2_SWITCH_VERIFIED") or _h2_marker("QA_H2_FIRED"):
            raise Fail("harness: stale action replayed before the synthetic family switch")
        _seed_h2_scope(c, H2_OTHER_FAMILY)
        # The original activity coroutine waits for real profile AND membership proof. No second activity or log clearing.
        wait_until(lambda: _h2_marker("QA_H2_SWITCH_VERIFIED"), 55, "new family proof was never observed", c)
        wait_until(lambda: _h2_marker("QA_H2_FIRED"), 15, "old action did not replay after verified family switch", c)
        if adb("shell", "pidof", PKG).strip() != pid:
            raise Fail("harness: process changed and the original action could not be replayed")
        wait_until(lambda: _h2_notification_is(True), 15,
                   "PRIVACY: old notification was not replaced at the same id by an action-free generic reminder", c)
        time.sleep(8)
        if not _h2_notification_is(True):
            raise Fail("PRIVACY: detailed notification returned after stale action replay")
        if _dose_row(c, mid) != before:
            raise Fail("PRIVACY: old-family notification action mutated the private dose")
        c.step("same timed notification id retained with generic title/body, no old detail or action; old action rejected; entire stored row unchanged")
        # Positive control: new genuine scope on the same document must still record one dose.
        c.launch("home", extra=_h2_extras(path, family=H2_OTHER_FAMILY))
        wait_until(lambda: _h2_marker("QA_H2_FIRED"), 30, "new-family positive control did not dispatch", c)
        wait_until(lambda: _h2_saved(c, mid),
                   30, "new-family positive scope must still save the exact dose once", c)
        wait_until(lambda: not _notif_present(), 15, "positive control notification did not clear", c)
    finally:
        _seed_h2_scope(c, FAMILY)
        c.rest("DELETE", path)
        c.rest("DELETE", f"families/{H2_OTHER_FAMILY}/members/{UID}")
        c.rest("DELETE", f"families/{H2_OTHER_FAMILY}")


def _open_scheduled_dose(c, title):
    """The real signed-in Health row invokes the same dose persistence operation, without notification proof."""
    c.launch("health_hub", extra=AUTH + LIVE_MODULES)
    _, labels = c.find_scrolling(re.escape(title), swipes=18)
    if not labels:
        raise Fail(f"scheduled medicine dose {title} never appeared in Health", c.screen())


def dose_survives_restart_offline(c):
    """In-app Taken while offline persists across restart; unverified notification actions must not bypass scope."""
    mid, title = "qa_dose_off", "QA Offline Dose"
    _seed_h2_scope(c)
    _seed_dose(c, mid, title, scheduled=True)
    stock = lambda: float(_dose_row(c, mid).get("stock") or 0)
    _open_scheduled_dose(c, title)
    try:
        c.net("down")
        c.tap(title, exact=True, wait=0); time.sleep(10)
        if stock() != 10:
            raise Fail("server has the dose although the network is down (test setup wrong)")
        c.launch("home", extra=AUTH); time.sleep(3)
    finally:
        c.net("forward")
    c.launch("home", extra=AUTH)
    wait_until(lambda: stock() == 9, 40, "the offline in-app dose never reached the server after restart", c)
    time.sleep(6)
    if stock() != 9:
        raise Fail(f"the dose was counted more than once (stock {stock()})")
    c.step("an authenticated in-app dose survived the restart and was counted once")


def dose_survives_kill(c):
    """Kill the process after a real in-app Taken tap at three times; every offline dose arrives once."""
    _seed_h2_scope(c)
    ids = {"qa_dose_kill_1": 1.5, "qa_dose_kill_2": 3.0, "qa_dose_kill_3": 6.0}
    for mid in ids:
        _seed_dose(c, mid, mid, scheduled=True)
    stock = lambda mid: float(_dose_row(c, mid).get("stock") or 0)
    for mid, delay in ids.items():
        _open_scheduled_dose(c, mid)
        try:
            c.net("down")
            c.tap(mid, exact=True, wait=0)
            time.sleep(delay)
            pid = adb("shell", "pidof", PKG).strip()
            if not pid:
                raise Fail("harness: the app process was already gone before kill")
            adb("shell", "run-as", PKG, "kill", "-9", *pid.split())
            if adb("shell", "pidof", PKG).strip() == pid:
                raise Fail("harness: the app process could not be killed")
            if stock(mid) != 10:
                raise Fail("server has the dose although the network is down (test setup wrong)")
        finally:
            c.net("forward")
        c.launch("home", extra=AUTH)
        wait_until(lambda: stock(mid) == 9, 45, f"dose lost after killing the app {delay} s after in-app Taken", c)
        time.sleep(6); c.launch("home", extra=AUTH); time.sleep(4)
        if stock(mid) != 9:
            raise Fail(f"the dose was counted more than once (stock {stock(mid)})")
    c.step("three killed in-app saves: every dose arrived and was counted once")


def add_medicine_and_pack(c):
    """Add a medicine in the real form, then a bought pack on Health: one record, the count grows once, the pack keeps its expiry date."""
    name = "QA Pack Medicine"
    for d in c.db("items", "private"):
        if d.get("title") == name:
            c.rest("DELETE", f"users/{UID}/items/{d['_id']}")
    found = lambda: [d for d in c.db("items", "private") if d.get("title") == name]
    c.launch("medicines", extra=AUTH + LIVE_MODULES)
    c.tap("Add", exact=True); c.fill("Medicine name", name)
    c.tap_scrolling("Every day"); c.tap("As needed", exact=True); c.snap("as needed: no times required")
    c.fill("Left in stock", "10")
    c.tap("Save", exact=True, wait=3)
    wait_until(lambda: len(found()) == 1, 20, "the new medicine was not saved", c)
    if float(found()[0].get("stock") or 0) != 10:
        raise Fail(f"the count was saved as {found()[0].get('stock')}, not 10")
    c.step("medicine added once, count 10")
    c.launch("health_hub", extra=AUTH + LIVE_MODULES)
    for _ in range(12):
        if c.screen().find("Bought more", True):
            break
        adb("shell", "input", "swipe", "500", "1500", "500", "700", "400"); time.sleep(0.8)
    c.tap("Bought more", exact=True, wait=2)
    c.fill("How much you bought", "30"); c.fill("Expiry on the pack", "08/2028"); c.snap("bought pack")
    c.tap("Add", exact=True, wait=2)
    wait_until(lambda: float(found()[0].get("stock") or 0) == 40, 20, "the bought pack was not added to the count", c)
    packs = json.dumps(found()[0].get("packs") or {})
    if packs.count('"exp"') != 1 or "2028" not in packs:
        raise Fail(f"expected one pack with its expiry date, found {packs}")
    c.launch("health_hub", extra=AUTH + LIVE_MODULES); time.sleep(4)
    if float(found()[0].get("stock") or 0) != 40 or len(found()) != 1:
        raise Fail("the count or the record changed after a restart")
    c.step("pack added once: 10 + 30 = 40, expiry kept, unchanged after a restart")


def doctor_summary_two_people(c):
    """A summary for a doctor holds only the chosen person's records, and an old allergy entry is never left out by the date limit."""
    now, day = int(time.time() * 1000), 86400000
    base = {"isDeleted": False, "createdAt": now, "updatedAt": now, "createdByUid": UID, "_private": True}
    seed = {
        "qa_sum_med_a": {"type": "medicine", "title": "QA Sum Medicine A", "memberName": "QA Asha", "active": True, "status": "Active"},
        "qa_sum_med_b": {"type": "medicine", "title": "QA Sum Medicine B", "memberName": "QA Ravi", "active": True, "status": "Active"},
        "qa_sum_profile": {"type": "health", "category": "Health profile", "title": "QA Sum Profile", "memberName": "QA Asha",
                           "notes": "Allergic to QA penicillin", "dateMillis": now - 400 * day},
    }
    try:
        for rid, f in seed.items():
            if c.rest("PATCH", f"users/{UID}/items/{rid}", {**base, **f}) != 200:
                raise Fail("harness: could not seed the health records")
        c.launch("health_hub", extra=AUTH + LIVE_MODULES)
        c.tap_scrolling("Make a summary", swipes=25, wait=2)
        c.snap("summary form")
        c.tap("QA Asha", exact=True); c.tap("Show", exact=True, wait=2)
        s = c.expect("Health summary for QA Asha", wait=8); c.snap("summary text")
        if not s.has("QA Sum Medicine A"):
            raise Fail("the chosen person's medicine is missing from the summary", s)
        if s.has("QA Sum Medicine B") or s.has("QA Ravi"):
            raise Fail("PRIVACY: another person's record is in the summary", s)
        if not s.has("Allergic to QA penicillin"):
            raise Fail("SAFETY: an old allergy entry is missing from the summary", s)
        c.step("only the chosen person's records, with the old allergy entry")
    finally:
        for rid in seed:
            c.rest("DELETE", f"users/{UID}/items/{rid}")


def interval_timer_saved_once(c):
    """Leaving the app pauses the interval timer; a finished one is saved as exactly one private workout."""
    mine = lambda scope=None: [d for d in c.db("items", scope) if d["_id"].startswith("hiit_")]
    for d in mine("private"):
        c.rest("DELETE", f"users/{UID}/items/{d['_id']}")
    c.launch("gym", extra=AUTH + LIVE_MODULES)
    c.tap("Plans", exact=True); c.tap_scrolling("Interval timer (HIIT, Tabata)", wait=2)
    c.tap("Tabata", exact=True); c.tap("Start", exact=True, wait=2)
    adb("shell", "input", "keyevent", "KEYCODE_HOME"); time.sleep(3)
    # NEW_TASK | SINGLE_TOP brings the same screen back instead of starting a new one.
    adb("shell", "am", "start", "-W", "-f", "0x30000000", "-n", f"{PKG}/.DemoActivity", timeout=60); time.sleep(2)
    c.expect("(paused)", wait=8)
    c.tap("Start again", exact=True)
    for label in ("Work, s", "Rest, s", "Rounds"):
        c.fill(label, "1", clear=True)
    c.tap("Start", exact=True, wait=9)
    c.expect("Save to my workouts", wait=10); c.expect("1 round", wait=5); c.snap("done")
    c.tap("Save to my workouts", exact=True, wait=3)
    wait_until(lambda: len(mine()) == 1, 20, "the finished workout was not saved exactly once", c)
    if mine()[0]["_scope"] != "private":
        raise Fail("PRIVACY: the workout was saved for the whole family")
    c.step("paused after leaving; one private workout saved")


def _clock(local=None):
    """Set the emulator's clock (yyyy-mm-dd hh:mm:ss, its own time zone); None = back to the real time. The change is checked."""
    if local is None:
        adb("shell", "su", "0", "date", f"@{int(time.time())}"); adb("shell", "settings", "put", "global", "auto_time", "1"); return
    adb("shell", "settings", "put", "global", "auto_time", "0")
    d, t = local.split(" "); y, mo, da = d.split("-"); h, mi, se = t.split(":")
    adb("shell", "su", "0", "date", f"{mo}{da}{h}{mi}{y}.{se}")
    got = adb("shell", "date", "+%Y-%m-%d_%H:%M").strip()
    if got != f"{d}_{h}:{mi}":
        raise Fail(f"BLOCKED (not a product defect): the emulator's clock could not be set to {local} (it says {got})")


def break_reminder_arrives(c):
    """A break reminder set in Health really arrives, "Not today" ends that day only, and switching off ends them all."""
    import datetime
    note = lambda: _notif_present("Time for a break")
    day = datetime.date.fromisoformat(adb("shell", "date", "+%Y-%m-%d").strip()) + datetime.timedelta(days=1)
    while day.weekday() != 0:
        day += datetime.timedelta(days=1)
    tuesday = day + datetime.timedelta(days=1)
    front = lambda: (adb("shell", "am", "start", "-W", "-f", "0x30000000", "-n", f"{PKG}/.DemoActivity", timeout=60), time.sleep(2))
    def quiet(what, seconds=45):
        end = time.time() + seconds
        while time.time() < end:
            if note():
                raise Fail(what, c.screen())
            time.sleep(3)
    try:
        _clock(f"{day} 10:20:00")
        c.launch("health_hub", extra=AUTH)
        c.tap_scrolling("Change times", swipes=25, wait=2)
        c.tap("30 min", exact=True); c.snap("break settings"); c.tap("Save and turn on", exact=True, wait=2)
        c.expect("Every 30 minutes, Mon to Fri", wait=5)
        if note():
            raise Fail("a reminder appeared before its time")
        # The app is left, not stopped: a stopped app gets no alarms from Android.
        adb("shell", "input", "keyevent", "KEYCODE_HOME"); time.sleep(1)
        _clock(f"{day} 10:31:00")
        wait_until(note, 120, "no break reminder arrived within two minutes of its time", c)
        c.step("Monday 10:30: the reminder arrived")
        adb("shell", "cmd", "statusbar", "expand-notifications"); time.sleep(2)
        c.tap("Not today", exact=True, wait=2); adb("shell", "cmd", "statusbar", "collapse")
        wait_until(lambda: not note(), 15, "the reminder stayed after Not today", c)
        _clock(f"{day} 11:01:00"); quiet("another reminder came on the same day after Not today")
        front(); c.expect("Paused for today.", wait=8); c.step("Monday 11:00: quiet, and the screen says so")
        adb("shell", "input", "keyevent", "KEYCODE_HOME")
        _clock(f"{tuesday} 10:31:00")
        wait_until(note, 120, "Not today also silenced the next day", c)
        c.step("Tuesday 10:30: the reminder arrived again")
        front(); c.tap("Break reminders", exact=True, wait=2)
        wait_until(lambda: not note(), 15, "the reminder stayed after switching off", c)
        adb("shell", "input", "keyevent", "KEYCODE_HOME")
        _clock(f"{tuesday} 11:01:00"); quiet("a reminder came although they are switched off")
        c.step("switched off: quiet")
    finally:
        adb("shell", "cmd", "statusbar", "collapse"); _clock()


def _report_pdf():
    """A one-page lab report with a text layer: made-up person and values, columns at fixed places as labs print them."""
    rows = [(60, 760, "QA TEST LAB (not a real report)"), (60, 730, "Patient Name : Demo User"), (330, 730, "Collected : 20/11/2026"),
            (60, 690, "Test"), (250, 690, "Result"), (330, 690, "Unit"), (420, 690, "Range"),
            (60, 665, "QA HbA1c"), (250, 665, "7.1"), (330, 665, "%"), (420, 665, "4.0 - 5.6"),
            (60, 645, "QA Creatinine"), (250, 645, "0.9"), (330, 645, "mg/dL"), (420, 645, "0.6 - 1.2"), (60, 60, "Page 1 of 1")]
    esc = lambda t: t.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    body = "".join(f"BT /F1 11 Tf {x} {y} Td ({esc(t)}) Tj ET\n" for x, y, t in rows).encode("latin-1")
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
            b"<< /Length %d >>\nstream\n" % len(body) + body + b"endstream", b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, at = b"%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        at.append(len(out)); out += b"%d 0 obj\n" % i + o + b"\nendobj\n"
    start = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % a for a in at)
    return out + b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, start)


def report_pdf_read(c):
    """A lab report PDF is chosen in Android's own file picker; one result is checked value by value and saved once, for this person only."""
    name = "qa-lab-report.pdf"
    mine = lambda: [d for d in c.db("items") if str(d.get("title", "")).startswith("QA HbA1c") or str(d.get("title", "")).startswith("QA Creatinine")]
    for d in mine():
        c.rest("DELETE", f"users/{UID}/items/{d['_id']}")
    p = pathlib.Path("/tmp") / name; p.write_bytes(_report_pdf())
    adb("push", str(p), f"/sdcard/Download/{name}")
    adb("shell", "content", "call", "--uri", "content://media", "--method", "scan_volume", "--arg", "external_primary"); time.sleep(2)
    try:
        c.launch("health_hub", extra=AUTH + LIVE_MODULES)
        c.tap_scrolling("Read a report (PDF)", swipes=25, wait=2)
        c.tap("Choose a PDF", exact=True, wait=4)
        if not c.screen().has(name):
            c.tap("Show roots", wait=2); c.tap("Downloads", exact=True, wait=3)
        c.tap(name, exact=True, wait=4)      # the file's name; "Preview the file ..." beside it opens a viewer instead
        s = c.expect("2 lines look like results", wait=20); c.snap("results found")
        if not (s.has("QA HbA1c") and s.has("QA Creatinine")):
            raise Fail("a result of the report was not found", s)
        c.tap("QA HbA1c", wait=2); c.expect("Whose report is this?", wait=5)
        if mine():
            raise Fail("something was saved before it was checked", c.screen())
        c.tap("Demo User", exact=True)
        for i in range(6):
            c.tap_scrolling("Correct", swipes=6, wait=1)
        c.tap_scrolling("Save this result", swipes=6, wait=3)
        wait_until(lambda: len(mine()) == 1, 20, "the checked result was not saved exactly once", c)
        d = mine()[0]; c.step(f"saved: {json.dumps({k: d.get(k) for k in ('title', 'labValue', 'labUnit', 'labLow', 'labHigh', 'category', 'memberName', '_scope')})}")
        want = {"title": "QA HbA1c", "labValue": "7.1", "labUnit": "%", "labLow": "4.0", "labHigh": "5.6", "category": "Medical report", "memberName": "Demo User"}
        wrong = {k: d.get(k) for k, v in want.items() if d.get(k) != v}
        if wrong:
            raise Fail(f"the saved result differs from the report: {wrong}", c.screen())
        if d["_scope"] != "private":
            raise Fail("PRIVACY: the result was saved for the whole family")
        c.expect("Saved", wait=5)
    finally:
        for p in ("com.google.android.documentsui", "com.android.documentsui"):
            adb("shell", "am", "force-stop", p)      # a file picker left open would cover the app in the next scenarios
        adb("shell", "rm", "-f", f"/sdcard/Download/{name}")
        for d in mine():
            c.rest("DELETE", f"users/{UID}/items/{d['_id']}")


def as_needed_dose(c):
    """A medicine taken when needed: one tap and Save is one dose and one off the count; removing it gives it back."""
    now, path = int(time.time() * 1000), f"users/{UID}/items/qa_needed"
    doc = lambda: next((d for d in c.db("items", "private") if d["_id"] == "qa_needed"), {})
    for d in c.db("items", "private"):      # another as-needed medicine would have its own "Took one" above this one
        if d.get("title") == "QA Pack Medicine":
            c.rest("DELETE", f"users/{UID}/items/{d['_id']}")
    try:
        if c.rest("PATCH", path, {"type": "medicine", "title": "QA Needed Medicine", "frequency": "As needed", "unit": "tablet", "status": "Active", "stock": 10,
                                  "memberName": "Demo User", "isDeleted": False, "updatedAt": now, "createdAt": now, "createdByUid": UID, "_private": True}) != 200:
            raise Fail("harness: could not seed the medicine")
        c.launch("health_hub", extra=AUTH + LIVE_MODULES)
        c.tap_scrolling("Took one", swipes=25, wait=2)
        c.expect("No dose marked yet", wait=5); c.expect("How much was taken (tablet)", wait=3); c.snap("dose form")
        c.tap("Save", exact=True, wait=3)
        wait_until(lambda: float(doc().get("stock") or 0) == 9, 20, "the dose did not reach the count", c)
        taken = json.dumps(doc().get("taken") or {}).lower()
        if taken.count("true") != 1 or not doc().get("takenAt"):
            raise Fail(f"expected one marked dose with its moment, found {taken}")
        c.expect("1 marked in the last 24 hours", wait=8); c.snap("marked")
        c.tap("Remove", exact=True, wait=2); c.expect("Remove this dose?", wait=5); c.tap("Remove", exact=True, wait=3, nth=-1)
        wait_until(lambda: float(doc().get("stock") or 0) == 10, 20, "removing the dose did not give it back", c)
        c.expect("No dose marked yet", wait=8); c.step("one dose: 10, 9, and 10 again after removing it")
    finally:
        c.rest("DELETE", path)


def diary_private(c):
    """The diary of symptoms and mood: one private entry with what was chosen, kept out of Doctors & records and the summary for a doctor."""
    mine = lambda: [d for d in c.db("items") if d["_id"].startswith("diary_")]
    wipe = lambda: [c.rest("DELETE", f"{'users/' + UID if d['_scope'] == 'private' else 'families/' + FAMILY}/items/{d['_id']}") for d in mine()]
    wipe()
    try:
        c.launch("health_hub", extra=AUTH + LIVE_MODULES)
        c.tap_scrolling("Write today", swipes=25, wait=2)
        c.tap("Low", exact=True); c.tap("Headache", exact=True); c.snap("diary entry")
        c.tap("Save", exact=True, wait=3)
        wait_until(lambda: len(mine()) == 1, 20, "the diary entry was not saved exactly once", c)
        d = mine()[0]; c.step(f"saved: {json.dumps({k: d.get(k) for k in ('title', 'diaryMood', 'category', 'memberName', '_scope')})}")
        if d["_scope"] != "private" or d.get("diaryMood") != "Low" or "Headache" not in json.dumps(d.get("diarySymptoms")) or d.get("memberName"):
            raise Fail("the saved entry is not what was chosen, or not private", c.screen())
        s, hits = c.find_scrolling(r"Mood: Low, Headache", swipes=3)
        if not hits:
            raise Fail("the entry is not shown on Health", s)
        c.launch("health", extra=AUTH + LIVE_MODULES); s = c.snap("doctors and records")
        if s.has("Mood: Low"):
            raise Fail("PRIVACY: the diary is listed under Doctors & records, where it could be shared", s)
        c.step("one private entry, not in Doctors & records")
    finally:
        wipe()


def route_recorded(c):
    """A run recorded from the GPS, also with the screen off; what happens during a pause does not count; totals survive a killed app; one private workout, no position kept."""
    mine = lambda: [d for d in c.db("items") if d["_id"].startswith("route_")]
    wipe = lambda: [c.rest("DELETE", f"{'users/' + UID if d['_scope'] == 'private' else 'families/' + FAMILY}/items/{d['_id']}") for d in mine()]
    speed, place = 3.0, {"m": 0.0}

    def fix(v):
        out = adb("emu", "geo", "fix", "70.000000", f"{20 + place['m'] / 111195:.7f}", "10", "9", f"{v * 1.94384:.2f}")
        if "OK" not in out:
            raise Fail(f"BLOCKED (not a product defect): the emulator did not take a position: {out.strip()[:120]!r}")

    def go(seconds):
        t0, m0 = time.time(), place["m"]
        while time.time() - t0 < seconds:
            place["m"] = m0 + (time.time() - t0) * speed; fix(speed); time.sleep(0.7)

    def pause():
        """The Pause action of the notification: a page that changes every half second cannot be read or tapped by its label."""
        adb("shell", "su", "0", "am", "startservice", "-n", f"{PKG}/com.familyhub.app.fitness.RouteService", "-a", "com.familyhub.app.fitness.PAUSE_ROUTE"); time.sleep(2)
        c.expect("Run (paused)", wait=8)

    def shown():
        s = c.screen(); hit = [re.fullmatch(r"(\d+\.\d\d) km", n["text"]) for n in s.nodes]
        got = [float(h.group(1)) * 1000 for h in hit if h]
        if not got:
            raise Fail("no distance on the page", s)
        return got[0]

    kept = lambda: [x for x in adb("shell", "run-as", PKG, "find", "no_backup/routes", "-name", "*.txt").split() if x.endswith(".txt")]
    clean = lambda: (adb("shell", "am", "force-stop", PKG), adb("shell", "run-as", PKG, "rm", "-rf", "no_backup/routes", "shared_prefs/route_recording.xml"))
    wipe(); clean(); adb("emu", "sensor", "set", "pressure", "1013.25")
    adb("shell", "settings", "put", "secure", "location_mode", "3")
    for p in ("ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION", "POST_NOTIFICATIONS"):
        adb("shell", "pm", "grant", PKG, f"android.permission.{p}")
    try:
        c.launch("gym", extra=AUTH + LIVE_MODULES)
        c.tap("Plans", exact=True); c.tap_scrolling("Record a walk, run or ride", wait=2)
        c.tap("Run", exact=True); c.tap("Start", exact=True, wait=1); go(15)
        adb("shell", "input", "keyevent", "KEYCODE_SLEEP"); go(30)
        adb("emu", "sensor", "set", "pressure", "1009.65"); go(30)      # 30 m higher
        if "Recording your run" not in adb("shell", "dumpsys", "notification", "--noredact"):
            raise Fail("no notification while it records")
        adb("shell", "input", "keyevent", "KEYCODE_WAKEUP"); adb("shell", "wm", "dismiss-keyguard"); go(3)
        way = place["m"]; pause(); before = shown(); c.snap("after a minute with the screen off")
        s = c.screen(); up = [int(m.group(1)) for m in (re.fullmatch(r"About (\d+) m up, 0 m down", n["text"]) for n in s.nodes) if m]
        if not up or not 24 <= up[0] <= 36:
            raise Fail(f"30 m up were shown as {up}", s)
        c.step(f"{way:.0f} m made, most of it with the screen off; {before:.0f} m counted")
        if abs(before - way) > 40:
            raise Fail(f"the distance is wrong: {way:.0f} m made, {before:.0f} m counted")
        for _ in range(4):
            place["m"] += 200; fix(20); time.sleep(1)
        c.tap("Go on", exact=True, wait=1); go(20); pause(); after = shown()
        c.step(f"800 m during the pause, then about 60 m: {before:.0f} -> {after:.0f}")
        if not before + 20 <= after <= before + 130:
            raise Fail(f"the pause is not left out: {before:.0f} m before, {after:.0f} m after")
        # The totals are written when it pauses; the app is then killed.
        stored = adb("shell", "run-as", PKG, "cat", "shared_prefs/route_recording.xml")
        # kind; metres; ms without GPS; ms recorded; time of each km; metres up and down: nothing else may be in it.
        if not re.search(r">RUN;[\d.]+;\d+;\d+;[\d,]*;[\d.,]*<", stored) or re.search(r"\b(lat|lng|lon)\b", stored):
            raise Fail(f"PRIVACY or loss: unexpected stored recording: {stored[:300]!r}")
        c.launch("gym", extra=AUTH + LIVE_MODULES); c.tap("Plans", exact=True); c.tap_scrolling("Go on with your recording", wait=2)
        c.expect("Run (paused)")
        if shown() != after:
            raise Fail(f"the recording changed when the app was killed: {after} -> {shown()}")
        if c.screen().has("stopped this recording by itself"):
            raise Fail("a pause made by the person is called a stop by the phone", c.screen())
        # Closed while it records: at most the last 15 seconds are lost, and the page says who stopped it.
        c.tap("Go on", exact=True, wait=1); go(20); adb("shell", "am", "force-stop", PKG); time.sleep(1)
        c.launch("gym", extra=AUTH + LIVE_MODULES); c.tap("Plans", exact=True); c.tap_scrolling("Go on with your recording", wait=2)
        c.expect("Run (paused)"); c.expect("stopped this recording by itself"); c.snap("stopped by the phone")
        if shown() < after:
            raise Fail(f"closing the app took metres away: {after} -> {shown()}")
        after = shown(); c.step(f"closed while recording: {after:.0f} m are still there, and the page says so")
        c.tap_scrolling("Finish and save", wait=3)
        wait_until(lambda: len(mine()) == 1, 20, "the run was not saved exactly once", c)
        d = mine()[0]; c.step(f"saved: {json.dumps({k: d.get(k) for k in ('activity', 'minutes', 'notes', '_scope')})}")
        if d["_scope"] != "private" or d.get("activity") != "Run" or f"{after / 1000:.2f} km" not in d.get("notes", "") or {"lat", "lng"} & set(d):
            raise Fail("the saved run is not what was shown, or not private")
        if kept():
            raise Fail(f"PRIVACY: a route was kept although that is off: {kept()}")
        c.launch("gym", extra=AUTH + LIVE_MODULES); c.tap("Plans", exact=True); c.tap_scrolling("Record a walk, run or ride", wait=2)
        # Routes are kept only once the owner has decided. RouteLineTest holds the constant; here the page itself is asked.
        if not c.screen().has("Keep my route on this phone"):
            c.expect("not where you were", wait=5)
            if {"lat", "lng", "points", "route"} & set(d) or re.search(r"\b(20\.0\d{3,}|70\.0\d*)", json.dumps(d)):
                raise Fail(f"PRIVACY: the saved workout holds a place: {sorted(d)}")
            c.step("no switch, no route file, no place in the saved run"); return
        # The same again with the route kept on the phone.
        c.tap("Keep my route on this phone", wait=1); c.tap("Run", exact=True); c.tap("Start", exact=True, wait=1); go(30); pause()
        c.expect("The route is kept on this phone only"); c.tap_scrolling("Finish and save", wait=3)
        wait_until(lambda: len(mine()) == 2, 20, "the second run was not saved exactly once", c)
        if len(kept()) != 1 or len(adb("shell", "run-as", PKG, "cat", kept()[0]).splitlines()) < 5:
            raise Fail(f"the route was not kept: {kept()}")
        # The names of all fields, and any made-up coordinate in a value
        for d in mine():
            if {"lat", "lng", "points", "route"} & set(d) or re.search(r"\b(20\.0\d{3,}|70\.0\d*)", json.dumps(d)):
                raise Fail(f"PRIVACY: the saved workout holds a place: {sorted(d)}")
        c.launch("gym", extra=AUTH + LIVE_MODULES); c.tap("Plans", exact=True); c.tap_scrolling("Record a walk, run or ride", wait=2)
        c.tap_scrolling("Run, ", exact=False, wait=2); c.expect("Replay"); c.snap("kept route")
        c.tap_scrolling("Delete this route", wait=2); c.tap("Delete", exact=True, wait=2)
        if kept():
            raise Fail("the deleted route is still on the phone")
        c.step("off: no route kept; on: one route, only on the phone; deleted when asked")
        # The app is ended while it records: it says so afterwards.
        c.launch("gym", extra=AUTH + LIVE_MODULES); c.tap("Plans", exact=True); c.tap_scrolling("Record a walk, run or ride", wait=2)
        c.tap("Run", exact=True); c.tap("Start", exact=True, wait=1); go(20)
        c.launch("gym", extra=AUTH + LIVE_MODULES); c.tap("Plans", exact=True); c.tap_scrolling("Go on with your recording", wait=2)
        c.expect("The phone stopped this recording by itself", wait=8)
    finally:
        adb("shell", "input", "keyevent", "KEYCODE_WAKEUP"); wipe(); clean()


def food_barcode(c):
    """A packaged food by its barcode: a wrong number asks for nothing; the real lookup is saved only after Add, private, with the calories of the amount eaten."""
    mine = lambda: [d for d in c.db("items") if "Barcode 3017620422003" in str(d.get("notes"))]
    wipe = lambda: [c.rest("DELETE", f"{'users/' + UID if d['_scope'] == 'private' else 'families/' + FAMILY}/items/{d['_id']}") for d in mine()]
    wipe()
    try:
        c.launch("food", extra=AUTH + LIVE_MODULES); c.tap("Add from a barcode", exact=True, wait=2)
        c.expect("Only the barcode number is sent", wait=5); c.snap("barcode dialog")
        c.fill("Barcode number", "3017620422004"); c.tap("Look up", exact=True, wait=2)
        c.expect("not a complete barcode number", wait=5)
        c.fill("Barcode number", "B08VTCXVQY", clear=True); c.tap("Look up", exact=True, wait=2)
        c.expect("shop's own label", wait=5); c.snap("shop label")
        c.fill("Barcode number", "3017620422003", clear=True); c.tap("Look up", exact=True, wait=4)
        found = lambda: c.screen().has("How much you ate")
        for _ in range(10):
            if found() or c.screen().has("Could not reach") or c.screen().has("does not know"):
                break
            time.sleep(2)
        if not found():
            # A public service outside our control: said in the log, not a failure of the app.
            c.snap("no answer"); c.step("NOT CHECKED: Open Food Facts did not answer from this runner; only the checks before the request ran")
            return
        c.snap("found"); c.expect("Data from Open Food Facts")
        # Turning the phone keeps the product and does not ask the service again.
        adb("shell", "settings", "put", "system", "accelerometer_rotation", "0")
        adb("shell", "settings", "put", "system", "user_rotation", "1"); time.sleep(4)
        adb("shell", "settings", "put", "system", "user_rotation", "0"); time.sleep(4)
        c.expect("How much you ate", wait=6); c.snap("after turning")
        if mine():
            raise Fail("saved before Add was tapped")
        per100 = next((int(m.group(1)) for n in c.screen().nodes for m in [re.match(r"(\d+) kcal in 100", n["text"] or "")] if m), None)
        c.fill("How much you ate (g or ml)", "200"); c.snap("amount")
        shown = next((n["text"] for n in c.screen().nodes if (n["text"] or "").startswith("In what you ate:")), ""); c.tap("Add to diary", exact=True, wait=3)
        wait_until(lambda: len(mine()) == 1, 20, "the food was not saved exactly once", c)
        d = mine()[0]; c.step(f"saved: {json.dumps({k: d.get(k) for k in ('title', 'meal', 'kcal', 'notes', '_scope')})} (screen: {per100} kcal in 100)")
        if d["_scope"] != "private" or not d.get("title"):
            raise Fail("the entry is not private, or has no name")
        if per100 is not None and abs(float(d.get("kcal") or -10) - per100 * 2) > 2:
            raise Fail(f"the calories are not those of 200: {d.get('kcal')} for {per100} in 100")
        # What the box showed for the amount eaten is what the meal keeps.
        keep = {"Protein": d.get("proteinG"), "carbs": d.get("carbsG"), "fat": d.get("fatG")}; c.step(f"saved values: {keep}; shown: {shown}")
        if not shown:
            c.step("NOT CHECKED: the database gave no protein, carbs or fat for this product now")
        for name, grams in re.findall(r"(Protein|carbs|fat) ([0-9.]+) g", shown, re.I):
            key = next(k for k in keep if k.lower() == name.lower())
            if keep[key] is None or abs(float(keep[key]) - float(grams)) > 0.05:
                raise Fail(f"{name} was shown as {grams} g and saved as {keep[key]}")
    finally:
        adb("shell", "settings", "put", "system", "user_rotation", "0")
        wipe()


def food_by_hand(c):
    """Fresh food without a product barcode, written down from the same box: private, with the calories as typed."""
    mine = lambda: [d for d in c.db("items") if d.get("title") == "QA grapes"]
    wipe = lambda: [c.rest("DELETE", f"{'users/' + UID if d['_scope'] == 'private' else 'families/' + FAMILY}/items/{d['_id']}") for d in mine()]
    wipe()
    try:
        c.launch("food", extra=AUTH + LIVE_MODULES); c.tap("Add from a barcode", exact=True, wait=2)
        c.tap("No barcode? Add by hand", exact=True, wait=2); c.snap("by hand")
        c.fill("Food", "QA grapes"); c.fill("Calories (kcal, optional)", "104")
        c.fill("How much you ate (g or ml)", "150"); c.snap("filled in")   # the amount comes last: the calories must stay
        c.tap("Add to diary", exact=True, wait=3)
        wait_until(lambda: len(mine()) == 1, 20, "the food was not saved exactly once", c)
        d = mine()[0]; c.step(f"saved: {json.dumps({k: d.get(k) for k in ('title', 'meal', 'kcal', 'notes', '_scope')})}")
        if d["_scope"] != "private" or float(d.get("kcal") or 0) != 104 or d.get("notes") != "150 g or ml.":
            raise Fail("the entry is not private, or not what was typed")
    finally:
        wipe()


def macros(c):
    """Protein, carbs and fat of today's meals: unknown is said and not counted as zero; typed for one meal, beside an own target."""
    now = int(time.time() * 1000); rows = {"qa_macro_a": ("QA dal", {"proteinG": 12.5, "carbsG": 40, "fatG": 3}), "qa_macro_b": ("QA roti", {})}
    path = lambda i: f"users/{UID}/items/{i}"
    row = lambda i: next((d for d in c.db("items", "private") if d["_id"] == i), {})
    try:
        for i, (title, more) in rows.items():
            if c.rest("PATCH", path(i), {"type": "food", "title": title, "meal": "Lunch", "kcal": 200, "kcalText": "200 kcal", "dateMillis": now, "memberUid": UID, "visibility": "Only me",
                                         "isDeleted": False, "createdByUid": UID, "createdAt": now, "updatedAt": now, **more}) != 200:
                raise Fail("harness: could not seed the meals")
        c.launch("food", extra=AUTH + LIVE_MODULES); s, hits = c.find_scrolling("Protein: 12.5 g, not known for 1 meal", swipes=6)
        if not hits:
            raise Fail("the protein of today is not shown, or the unknown meal is not named", s)
        c.tap("Show the meals", exact=True, wait=2); c.tap_scrolling("Values of QA roti", swipes=4, wait=2)
        c.fill("Protein (g)", "6"); c.fill("Carbs (g)", "30"); c.tap("Save", exact=True, wait=3)
        wait_until(lambda: float(row("qa_macro_b").get("proteinG") or 0) == 6, 20, "the typed protein was not saved", c)
        d = row("qa_macro_b")
        if float(d.get("carbsG") or 0) != 30 or d.get("fatG") is not None or float(d.get("kcal") or 0) != 200 or d.get("title") != "QA roti":
            raise Fail(f"saved something else, or changed the meal: {d}")
        c.expect("Protein: 18.5 g"); c.expect("Fat: 3 g, not known for 1 meal"); c.step("typed for one meal; the fat left empty stays unknown")
        c.tap("My targets", exact=True, wait=2); c.fill("Protein (g)", "60"); c.tap("Save", exact=True, wait=2)
        c.expect("Protein: 18.5 g of 60 g"); c.snap("macros"); c.step("beside the own target")
        c.tap("My targets", exact=True, wait=2); c.fill("Protein (g)", "", clear=True); c.tap("Save", exact=True, wait=2)
    finally:
        for i in rows: c.rest("DELETE", path(i))


def meal_again(c):
    """An earlier meal added again: one new private entry of today with the same values; the old one stays as it was."""
    now = int(time.time() * 1000); old = now - 5 * 86_400_000
    mine = lambda: [d for d in c.db("items") if d.get("title") == "QA khichdi"]
    wipe = lambda: [c.rest("DELETE", f"{'users/' + UID if d['_scope'] == 'private' else 'families/' + FAMILY}/items/{d['_id']}") for d in mine()]
    wipe()
    try:
        if c.rest("PATCH", f"users/{UID}/items/qa_again", {"type": "food", "title": "QA khichdi", "meal": "Dinner", "kcal": 310, "kcalText": "310 kcal", "proteinG": 11.5, "dateMillis": old, "memberUid": UID,
                                                          "visibility": "Only me", "isDeleted": False, "createdByUid": UID, "createdAt": old, "updatedAt": old}) != 200:
            raise Fail("harness: could not seed the meal")
        c.launch("food", extra=AUTH + LIVE_MODULES); c.tap_scrolling("Add an earlier meal again", swipes=4, wait=2); c.fill("Search your meals", "khichdi"); c.snap("earlier meals")
        c.tap("Add QA khichdi again", exact=True, wait=3); wait_until(lambda: len(mine()) == 2, 20, "the meal was not added exactly once", c)
        new = next(d for d in mine() if d["_id"] != "qa_again"); first = next(d for d in mine() if d["_id"] == "qa_again")
        if new["_scope"] != "private" or float(new.get("kcal") or 0) != 310 or float(new.get("proteinG") or 0) != 11.5 or new.get("meal") != "Dinner" or new.get("kcalText") != "310 kcal" or abs(int(new["dateMillis"]) - now) > 86_400_000:
            raise Fail(f"the new entry is not the same meal of today, or not private: {new}")
        if int(first["dateMillis"]) != old:
            raise Fail("the earlier meal was changed")
        c.step("one new private entry of today with the same values; the earlier one is unchanged")
    finally:
        wipe()


def bmi_history(c):
    """BMI over time from the noted weights and the height in the profile: the last weight of each month, with the numbers only."""
    now = int(time.time() * 1000); day = 86_400_000; ids = ("qa_bmi_old", "qa_bmi_new")   # the sample profile of the test screen is 165 cm tall
    try:
        for i, back, kg in ((ids[0], 70, "80"), (ids[1], 1, "72")):
            if c.rest("PATCH", f"users/{UID}/items/{i}", {"type": "vital", "kind": "Weight (kg)", "value": kg, "dateMillis": now - back * day, "memberUid": UID, "visibility": "Only me",
                                                         "isDeleted": False, "createdByUid": UID, "createdAt": now, "updatedAt": now}) != 200:
                raise Fail("harness: could not seed the weights")
        c.launch("health_hub", extra=AUTH + LIVE_MODULES); c.tap_scrolling("BMI over time", swipes=30, wait=2)
        c.expect("The last weight of each month"); s = c.snap("bmi history"); texts = [n["text"] or "" for n in s.nodes]
        lines = [t for t in texts if ": BMI " in t]
        if len(lines) != 2 or not lines[0].endswith(": BMI 26.4, 72.0 kg") or not lines[1].endswith(": BMI 29.4, 80.0 kg"):
            raise Fail(f"not the two months with their values, newest first: {lines}", s)
        if any(re.search(r"overweight|obese|underweight|healthy|normal", t, re.I) for t in texts):
            raise Fail("the page judges the number", s)
        c.step("two months with their values, newest first, and no judgement")
    finally:
        for i in ids: c.rest("DELETE", f"users/{UID}/items/{i}")


def tick_lists(c):
    """A trip's packing list and the steps of a task, ticked in the list: one line changes, also when someone else added one meanwhile."""
    now = int(time.time() * 1000); fam = {"isDeleted": False, "createdByUid": UID, "createdAt": now, "updatedAt": now}
    trip, task = f"families/{FAMILY}/trips/qa_tick", f"families/{FAMILY}/tasks/qa_tick"
    def text(col, key): return next((d.get(key) for d in c.db(col) if d["_id"] == "qa_tick"), None)
    def until(col, key, want): wait_until(lambda: text(col, key) == want, 20, f"{key} is not {want!r}", c)
    try:
        if c.rest("PATCH", trip, {**fam, "destination": "QA Goa", "startDateMillis": now + 5 * 86_400_000, "endDateMillis": now + 8 * 86_400_000, "packingNotes": "Passport\n[x] Charger", "updatedByUid": "qa_other"}) != 200 \
                or c.rest("PATCH", task, {**fam, "type": "TASK", "title": "QA paint room", "isCompleted": False}) != 200:
            raise Fail("harness: could not seed the trip and the task")
        c.launch("travel", extra=AUTH + LIVE_MODULES); c.tap_scrolling("Packing list: 1 of 2", swipes=6, wait=2); c.snap("packing list")
        if c.rest("PATCH", trip + "?updateMask.fieldPaths=packingNotes", {"packingNotes": "Hat\nPassport\n[x] Charger"}) != 200:
            raise Fail("harness: could not add the other person's line")
        c.tap("Passport", exact=True, wait=2); until("trips", "packingNotes", "Hat\n[x] Passport\n[x] Charger")
        if text("trips", "updatedByUid") != UID: raise Fail("the tick does not say who made it, so an open form would not ask before replacing it")
        c.step("a tick changes its own line; the line someone else added stays")
        c.launch("household", extra=AUTH + LIVE_MODULES); c.tap_scrolling("Add steps", swipes=6, wait=2)
        c.fill("Add to the list", "Buy paint"); c.tap("Add", exact=True, wait=2); until("tasks", "steps", "Buy paint")
        c.fill("Add to the list", "Move sofa"); c.tap("Add", exact=True, wait=2); until("tasks", "steps", "Buy paint\nMove sofa")
        c.tap("Buy paint", exact=True, wait=2); until("tasks", "steps", "[x] Buy paint\nMove sofa"); c.snap("task steps")
        c.tap("Remove Move sofa", exact=True, wait=2); until("tasks", "steps", "[x] Buy paint")
        c.tap("Close", exact=True, wait=2); c.expect("Steps: 1 of 1")
        if next(d for d in c.db("tasks") if d["_id"] == "qa_tick").get("isCompleted"):
            raise Fail("the task itself was marked done")
        c.step("steps added, ticked and removed; the task itself stays open")
    finally:
        c.rest("DELETE", trip); c.rest("DELETE", task)


def journal(c):
    """An entry in the own journal: private, out of the family's notes, found by search, changed, and in Recently deleted after deleting."""
    mine = lambda: [d for d in c.db("items") if str(d["_id"]).startswith("journal_")]
    wipe = lambda: [c.rest("DELETE", f"{'users/' + UID if d['_scope'] == 'private' else 'families/' + FAMILY}/items/{d['_id']}") for d in mine()]
    wipe()
    try:
        c.launch("notes", extra=AUTH + LIVE_MODULES); c.tap("Write in my journal", exact=True, wait=2); c.tap("Good", exact=True)
        c.fill("What happened today?", "QA walked by the river"); c.snap("journal entry"); c.tap("Save", exact=True, wait=3)
        wait_until(lambda: len(mine()) == 1, 20, "the entry was not saved exactly once", c)
        d = mine()[0]
        if d["_scope"] != "private" or d.get("type") != "note" or d.get("category") != "Journal" or d.get("journalMood") != "Good" or d.get("notes") != "QA walked by the river":
            raise Fail(f"the entry is not private or not what was written: {d}")
        s = c.snap("notes with journal")
        if any("QA walked" in (n["text"] or "") for n in s.nodes): raise Fail("the entry is shown among the notes", s)
        c.step("saved only for the writer and not shown among the notes")
        c.tap("Read (1)", exact=True, wait=2); c.fill("Search your journal", "river"); c.tap("QA walked by the river", exact=True, wait=2)
        c.tap("Low", exact=True); c.tap("Save", exact=True, wait=3); wait_until(lambda: [x.get("journalMood") for x in mine()] == ["Low"], 20, "the change was not saved on the same entry", c)
        c.step("found by search and changed")
        c.tap("QA walked by the river", exact=True, wait=2); c.tap_scrolling("Delete this entry", swipes=3, wait=2); c.tap("Delete", exact=True, wait=3)
        wait_until(lambda: not mine(), 20, "the entry is still there", c)
        if not any(str(x["_id"]) == f"items__{d['_id']}" for x in c.db_path(f"users/{UID}/deleted")):
            raise Fail("the deleted entry does not wait in Recently deleted")
        c.step("deleted; it waits in Recently deleted")
    finally:
        wipe(); [c.rest("DELETE", f"users/{UID}/deleted/{x['_id']}") for x in c.db_path(f"users/{UID}/deleted") if "journal_" in x["_id"]]


def utility_bills(c):
    """Two payments to one biller: the last one beside the one before, and the list of all of them. Nothing is written."""
    now = int(time.time() * 1000); day = 86_400_000; ids = {"qa_util_a": (1, 1840.5), "qa_util_b": (32, 1500.25)}
    try:
        for i, (back, inr) in ids.items():
            if c.rest("PATCH", f"families/{FAMILY}/expenses/{i}", {"type": "BILL", "title": "QAPOWER", "category": "Utilities", "amountInr": inr, "isPaid": True, "dateMillis": now - back * day,
                                                                   "isDeleted": False, "createdByUid": UID, "createdAt": now, "updatedAt": now}) != 200:
                raise Fail("harness: could not seed the bills")
        c.launch("recurring", extra=AUTH + LIVE_MODULES); c.expect("Utility bills"); c.expect("₹340.25 more than the one before"); c.snap("utility bills")
        c.tap("QAPOWER", exact=True, wait=2); c.expect("Last 12 months: ₹3,340.75"); c.snap("one biller")
        c.step("the last bill beside the one before, and the sum of the year")
    finally:
        for i in ids: c.rest("DELETE", f"families/{FAMILY}/expenses/{i}")


def parking(c):
    """Where I parked: the phone's position with a note, kept over a restart of the app; with the location off the note alone is kept."""
    import threading
    clean = lambda: (adb("shell", "am", "force-stop", PKG), adb("shell", "run-as", PKG, "rm", "-f", "shared_prefs/parking.xml"))
    stop = threading.Event()
    def fixes():
        while not stop.is_set(): adb("emu", "geo", "fix", "77.5946", "12.9716"); time.sleep(1)
    clean(); adb("shell", "settings", "put", "secure", "location_mode", "3")
    for p in ("ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"): adb("shell", "pm", "grant", PKG, f"android.permission.{p}")
    t = threading.Thread(target=fixes, daemon=True); t.start()
    try:
        c.launch("vehicles", extra=AUTH + LIVE_MODULES); c.fill("Level, pillar or landmark (optional)", "Level B2 pillar 14"); c.tap("I parked here", exact=True, wait=4)
        wait_until(lambda: c.screen().find("Show on map"), 40, "no position was kept", c)
        c.expect("Level B2 pillar 14"); c.expect("Position within about"); c.snap("parked")
        kept = adb("shell", "run-as", PKG, "cat", "shared_prefs/parking.xml")
        if "12.97" not in kept or "77.59" not in kept: raise Fail(f"not the position of the phone: {kept}")
        adb("shell", "am", "force-stop", PKG); c.launch("vehicles", extra=AUTH + LIVE_MODULES); c.expect("Level B2 pillar 14"); c.expect("Show on map")
        c.step("the position and the note are kept, also after the app was closed")
        c.tap("I found it, forget it", exact=True, wait=2); c.expect("I parked here")
        if "12.97" in adb("shell", "run-as", PKG, "cat", "shared_prefs/parking.xml"): raise Fail("the position is still on the phone")
        adb("shell", "settings", "put", "secure", "location_mode", "0"); time.sleep(1)
        c.tap("I parked here", exact=True, wait=3); c.expect("Write the level or a landmark"); c.snap("location off")
        c.fill("Level, pillar or landmark (optional)", "near gate 3"); c.tap("I parked here", exact=True, wait=3); c.expect("near gate 3"); c.expect("only your note")
        c.step("forgotten on request; without a location the note alone is kept, and it is said")
    finally:
        stop.set(); t.join(5); adb("shell", "settings", "put", "secure", "location_mode", "3"); clean()


def repeat_edit(c):
    """One day of a daily reminder: ticked, skipped, brought back, changed; then changed from a day on, which adds one continuation."""
    import datetime
    now = int(time.time() * 1000); rid = "qa_repeat"; path = f"users/{UID}/items/{rid}"
    today = datetime.date.fromisoformat(adb("shell", "date", "+%Y-%m-%d").strip())
    key = lambda n: (today + datetime.timedelta(days=n)).strftime("%Y%m%d")
    label = lambda n: (lambda d: f"{d:%a} {d.day} {d:%b}")(today + datetime.timedelta(days=n))
    mine = lambda: {d["_id"]: d for d in c.db("items", "private") if d["_id"].startswith(rid)}
    def ex(n):
        days = ((mine().get(rid) or {}).get("exceptions") or {}).get("fields") or {}
        fields = (days.get(key(n)) or {}).get("mapValue", {}).get("fields") or {}
        return {k: next(iter(v.values())) for k, v in fields.items()}
    def open_day(n):
        c.launch("reminders", extra=AUTH + LIVE_MODULES); c.tap_scrolling("QA daily", wait=2)
        c.expect("Edit all days", wait=5); s, hits = c.find_scrolling(re.escape(label(n)) + " .*", swipes=6)
        if not hits:
            raise Fail(f"{label(n)} is not in the list of days", s)
        c.tap(hits[0]["text"], exact=True, wait=2)
    try:
        if c.rest("PATCH", path, {"type": "reminder", "title": "QA daily", "dateMillis": now - 9 * 86400000, "time": "23:50", "repeat": "Daily", "done": False,
                                  "isDeleted": False, "createdByUid": UID, "createdAt": now, "updatedAt": now}) != 200:
            raise Fail("harness: could not seed the reminder")
        open_day(1); c.snap("days"); c.tap_scrolling("Skip this day", wait=2)
        wait_until(lambda: ex(1).get("deleted") in (True, "true"), 20, "the skipped day was not saved", c); c.expect(f"{label(1)} • Skipped", wait=5)
        c.step("one day skipped"); c.snap("skipped")
        open_day(1); c.tap_scrolling(f"Bring {label(1)} back", wait=2)
        wait_until(lambda: not ex(1).get("deleted"), 20, "the day was not brought back", c); c.step("brought back")
        open_day(2); c.fill("Title", "QA changed", clear=True); c.tap_scrolling("Change this day only", wait=2)
        wait_until(lambda: ex(2).get("title") == "QA changed", 20, "the change of one day was not saved", c)
        if mine()[rid].get("title") != "QA daily" or len(mine()) != 1:
            raise Fail("changing one day changed the whole reminder")
        c.step("one day changed, the others not"); c.snap("changed")
        open_day(4); c.fill("Title", "QA later", clear=True); c.tap_scrolling("Change from this day on", wait=2)
        wait_until(lambda: len(mine()) == 2, 20, "the continuation was not saved", c)
        new = mine().get(f"{rid}_f{key(4)}") or {}
        if new.get("title") != "QA later" or new.get("repeat") != "Daily" or not mine()[rid].get("repeatUntil") or new.get("createdByUid") != UID:
            raise Fail(f"the reminder was not split correctly: {new}")
        c.step("changed from a day on: the old one ends, one new one goes on")
        c.launch("reminders", extra=AUTH + LIVE_MODULES); c.expect("QA daily", wait=5); c.expect("QA later"); c.snap("list")
        if c.screen().find("overdue by 9d"):
            raise Fail("a repeating reminder is called overdue from its first date")
    finally:
        for i in mine():
            c.rest("DELETE", f"users/{UID}/items/{i}")


def repeat_alarm(c):
    """Real alarms: a day with its own text rings with it, a skipped day stays silent; Done and the tick box finish one day, never the series."""
    import datetime
    day = datetime.date.fromisoformat(adb("shell", "date", "+%Y-%m-%d").strip()) + datetime.timedelta(days=1)
    key = f"{day:%Y%m%d}"; ids = ("qa_rep_plain", "qa_rep_own", "qa_rep_skip")
    first = (int(time.time()) - 8 * 86400) * 1000
    row = lambda i: next((d for d in c.db("items", "private") if d["_id"] == i), {})
    shows = lambda t: _notif_present(t)
    base = {"type": "reminder", "dateMillis": first, "time": "10:30", "repeat": "Daily", "done": False, "isDeleted": False, "createdByUid": UID}
    try:
        _seed_h2_scope(c)
        adb("shell", "cmd", "appops", "set", PKG, "SCHEDULE_EXACT_ALARM", "allow")
        # The clock first: reminders seeded before 10:30 of the day before also have a rightful alarm for that day, and it would ring at the jump.
        adb("shell", "am", "force-stop", PKG); _clock(f"{day} 10:20:00")
        own = {"plain": {}, "own": {"exceptions": {key: {"title": "QA own text"}}}, "skip": {"exceptions": {key: {"deleted": True}}}}
        for i in ids:
            if c.rest("PATCH", f"users/{UID}/items/{i}", {**base, "title": i.replace("_", " "), **own[i[7:]]}) != 200:
                raise Fail("harness: could not seed the reminders")
        adb("logcat", "-c")
        c.launch("home", extra=AUTH + ("--es", "h2_alarm", f"users/{UID}/items/qa_rep", "--es", "h2_slot", "reminders", "--es", "h2_family", FAMILY))
        wait_until(lambda: _h2_marker("QA_H2_ALARM_SET"), 40, "the reminders were not planned", c)
        adb("shell", "input", "keyevent", "KEYCODE_HOME"); time.sleep(1)
        early = [t for t in ("qa rep plain", "QA own text", "qa rep skip") if shows(t)]
        if early:
            raise Fail(f"rang before its time: {early}", c.screen())
        _clock(f"{day} 10:29:50")
        wait_until(lambda: shows("qa rep plain"), 120, "an ordinary repeating reminder did not ring", c)
        wait_until(lambda: shows("QA own text"), 60, "the day with its own text did not ring with it", c)
        c.step("the ordinary one rang, and the changed one with that day's text")
        end = time.time() + 60
        while time.time() < end:
            if shows("qa rep skip"):
                raise Fail("a skipped day rang", c.screen())
            time.sleep(3)
        c.step("the skipped day stayed silent")
        c.launch("reminders", extra=AUTH + LIVE_MODULES); s, hits = c.find_scrolling("qa rep plain", swipes=8)
        if not hits:
            raise Fail("the reminder is not in the list", s)
        x1, y1, x2, y2 = hits[0]["b"]
        near = [n for n in s.nodes if n["cls"] == "CheckBox" and n["b"][2] <= x1 + 5 and n["b"][1] <= y2 + 120 and n["b"][3] >= y1]
        if not near:
            raise Fail("no tick box beside the reminder", s)
        x, y = s.center(near[0]); adb("shell", "input", "tap", str(x), str(y)); time.sleep(2)
        wait_until(lambda: row("qa_rep_plain").get("lastDoneSlot") == f"{key}_1030", 20, "the tick was not saved for today", c)
        if row("qa_rep_plain").get("done") in (True, "true"):
            raise Fail("the tick ended the whole reminder")
        c.snap("ticked"); c.step("the tick finished today only")
    finally:
        for i in ids:
            c.rest("DELETE", f"users/{UID}/items/{i}")
        _clock()


def icon_shortcuts(c):
    """Android itself lists the four long-press entries, and each opens the app without a crash (signed out, so on the welcome page)."""
    c.launch("home", store="none")      # Android reads the entries of an app when it is first used
    listed = adb("shell", "cmd", "shortcut", "get-shortcuts", "--user", "0", "--flags", "2", PKG, timeout=30) + adb("shell", "dumpsys", "shortcut", timeout=30)
    missing = [i for i in ("sos", "ask", "money", "shopping") if not re.search(r"\bid=" + i + r"\b", listed)]
    if missing:
        at = listed.find(PKG)
        raise Fail(f"Android does not list these entries of the icon: {missing}; it says: " + " ".join(listed[max(at, 0):at + 700].split()))
    c.step("Android lists SOS, Ask SARAH, Transactions and Shopping")
    for route in ("ai_home", "transactions", "shopping"):
        adb("shell", "am", "force-stop", PKG); adb("logcat", "-c")
        adb("shell", "am", "start", "-W", "-a", "android.intent.action.VIEW", "-n", f"{PKG}/.MainActivity", "--es", "open_route", route, timeout=60); time.sleep(5)
        if not adb("shell", "pidof", PKG).strip() or "FATAL EXCEPTION" in adb("logcat", "-d", "-s", "AndroidRuntime:E", timeout=30):
            raise Fail(f"the app did not stay open for {route}", c.screen())
    c.snap("opened"); c.step("each entry opens the app")


def fuel_log(c):
    """Two full tanks give the mileage; a meter that goes back is refused; an entry can be removed. Kept in the vehicle's own record."""
    now = int(time.time() * 1000); path = f"users/{UID}/items/qa_car"
    def fuel():
        car = next((d for d in c.db("items", "private") if d["_id"] == "qa_car"), {})
        return {k: {a: next(iter(b.values())) for a, b in v["mapValue"]["fields"].items()} for k, v in ((car.get("fuel") or {}).get("fields") or {}).items()}
    def add(amount, paid, km):
        c.launch("vehicles", extra=AUTH + LIVE_MODULES); s, hits = c.find_scrolling("QA car", swipes=4)
        if not hits:
            raise Fail("the vehicle is not on the fuel card", s)
        y = c.screen().center(hits[-1])[1]
        buttons = sorted(c.screen().find("Add fuel", True), key=lambda n: abs(c.screen().center(n)[1] - y))
        if not buttons:
            raise Fail("no Add fuel button", c.screen())
        x, y = c.screen().center(buttons[0]); adb("shell", "input", "tap", str(x), str(y)); time.sleep(2); c.expect("Add fuel: QA car", wait=5)
        c.fill("How much (L)", amount); c.fill("Paid (₹)", paid); c.fill("Meter reading (km)", km); c.tap("Save", exact=True, wait=3)
    try:
        if c.rest("PATCH", path, {"type": "vehicle", "title": "QA car", "category": "Car", "isDeleted": False, "createdByUid": UID, "createdAt": now, "updatedAt": now,
                                  "fuel": {"first": {"at": now - 20 * 86400000, "qty": 30.0, "inr": 3000.0, "km": 1000.0, "full": True, "missed": False}}}) != 200:
            raise Fail("harness: could not seed the vehicle")
        add("25", "2500", "900"); c.expect("The meter was already at 1,000 km before this day.", wait=5)
        if len(fuel()) != 1:
            raise Fail("a meter that went back was saved")
        c.step("a meter going back is refused"); c.tap("Cancel", exact=True)
        add("25", "2500", "1500"); wait_until(lambda: len(fuel()) == 2, 20, "the fuel was not saved exactly once", c)
        new = next(v for k, v in fuel().items() if k != "first")
        if float(new.get("qty", 0)) != 25 or float(new.get("inr", 0)) != 2500 or float(new.get("km", 0)) != 1500 or new.get("full") is not True:
            raise Fail(f"saved something else than was typed: {new}")
        c.expect("20.0 km/L · last 20.0", wait=8); c.snap("mileage"); c.step("500 km on 25 litres is shown as 20.0 km/L")
        s = c.screen(); x, y = s.center(s.find("20.0 km/L · last 20.0")[0]); adb("shell", "input", "tap", str(x), str(y)); time.sleep(2)
        s, hits = c.find_scrolling(r".*25\.0 L.*1,500 km.*", swipes=4)
        if not hits or not c.screen().find("Running cost: ₹5.0 a km"):
            raise Fail("the entry or the running cost is not shown", c.screen())
        c.tap(hits[0]["text"], exact=True, wait=2); c.tap_scrolling("Remove this entry", wait=1); c.tap("Tap again to remove it", exact=True, wait=2)
        wait_until(lambda: list(fuel()) == ["first"], 20, "the entry was not removed", c); c.step("removed after a second tap")
    finally:
        c.rest("DELETE", path)


def saved_articles(c):
    """A page is shown as clean text, kept, and still opens after a restart without a connection; a private tab offers no saving."""
    import http.server, threading
    body = "".join(f"<p>QA paragraph {i}. This sentence is here so that the page has enough words to be worth reading.</p>" for i in range(6))
    page = f"<html><head><title>QA article</title></head><body><nav><ul><li>QA menu link</li></ul></nav><article><h1>QA article</h1>{body}<form><p>QA form text</p><input value='QA typed'></form></article><footer><p>QA footer</p></footer></body></html>".encode()
    class Page(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.end_headers()
            self.wfile.write(page if self.path == "/a" else b"<html><title>Short</title><body><p>Hi</p></body></html>")
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(("0.0.0.0", 8123), Page); threading.Thread(target=srv.serve_forever, daemon=True).start()
    def go(path):
        url = f"http://10.0.2.2:8123/{path}"
        for _ in range(1):      # no second try: the address field once ignored typing after the first address
            time.sleep(4); s = c.screen(); box = [n for n in s.nodes if n["cls"] == "EditText"]
            if not box:
                raise Fail("no address field", s)
            x, y = s.center(box[0]); adb("shell", "input", "tap", str(x), str(y)); time.sleep(1)
            adb("shell", "input", "keyevent", "KEYCODE_MOVE_END"); adb("shell", "input", "keyevent", *(["KEYCODE_DEL"] * 90)); time.sleep(0.5)
            adb("shell", "input", "text", url); time.sleep(1)
            if any(n["cls"] == "EditText" and n["text"] == url for n in c.screen().nodes):
                break
        else:
            raise Fail("harness: the address could not be typed", c.screen())
        # Opening an address closes the keyboard by itself. No Back key here: with the keyboard already gone it would leave the page.
        adb("shell", "input", "keyevent", "KEYCODE_ENTER"); time.sleep(4)
        wait_until(lambda: not c.keyboard_up(), 10, "the keyboard stays open after an address was opened", c)
        text = "QA paragraph 0." if path == "a" else "Hi"
        wait_until(lambda: any(n["cls"] == "EditText" and n["text"] == f"10.0.2.2:8123/{path}" for n in c.screen().nodes) and c.screen().has(text), 20, f"the page /{path} did not open", c)
    def menu(item, wait=3):
        c.tap("Browser menu", exact=True, wait=1); c.tap_scrolling(item, wait=wait)
    def clean(s):
        for t in ("QA menu link", "QA form text", "QA typed", "QA footer"):
            if s.has(t):
                raise Fail(f"'{t}' is not part of the article", s)
    # The emulator's old WebView cannot wipe an earlier account's web data, so the app rightly keeps the browser shut for a "new" account.
    # This emulator never had another one: after the first sign-in the test person is noted as the owner, as on a phone in daily use.
    import hashlib
    c.launch("browser", extra=AUTH); adb("shell", "am", "force-stop", PKG)
    mark = f"<?xml version='1.0' encoding='utf-8' standalone='yes' ?><map><string name=\"sha256_uid\">{hashlib.sha256(UID.encode()).hexdigest()}</string></map>"
    adb("shell", f"run-as {PKG} sh -c 'echo {base64.b64encode(mark.encode()).decode()} | base64 -d > shared_prefs/browser_session_owner.xml'")
    try:
        c.launch("browser", extra=AUTH); c.expect("Browser menu", wait=20); go("a"); menu("Reader view"); c.expect("QA paragraph 1.", wait=8); clean(c.snap("reader"))
        c.tap("Save for later", exact=True, wait=3); c.step("shown as clean text and kept")
        srv.shutdown(); srv.server_close()
        c.launch("browser", extra=AUTH); c.expect("Browser menu", wait=20); menu("Saved articles"); c.expect("QA article", wait=5); c.tap("QA article", exact=True, wait=2)
        c.expect("QA paragraph 1.", wait=5); c.expect("kept on this phone", wait=3); clean(c.snap("offline")); c.expect("Open the page", wait=3); print(thumb("article_reader"), flush=True); c.step("read after a restart with the site gone")
        c.tap("Mark as read", exact=True, wait=2); c.expect("10.0.2.2 · read", wait=5); c.tap("QA article", exact=True, wait=2)
        c.tap("Remove", exact=True, wait=1); c.tap("Tap again to remove it", exact=True, wait=2); c.expect("Nothing yet.", wait=5); c.step("removed after a second tap")
        srv = http.server.ThreadingHTTPServer(("0.0.0.0", 8123), Page); threading.Thread(target=srv.serve_forever, daemon=True).start()
        c.launch("browser", extra=AUTH); c.expect("Browser menu", wait=20); go("a"); go("b"); menu("Save to read later"); menu("Saved articles"); c.expect("Nothing yet.", wait=5); c.step("a page without text is not kept")
        adb("shell", "input", "keyevent", "KEYCODE_BACK"); time.sleep(1); menu("New private tab"); go("a"); c.tap("Browser menu", exact=True, wait=1); s, hits = c.find_scrolling("Save to read later", swipes=3)
        if hits:
            raise Fail("a private tab offers to save", s)
        s = c.screen()
        if not s.find("Reader view"):
            adb("shell", "input", "swipe", "800", "700", "800", "1500", "400"); time.sleep(1)
        c.tap("Reader view", exact=True, wait=3); s = c.expect("QA paragraph 1.", wait=5)
        if s.has("Save for later"):
            raise Fail("the reader of a private tab offers to save", s)
        c.step("a private tab can be read but not kept")
    finally:
        srv.shutdown(); srv.server_close()


def record_templates(c):
    """A filled-in form is kept as a template, fills the next one after a restart, stays Only me, and can be undone and removed."""
    mine = lambda scope=None: [d for d in c.db("items", scope) if d.get("type") == "chore" and str(d.get("title", "")).startswith("QA maid")]
    def new():
        c.launch("chores", extra=AUTH + LIVE_MODULES); c.tap("Add", exact=True, wait=2)
    try:
        new(); c.tap("Only me", wait=1); c.fill("Chore", "QA maid"); c.fill("Notes", "Kitchen first")
        c.tap_scrolling("Keep as a template", wait=1); c.tap_scrolling("Keep template", wait=1); c.expect("Template kept.", wait=5); c.snap("kept")
        c.tap("Cancel", exact=True, wait=1)
        if mine():
            raise Fail("keeping a template saved an entry")
        c.step("kept without saving an entry")
        new(); c.expect("Start from a template", wait=5); c.tap("QA maid", exact=True, wait=1); c.expect("Filled in. Check the date", wait=5)
        c.tap("Undo template", exact=True, wait=1); c.expect("Filled in. Check the date", present=False, wait=5)
        c.tap("Save", exact=True, wait=2); c.expect("Chore is required", wait=5); c.step("undo empties the form again")
        new(); c.tap("QA maid", exact=True, wait=1); c.snap("filled"); c.tap("Save", exact=True, wait=3)
        wait_until(lambda: len(mine()) == 1, 20, "the entry from the template was not saved exactly once", c)
        d = mine("private")
        if len(d) != 1 or d[0].get("notes") != "Kitchen first":
            raise Fail(f"the template lost something, or the entry is not Only me: {mine()}")
        c.step("saved from the template, still Only me")
        new(); c.tap("QA maid", exact=True, wait=1); c.tap("Remove template", exact=True, wait=1); c.tap("Tap again to remove it", exact=True, wait=1)
        c.expect("Start from a template", present=False, wait=5); new(); c.expect("Start from a template", present=False, wait=5)
        c.step("removed after a second tap, also after a restart")
        c.launch("form:medicines", extra=AUTH); c.expect("Add to Medicines", wait=8); s, hits = c.find_scrolling("Keep as a template", swipes=8)
        if hits:
            raise Fail("medicines offer a template", s)
        c.step("medicines never offer one")
    finally:
        for d in mine():
            c.rest("DELETE", f"{'users/' + UID if d['_scope'] == 'private' else 'families/' + FAMILY}/items/{d['_id']}")


def focus_timer(c):
    """A focus stretch rings with the app closed, counts once, and pausing holds the time."""
    import datetime
    day = datetime.date.fromisoformat(adb("shell", "date", "+%Y-%m-%d").strip()) + datetime.timedelta(days=1)
    try:
        _clock(f"{day} 10:00:00"); adb("shell", "cmd", "appops", "set", PKG, "SCHEDULE_EXACT_ALARM", "allow")
        c.launch("planner", extra=AUTH); c.tap_scrolling("15 min", wait=1); c.tap_scrolling("Start 15 minutes of focus", wait=2)
        c.tap_scrolling("Pause", wait=2); c.expect("Focus, paused", wait=5); c.tap("Go on", exact=True, wait=1); c.expect("Pause", wait=5); c.snap("running")
        adb("shell", "input", "keyevent", "KEYCODE_HOME"); time.sleep(2); adb("shell", "am", "kill", PKG)
        if _notif_present("Focus time is over"):
            raise Fail("it rang before its time")
        _clock(f"{day} 10:16:00")
        wait_until(lambda: _notif_present("Focus time is over"), 120, "the end of the focus time did not ring with the app closed", c)
        c.step("rang with the app closed")
        c.launch("planner", extra=AUTH); s, hits = c.find_scrolling("Today: 15 min of focus, 1 finished", swipes=5)
        if not hits:
            raise Fail("the finished stretch is not counted once", s)
        c.step("counted once"); c.snap("counted")
    finally:
        _clock()


def workout_log_form(c):
    """A workout written by hand: saved once, private, and its minutes added to this week's active minutes."""
    mine = lambda: [d for d in c.db("items") if d.get("type") == "workout" and d.get("notes") == "QA hand written"]
    wipe = lambda: [c.rest("DELETE", f"{'users/' + UID if d['_scope'] == 'private' else 'families/' + FAMILY}/items/{d['_id']}") for d in mine()]

    def minutes():
        c.launch("health_hub", extra=AUTH + LIVE_MODULES)
        s, hits = c.find_scrolling(r"\d+ active minutes .*", swipes=12)
        if not hits:
            raise Fail("this week's workouts are not shown on Health", s)
        return int(hits[0]["text"].split()[0])

    wipe()
    try:
        before = minutes()
        c.launch("workouts", extra=AUTH + LIVE_MODULES); c.tap("Add", exact=True, wait=2)
        c.tap("Walk", exact=True); c.tap("Yoga", exact=True); c.fill("Minutes", "35"); c.fill("Notes", "QA hand written"); c.snap("workout form")
        c.tap_scrolling("Save", wait=3)
        wait_until(lambda: len(mine()) == 1, 20, "the workout was not saved exactly once", c)
        d = mine()[0]; c.step(f"saved: {json.dumps({k: d.get(k) for k in ('activity', 'minutes', 'minutesText', '_scope')})}")
        if d["_scope"] != "private" or d.get("activity") != "Yoga" or float(d.get("minutes") or 0) != 35 or d.get("minutesText") != "35 min":
            raise Fail("the saved workout is not what was typed, or not private")
        after = minutes()
        if after != before + 35:
            raise Fail(f"this week's active minutes did not grow by 35: {before} -> {after}", c.screen())
        c.step(f"active minutes this week {before} -> {after}")
    finally:
        wipe()


def gym_kept(c):
    """A gym workout going on survives going back and the end of the app; "22,5" is 22.5 kg; a set can be taken out; saved once, private."""
    mine = lambda: [d for d in c.db("items") if d["_id"].startswith("gym_")]
    wipe = lambda: [c.rest("DELETE", f"{'users/' + UID if d['_scope'] == 'private' else 'families/' + FAMILY}/items/{d['_id']}") for d in mine()]
    wipe(); adb("shell", "run-as", PKG, "rm", "-rf", "no_backup/gym")
    try:
        c.launch("gym", extra=AUTH + LIVE_MODULES); c.tap("Plans", exact=True); c.tap("Push", exact=True, wait=2)
        c.fill("kg", "22,5"); c.fill("Reps", "8"); c.tap("Log set", exact=True, wait=2); c.expect("Set 1: 22.5 kg")
        c.tap("Log set", exact=True, wait=2); c.expect("Set 2: 22.5 kg"); c.snap("two sets")
        c.tap("Remove set 2 of Bench press", exact=True, wait=2); c.expect("Set 2: 22.5 kg", present=False)
        adb("shell", "input", "keyevent", "KEYCODE_BACK"); time.sleep(2)
        c.expect("Unfinished workout"); c.expect("Push, 1 set, started")
        c.launch("gym", extra=AUTH + LIVE_MODULES); c.expect("Unfinished workout", wait=6); c.snap("after the app ended")
        if mine():
            raise Fail("saved before Finish was tapped")
        # Another plan does not replace it without a question.
        c.tap("Plans", exact=True); c.tap("Start an empty workout", exact=True, wait=2); c.expect("You have an unfinished workout")
        # The card has a button of the same name behind the box.
        c.tap("Go on with it", exact=True, wait=2, nth=len(c.screen().find("Go on with it", True, True) or c.screen().find("Go on with it", True)) - 1)
        c.expect("Set 1: 22.5 kg"); c.tap_scrolling("Finish and save", swipes=8, wait=3)
        wait_until(lambda: len(mine()) == 1, 20, "the workout was not saved exactly once", c)
        d = mine()[0]; c.step(f"saved: {json.dumps({k: d.get(k) for k in ('activity', 'minutes', 'notes', 'gymSets', 'volumeKg', '_scope')})}")
        # A list comes in the database's own form: each value under the name of its type.
        s = [{k: next(iter(v.values())) for k, v in x["mapValue"]["fields"].items()} for x in (d.get("gymSets") or {}).get("values", [])]
        if d["_scope"] != "private" or len(s) != 1 or float(s[0]["weight"]) != 22.5 or int(s[0]["reps"]) != 8 or float(d.get("volumeKg") or 0) != 180:
            raise Fail("the saved workout is not what was logged, or not private")
        c.expect("Unfinished workout", present=False, wait=6)
        c.launch("gym", extra=AUTH + LIVE_MODULES); c.expect("Unfinished workout", present=False, wait=6)
        # Saved without signal, then one more set: when the signal is back, the later set is still there.
        wipe(); c.tap("Plans", exact=True); c.tap("Push", exact=True, wait=2)
        c.fill("kg", "30"); c.fill("Reps", "5"); c.tap("Log set", exact=True, wait=2); c.expect("Set 1: 30 kg")
        c.net("down"); c.tap_scrolling("Finish and save", swipes=8, wait=9); c.find_scrolling("No connection yet.*"); c.expect("No connection yet", wait=8); c.snap("saved without signal")
        if mine():
            raise Fail("the server has the workout although the network is down (test setup wrong)")
        adb("shell", "input", "keyevent", "KEYCODE_BACK"); time.sleep(2)
        c.tap("Go on with it", exact=True, wait=2); c.tap("Log set", exact=True, wait=2); c.expect("Set 2: 30 kg")
        c.net("forward")
        sets = lambda: len((mine()[0].get("gymSets") or {}).get("values", [])) if len(mine()) == 1 else -1
        wait_until(lambda: sets() == 1, 90, "the workout saved without signal never arrived", c); time.sleep(3)
        c.expect("Set 2: 30 kg"); c.snap("signal is back")
        c.tap_scrolling("Finish and save", swipes=8, wait=3)
        wait_until(lambda: sets() == 2, 30, "the set logged after the first save was lost, or saved as another workout", c)
        c.expect("Unfinished workout", present=False, wait=6); c.step("one workout with both sets")
    finally:
        c.net("forward"); wipe(); adb("shell", "run-as", PKG, "rm", "-rf", "no_backup/gym")


def appointment_form(c):
    """An appointment written under Doctors & records: saved once, private, with its type, and shown again after a restart."""
    mine = lambda: [d for d in c.db("items") if d.get("title") == "QA Dentist visit"]
    wipe = lambda: [c.rest("DELETE", f"{'users/' + UID if d['_scope'] == 'private' else 'families/' + FAMILY}/items/{d['_id']}") for d in mine()]
    wipe()
    try:
        c.launch("health", extra=AUTH + LIVE_MODULES); c.tap("Add", exact=True, wait=2)
        c.tap("Health profile", exact=True); c.tap("Appointment", exact=True); c.fill("Title (for example BP tablet, Dr Sharma visit)", "QA Dentist visit"); c.snap("appointment form")
        c.tap_scrolling("Save", wait=3)
        wait_until(lambda: len(mine()) == 1, 20, "the appointment was not saved exactly once", c)
        d = mine()[0]; c.step(f"saved: {json.dumps({k: d.get(k) for k in ('title', 'category', 'memberName', '_scope')})}")
        if d["_scope"] != "private" or d.get("category") != "Appointment" or not d.get("memberName"):
            raise Fail("the saved appointment is not what was chosen, or not private")
        c.launch("health", extra=AUTH + LIVE_MODULES)
        s, hits = c.find_scrolling(r"QA Dentist visit", swipes=6)
        if not hits:
            raise Fail("the appointment is not listed after a restart", s)
        c.step("listed again after a restart")
    finally:
        wipe()


def health_sentence(c):
    """A typed health sentence: an unclear one gives no card and is not sent on; a clear one gives one card, saved once and only after Add."""
    vitals = lambda: {d["_id"]: d for d in c.db("items") if d.get("type") == "vital" and d.get("isDeleted") not in (True, "true")}
    before = set(vitals()); new = lambda: [d for i, d in vitals().items() if i not in before]
    try:
        c.launch("assistant", extra=AUTH + LIVE_MODULES + ("--es", "ai_script", "typed"))   # no sample sentences of its own
        c.fill("Ask, or say what to add", "sugar 140"); c.tap("Send", exact=True, wait=2)
        s = c.expect('I did not add anything for "sugar 140"', wait=8); c.snap("unclear sentence")
        if s.find("Add", True) or s.find("Dismiss", True):
            raise Fail("an unclear reading was offered as a card", s)
        c.fill("Ask, or say what to add", "weight 154 lb"); c.tap("Send", exact=True, wait=2)
        s = c.expect("Weight (kg): 154 lb", wait=8); c.snap("clear sentence")
        if len(s.find("Dismiss", True)) != 1:
            raise Fail("one sentence did not give exactly one card", s)
        if new():
            raise Fail("a reading was saved before Add was tapped", s)
        c.step("one card, and nothing saved before Add")
        c.tap("Add", exact=True, wait=3)
        wait_until(lambda: len(new()) == 1, 20, "the reading was not saved exactly once", c)
        time.sleep(4); d = new()
        if len(d) != 1 or d[0].get("value") != "154 lb" or d[0].get("kind") != "Weight (kg)" or d[0]["_scope"] != "private":
            raise Fail(f"the saved reading is not what was typed, or not private: {[{k: x.get(k) for k in ('kind', 'value', '_scope')} for x in d]}")
        c.step("saved once, private, with its unit")
    finally:
        for d in new():
            c.rest("DELETE", f"{'users/' + UID if d['_scope'] == 'private' else 'families/' + FAMILY}/items/{d['_id']}")


def vital_typo(c):
    """A mistyped reading is asked about before it is saved; the corrected one is saved once."""
    mine = lambda: [d for d in c.db("items") if d.get("type") == "vital" and d.get("notes") == "QA typo"]
    wipe = lambda: [c.rest("DELETE", f"{'users/' + UID if d['_scope'] == 'private' else 'families/' + FAMILY}/items/{d['_id']}") for d in mine()]
    wipe()
    try:
        c.launch("vitals", extra=AUTH + LIVE_MODULES); c.tap("Add", exact=True, wait=2)
        c.expect("Weight (kg)"); c.fill("Value (for example 72.5 or 120/80)", "99999"); c.fill("Notes", "QA typo")
        c.tap_scrolling("Save", wait=3); c.expect("does not look like", wait=5); c.snap("asked")
        if mine():
            raise Fail("an impossible reading was saved without asking")
        c.fill("Value (for example 72.5 or 120/80)", "72.5", clear=True); c.tap_scrolling("Save", wait=3)
        wait_until(lambda: len(mine()) == 1, 20, "the corrected reading was not saved exactly once", c)
        d = mine()[0]; c.step(f"saved: {json.dumps({k: d.get(k) for k in ('kind', 'value', '_scope')})}")
        if d.get("value") != "72.5" or d["_scope"] != "private":
            raise Fail("the saved reading is not the corrected one, or not private")
    finally:
        wipe()


def own_goals(c):
    """Sleep and active minutes goals: absent until the person sets one, shown with their own number, and gone again after Remove."""
    now, path = int(time.time() * 1000), f"users/{UID}/items/qa_sleep"
    try:
        if c.rest("PATCH", path, {"type": "vital", "kind": "Sleep (hours)", "value": "8", "dateMillis": now - 60_000, "memberName": "Demo User", "isDeleted": False,
                                  "updatedAt": now, "createdAt": now, "createdByUid": UID, "_private": True}) != 200:
            raise Fail("harness: could not seed the sleep reading")
        c.launch("health_hub", extra=AUTH + LIVE_MODULES)
        c.tap_scrolling("Set a sleep goal", swipes=25, wait=2); c.tap("7", exact=True); c.tap("Save", exact=True, wait=2)
        c.expect("Sleep goal: 7 h a night", wait=5)
        c.expect("Sleep goal reached on 1 of 7 days", wait=8); c.snap("sleep goal")
        c.tap_scrolling("Set a goal for active minutes", swipes=6, wait=2); c.tap("100", exact=True); c.tap("Save", exact=True, wait=2)
        c.find_scrolling("Active minutes goal: 100 a week")   # the new goal adds a line, which can push its button below the screen
        c.expect("Active minutes goal: 100 a week", wait=5)
        for label in ("Sleep goal: 7 h a night", "Active minutes goal: 100 a week"):
            c.tap_scrolling(label, swipes=4, wait=2); c.tap("Remove goal", exact=True, wait=2)
        c.expect("Set a sleep goal", wait=5); c.expect("Set a goal for active minutes", wait=5); c.step("both goals set, shown and removed")
        for start, pick, own in (("Set your Move goal (now 400 kcal)", "500", "Move goal: 500 kcal"),
                                 ("Set your Exercise goal (now 30 minutes)", "45", "Exercise goal: 45 minutes")):
            c.tap_scrolling(start, swipes=6, wait=2); c.tap(pick, exact=True); c.tap("Save", exact=True, wait=2)
            c.expect(own, wait=5); c.tap_scrolling(own, swipes=4, wait=2); c.tap("Remove goal", exact=True, wait=2)
            c.expect(start, wait=5)
        c.step("both ring goals set, shown and back at the start value")
    finally:
        c.rest("DELETE", path)


def own_week(c):
    """The week card counts the person's own workouts up to today; the newest reading is never one dated in the future."""
    now, day = int(time.time() * 1000), 86_400_000
    fam, own = f"families/{FAMILY}/items/", f"users/{UID}/items/"
    base = {"isDeleted": False, "updatedAt": now, "createdAt": now, "createdByUid": UID}
    walk = {**base, "type": "workout", "activity": "Walk", "_private": False, "dateMillis": now - 60_000}
    temp = {**base, "type": "vital", "kind": "QA temperature", "memberName": "Demo User", "_private": True}
    seeds = {fam + "qa_w_mine": {**walk, "minutes": 20, "minutesText": "20 min"},
             fam + "qa_w_asha": {**walk, "minutes": 31, "minutesText": "31 min", "memberName": "Asha", "createdByUid": "asha"},
             own + "qa_w_future": {**walk, "minutes": 47, "minutesText": "47 min", "_private": True, "dateMillis": now + 3 * day},
             own + "qa_v_past": {**temp, "value": "98.1 F", "dateMillis": now - 60_000},
             own + "qa_v_future": {**temp, "value": "101.9 F", "dateMillis": now + 5 * day}}

    def week():
        c.launch("health_hub", extra=AUTH + LIVE_MODULES)
        s, hits = c.find_scrolling(r"\d+ active minutes • \d+ workouts?", swipes=25)
        if not hits:
            raise Fail("the week card was not found", s)
        c.step("week card: " + hits[0]["text"])
        return tuple(int(n) for n in re.findall(r"\d+", hits[0]["text"]))
    try:
        for path in seeds:
            c.rest("DELETE", path)
        minutes, count = week()
        for path, fields in seeds.items():
            if c.rest("PATCH", path, fields) != 200:
                raise Fail(f"harness: could not seed {path}")
        after = week()
        if after != (minutes + 20, count + 1):
            raise Fail(f"only my own 20 minutes should be added to {minutes} and {count}, the card shows {after}", c.screen())
        s, hits = c.find_scrolling(r"98\.1 F", swipes=25)
        if not hits or s.has("101.9 F"):
            raise Fail("the newest reading should be 98.1 F, not the one dated in five days", s)
        c.snap("newest readings"); c.step("own shared workout counted; Asha's and the future one not; future reading not shown as newest")
    finally:
        for path in seeds:
            c.rest("DELETE", path)


def dose_history(c):
    """Earlier doses: taken, skipped and not marked are told apart, and nothing is saved by looking."""
    import datetime
    now = int(time.time() * 1000); today = datetime.date.fromisoformat(adb("shell", "date", "+%Y-%m-%d").strip())
    day = lambda n: (today - datetime.timedelta(days=n)).strftime("%Y%m%d")
    start = now - 3 * 86_400_000
    path = f"users/{UID}/items/qa_dose_history"
    flags = lambda *slots: {s: True for s in slots}
    fields = {"type": "medicine", "title": "QA history pill", "memberName": "Demo User", "times": "08:00, 20:00", "status": "Active", "startMillis": start,
              "createdAtMillis": start, "isDeleted": False, "updatedAt": now, "createdAt": start, "createdByUid": UID, "_private": True,
              "taken": flags(day(1) + "_0800", day(2) + "_0800", day(2) + "_2000"), "skipped": flags(day(1) + "_2000")}
    row = lambda: [d for d in c.db("items", "private", strict=True) if d["_id"] == "qa_dose_history"]
    try:
        c.rest("DELETE", path)
        if c.rest("PATCH", path, fields) != 200:
            raise Fail("harness: could not seed the medicine")
        before = row(); c.launch("health_hub", extra=AUTH + LIVE_MODULES)
        s, hits = c.find_scrolling("Taken 3, skipped 1, not marked 2", swipes=25)
        if not hits:
            raise Fail("the history should say taken 3, skipped 1, not marked 2", s)
        c.snap("card"); c.tap("Taken 3, skipped 1, not marked 2", wait=2)
        c.expect("08:00 taken, 20:00 skipped"); c.expect("08:00 taken, 20:00 taken"); c.expect("08:00 not marked, 20:00 not marked"); c.snap("days")
        if row() != before:
            raise Fail("looking at the history changed the medicine")
        c.step("three days told apart; the record is unchanged")
    finally:
        c.rest("DELETE", path)


def visit_questions(c):
    """Questions for a doctor's visit: added, ticked, answered and deleted on the appointment, whose other fields stay."""
    now = int(time.time() * 1000); rid = "qa_visit"; path = f"users/{UID}/items/{rid}"
    row = lambda: [d for d in c.db("items", "private", strict=True) if d["_id"] == rid][0]
    def asked():
        out = []
        for v in row().get("visitQuestions", {}).get("fields", {}).values():
            m = v["mapValue"]["fields"]; out.append((m["text"]["stringValue"], m["asked"]["booleanValue"], m["answer"]["stringValue"]))
        return sorted(out)
    try:
        c.rest("DELETE", path)
        if c.rest("PATCH", path, {"type": "health", "category": "Appointment", "title": "QA Dr visit", "memberName": "Demo User", "dateMillis": now + 2 * 86_400_000, "notes": "QA keep",
                  "isDeleted": False, "updatedAt": now, "createdAt": now, "createdByUid": UID, "_private": True}) != 200:
            raise Fail("harness: could not seed the visit")
        c.launch("health_hub", extra=AUTH + LIVE_MODULES); c.tap_scrolling("QA Dr visit", exact=False, swipes=30, wait=2)
        for q in ("QA first", "QA second"):
            c.fill("New question", q); c.tap("Add question", exact=True, wait=2); c.expect(q)
        wait_until(lambda: asked() == [("QA first", False, ""), ("QA second", False, "")], 20, "the two questions were not saved", c); c.snap("questions")
        c.tap("Asked: QA first", wait=2); wait_until(lambda: asked()[0] == ("QA first", True, ""), 20, "the tick was not saved", c)
        c.tap("QA second", exact=True, wait=2); c.fill("What the doctor said", "QA rest"); c.tap("Save", exact=True, wait=2)
        wait_until(lambda: asked()[1] == ("QA second", True, "QA rest"), 20, "the answer was not saved", c); c.expect("Answer: QA rest"); c.snap("answered")
        c.tap("QA first", exact=True, wait=2); c.tap("Delete this question", wait=2)
        wait_until(lambda: asked() == [("QA second", True, "QA rest")], 20, "only the first question should be deleted", c)
        r = row()
        if (r.get("title"), r.get("notes"), r.get("category")) != ("QA Dr visit", "QA keep", "Appointment"):
            raise Fail(f"the appointment itself was changed: {r}")
        c.step("added, ticked, answered, deleted; the appointment is as it was")
    finally:
        c.rest("DELETE", path)


def own_plan(c):
    """A gym plan of one's own: made, private, started, changed without a second copy, made from a past workout, deleted also without signal."""
    now = int(time.time() * 1000)
    mine = lambda: [d for d in c.db("items") if d.get("type") == "gym_plan"]
    path = lambda d: f"{'users/' + UID if d['_scope'] == 'private' else 'families/' + FAMILY}/items/{d['_id']}"
    wipe = lambda: [c.rest("DELETE", path(d)) for d in mine()] + [c.rest("DELETE", f"users/{UID}/items/gym_qa_past")]
    names = lambda d: [next(iter(e["mapValue"]["fields"]["name"].values())) for e in d["exercises"]["values"]]
    wipe(); adb("shell", "run-as", PKG, "rm", "-rf", "no_backup/gym")
    try:
        sets = [{"exercise": "Bench press", "weight": 41.0, "reps": n} for n in (8, 6)]
        if c.rest("PATCH", f"users/{UID}/items/gym_qa_past", {"type": "workout", "activity": "Gym", "minutes": 20, "minutesText": "20 min", "dateMillis": now, "notes": "QA past: Bench press",
                  "gymSets": sets, "volumeKg": 574.0, "isDeleted": False, "createdByUid": UID, "createdAt": now}) != 200:
            raise Fail("harness: could not seed the past workout")
        c.launch("gym", extra=AUTH + LIVE_MODULES); c.tap("Plans", exact=True); c.tap_scrolling("New plan", wait=2)
        c.expect("Give the plan a name."); c.fill("Plan name", "QA legs")
        c.tap_scrolling("Add exercise", wait=2); c.tap_scrolling("Squat", wait=2); c.fill("Sets and reps", "4x6")
        c.tap_scrolling("Save plan", wait=2)
        wait_until(lambda: len(mine()) == 1, 20, "the plan was not saved", c)
        one = mine()[0]
        if one["_scope"] != "private" or one.get("title") != "QA legs" or names(one) != ["Squat"]:
            raise Fail(f"the plan was not saved as made, or not private: {one}")
        c.step("made, and private"); c.tap_scrolling("QA legs", wait=2); c.expect("4x6"); c.step("a workout starts from it"); c.tap_scrolling("Add exercise", wait=2); c.tap_scrolling("Bench press", wait=2)
        c.expect("41 kg × 8, 41 kg × 6"); c.step("the sets of the last time are shown"); c.tap_scrolling("Superset with Squat", wait=1); c.expect("Then Bench press, without a rest."); c.snap("started"); c.step("joined in the workout")
        c.launch("gym", extra=AUTH + LIVE_MODULES); c.tap("Plans", exact=True); c.tap_scrolling("Change plan QA legs", wait=2)
        c.tap_scrolling("Add exercise", wait=2); c.tap_scrolling("Leg press", wait=2); c.tap_scrolling("Superset with Squat", wait=1); c.tap_scrolling("Save plan", wait=2)
        wait_until(lambda: len(mine()) == 1 and names(mine()[0]) == ["Squat", "Leg press"], 20, "the change was not saved on the same plan", c); c.step("changed, no second copy")
        if "joined" not in mine()[0]["exercises"]["values"][1]["mapValue"]["fields"]: raise Fail(f"the superset was not saved: {mine()[0]}")
        c.tap("History", exact=True, wait=2); c.tap_scrolling("Save as a plan", wait=2); c.expect("QA past"); c.expect("2×6–8"); c.tap_scrolling("Save plan", wait=2)
        wait_until(lambda: len(mine()) == 2, 20, "the plan from a past workout was not saved", c); c.step("made from a past workout"); c.snap("list")
        c.tap("Plans", exact=True); c.tap_scrolling("Change plan QA legs", wait=2); c.net("down")
        c.tap_scrolling("Delete plan", wait=2); c.tap("Delete", exact=True, wait=2); time.sleep(16)
        c.net("forward"); wait_until(lambda: [d.get("title") for d in mine()] == ["QA past"], 40, "the plan deleted without signal is still there", c); c.step("deleted without signal")
    finally:
        c.net("forward"); wipe()


def step_hours(c):
    """Steps by hour of one day: the kept hours are shown, the ones without a known hour are named, and a day without hours has no chart."""
    name = f"shared_prefs/family_hub_steps_account_{UID}.xml"
    put = lambda text: adb("shell", f"echo {base64.b64encode(text.encode()).decode()} | base64 -d | run-as {PKG} sh -c 'mkdir -p shared_prefs; cat > {name}'")
    adb("shell", "am", "force-stop", PKG); before = adb("shell", "run-as", PKG, "cat", name)
    today = adb("shell", "date", "+%Y%m%d").strip()
    hours = [0] * 24; hours[7], hours[18] = 1200, 2345
    q = lambda d: json.dumps(d).replace('"', "&quot;")
    try:
        put("<?xml version='1.0' encoding='utf-8' standalone='yes' ?><map><string name=\"history\">" + q({today: 3600}) + "</string><string name=\"hours\">" +
            q({today: ",".join(map(str, hours + [55]))}) + "</string></map>")
        if "2345" not in adb("shell", "run-as", PKG, "cat", name):
            raise Fail("harness: could not seed the kept steps")
        c.launch("health_hub", extra=AUTH + LIVE_MODULES); c.tap_scrolling("Everything on", exact=False, swipes=25, wait=2)
        c.expect("Steps by hour", wait=10); c.expect("2,345"); c.expect("Steps in 2 hours of the day."); c.expect("55 steps without a known hour")
        c.step("two hours shown, the busiest named, 55 steps not guessed"); c.snap("hours")
        c.tap("Day before", wait=2); s = c.screen()
        if s.has("Steps by hour"):
            raise Fail("a day without kept hours shows a chart", s)
        c.step("no chart on a day without hours")
    finally:
        adb("shell", "am", "force-stop", PKG)
        put(before) if before.lstrip().startswith("<?xml") else adb("shell", "run-as", PKG, "rm", "-f", name)


def water_history(c):
    """Water of the last 30 days: averages over the days with a note, today left out, a zero counted as not noted."""
    import datetime
    now = int(time.time() * 1000); today = datetime.date.fromisoformat(adb("shell", "date", "+%Y-%m-%d").strip())
    key = lambda back: (today - datetime.timedelta(days=back)).strftime("%Y%m%d"); path = lambda back: f"users/{UID}/activity/{key(back)}"
    had = {d["_id"] for d in c.db_path(f"users/{UID}/activity")}
    glasses = {1: 8, 2: 9, 3: 8, 4: 0, 10: 4, 11: 4, 30: 4, 31: 20}
    if any(key(b) in had for b in glasses):
        raise Fail("harness: the test account already has notes on these days")
    try:
        for back, n in glasses.items():
            if c.rest("PATCH", path(back), {"day": key(back), "water": n, "updatedAt": now}) != 200:
                raise Fail("harness: could not seed the water days")
        c.launch("health_hub", extra=AUTH + LIVE_MODULES); c.tap_scrolling("Water, last 30 days", swipes=20, wait=3)
        c.expect("Noted on 6 of 30 days, on average 6.2 glasses on those days. Your goal of 8 was reached on 3 days.", wait=10)
        c.expect("Last 7 days: 8.3 glasses a day (3 days noted). The 23 days before: 4 glasses (3 days noted)."); c.snap("water history")
        c.step("six days counted; zero, today and the 31st day back are not")
    finally:
        for back in glasses:
            if key(back) not in had: c.rest("DELETE", path(back))


def achievements(c):
    """Achievements from my own saved workouts: reached steps and what comes next; a deleted workout is not counted."""
    now = int(time.time() * 1000); day = 86_400_000; path = lambda i: f"users/{UID}/items/qa_ach_{i}"
    others = [d for d in c.db_path(f"users/{UID}/items") + c.db_path(f"families/{FAMILY}/items") if d.get("type") == "workout" and d.get("isDeleted") is not True]
    if others: raise Fail(f"harness: the test account already has {len(others)} workouts")
    try:
        for i in range(6):
            f = {"type": "workout", "activity": "Gym", "minutes": 60, "minutesText": "60 min", "dateMillis": now - (i + 1) * day, "createdByUid": UID, "createdAt": now, "updatedAt": now, "isDeleted": i == 5,
                 "gymSets": [{"exercise": "Squat", "weight": 100, "reps": 3}]}
            if c.rest("PATCH", path(i), f) != 200: raise Fail("harness: could not seed a workout")
        c.launch("health_hub", extra=AUTH + LIVE_MODULES); c.tap_scrolling("Show all and what comes next", swipes=25, wait=2)
        for t in ("5 workouts", "First workout", "5 hours active", "1,000 kg moved in the gym"): c.expect(t)
        c.expect("Next: 5 of 7 days with a workout"); c.snap("achievements"); c.step("five workouts counted, the deleted sixth not")
    finally:
        for i in range(6): c.rest("DELETE", path(i))


def emoji_keyboard(c):
    """The chat's emoji keyboard: search, one tap deletes a whole emoji, groups, a skin tone, stickers and GIFs; what is sent is what was picked."""
    now = int(time.time() * 1000); base = f"families/{FAMILY}/chats/family"
    mine = lambda: [d for d in c.db_path(f"{base}/messages") if d.get("senderUid") == UID and int(d.get("clientAt") or 0) >= now - 60_000]
    if c.rest("PATCH", base, {"type": "group", "title": "Family", "createdByUid": "asha", "lastText": "QA emoji", "lastSenderUid": "asha", "lastAt": {"ts": now}}) != 200:
        raise Fail("harness: could not seed the chat")
    before = {d["_id"] for d in mine()}
    try:
        c.launch("chat:family", extra=LIVE_CHAT); c.tap("Emoji", exact=True, wait=3)
        c.expect("grinning face", wait=15); s = c.expect("Food and drink"); c.snap("keyboard")
        c.tap("grinning face", exact=True, wait=1); c.tap("Food and drink", exact=True, wait=2); c.expect("grapes")
        c.tap("grapes", exact=True, wait=1); c.expect("😀🍇"); c.tap("Delete last character", wait=1)
        s = c.screen()
        if s.has("🍇🍇") or any(n["cls"] == "EditText" and "🍇" in n["text"] for n in s.nodes) or not any(n["cls"] == "EditText" and "😀" in n["text"] for n in s.nodes):
            raise Fail("one tap on delete should take the grapes and leave the smile", s)
        c.step("picked from two groups; one tap deleted one whole emoji")
        c.fill("Search emoji", "pizza"); s = c.screen()
        key = [n for n in s.nodes if n["desc"] == "pizza" and n["cls"] != "EditText"]      # the key, not the word in the search box
        if not key: raise Fail("searching for pizza does not show the pizza", s)
        x, y = s.center(key[0]); adb("shell", "input", "tap", str(x), str(y)); time.sleep(1); c.expect("😀🍕"); c.snap("search")
        c.tap("Send", exact=True, wait=3)
        sent = lambda: [d.get("text") for d in mine() if d["_id"] not in before]
        wait_until(lambda: sent() == ["😀🍕"], 20, "the message should be the smile and the pizza", c); c.step("sent exactly what was picked")
        c.tap("Stickers", exact=True, wait=2); c.expect("Sticker: Love"); c.tap("My avatar", exact=True, wait=2); c.expect("Your avatar"); c.snap("avatar")
        c.tap("Save my avatar", wait=3); c.tap("My avatar: Laughing", exact=True, wait=3)
        def picture(): return [{k: next(iter(v.values())) for k, v in d["attachment"]["fields"].items()} for d in mine() if d["_id"] not in before and d.get("attachment")]
        wait_until(lambda: len(picture()) == 1, 25, "the avatar sticker should be one picture in the chat", c)
        if picture()[0].get("mime") != "image/png" or not str(picture()[0].get("name")).startswith("sarah-sticker"): raise Fail(f"wrong picture sent: {picture()[0]}", c.screen())
        c.expect("Sticker", wait=15); c.snap("sent avatar"); c.step("made an avatar and sent its laughing sticker")
        c.tap("Emoji", exact=True, wait=3); c.tap("Create", exact=True, wait=1)
        for t in ("Sticker from a photo", "GIF from photos", "GIF from a video"): c.expect(t)
        c.tap("Sticker from a photo", wait=2); c.expect("Choose a photo"); c.tap("Close", exact=True, wait=2)
        c.tap("GIFs", exact=True, wait=2); c.expect("Search GIF"); c.snap("gifs")
        c.tap("Back to the letters", wait=2); c.expect("Delete last character", present=False); c.step("stickers, GIFs and back to the letters")
    finally:
        for d in mine():
            if d["_id"] not in before: c.rest("DELETE", f"{base}/messages/{d['_id']}")


def sleep_times(c):
    """Sleep times from the kept readings: the usual start and end across midnight, a day without times is left out."""
    import datetime, zoneinfo
    # The app keeps these readings per time zone, so the zone is set here and not guessed.
    zone, had = "Asia/Kolkata", adb("shell", "getprop", "persist.sys.timezone").strip() or "GMT"; tz = zoneinfo.ZoneInfo(zone)
    auto = adb("shell", "settings", "get", "global", "auto_time_zone").strip()
    def set_zone(z):
        adb("shell", "cmd", "alarm", "set-timezone", z); return adb("shell", "getprop", "persist.sys.timezone").strip()
    adb("shell", "settings", "put", "global", "auto_time_zone", "0")
    if set_zone(zone) != zone:
        raise Fail(f"BLOCKED (not a product defect): the emulator's time zone stays {had}")
    name = f"shared_prefs/family_hub_health_connect_{UID}_{zone.replace('/', '_')}.xml"
    put = lambda text: adb("shell", f"echo {base64.b64encode(text.encode()).decode()} | base64 -d | run-as {PKG} sh -c 'mkdir -p shared_prefs; cat > {name}'")
    adb("shell", "am", "force-stop", PKG); before = adb("shell", "run-as", PKG, "cat", name)
    today = datetime.date.fromisoformat(adb("shell", "date", "+%Y-%m-%d").strip())
    def at(back, h, m):
        d = today - datetime.timedelta(days=back)
        return int(datetime.datetime(d.year, d.month, d.day, h, m, tzinfo=tz).timestamp() * 1000)
    key = lambda back: (today - datetime.timedelta(days=back)).strftime("%Y%m%d")
    nights = {key(1): {"sleep": 400, "bed": at(2, 23, 30), "wake": at(1, 6, 30), "stages": "80;220;90;10;0"}, key(2): {"sleep": 400, "bed": at(3, 23, 50), "wake": at(2, 6, 45), "stages": "70;220;90;20;0"},
              key(3): {"sleep": 380, "bed": at(3, 0, 10), "wake": at(3, 7, 0), "stages": "60;220;90;30;0"}, key(4): {"sleep": 390}}
    try:
        put("<?xml version='1.0' encoding='utf-8' standalone='yes' ?><map><string name=\"hcDaily\">" + json.dumps(nights).replace('"', "&quot;") + "</string></map>")
        if "hcDaily" not in adb("shell", "run-as", PKG, "cat", name):
            raise Fail("harness: could not seed the kept sleep")
        c.launch("health_hub", extra=AUTH + LIVE_MODULES); s, hits = c.find_scrolling("Sleep times, last 14 days", swipes=25)
        if not hits:
            print("  [kept]", adb("shell", "getprop", "persist.sys.timezone").strip(), adb("shell", "run-as", PKG, "ls", "shared_prefs").split(), adb("shell", "run-as", PKG, "cat", name)[:900])
            raise Fail("the sleep times are not shown", s)
        c.tap_scrolling("Show the days", swipes=6, wait=2)
        c.expect("Start: usually about 23:50, between 23:30 and 00:10 (40 min apart)"); c.expect("End: usually about 06:45, between 06:30 and 07:00 (30 min apart)")
        c.expect("Stages, average of 3 nights: Deep 1 h 10 min, Light 3 h 40 min, REM 1 h 30 min, Awake 20 min")
        if not any("23:30 to 06:30" in n["text"] and "Deep 1 h 20 min" in n["text"] for n in c.screen().nodes): raise Fail("the night does not show its times and stages", c.screen())
        if not c.find_scrolling(r".*Recorded on 3 of 14 days\. Stages are as your watch or app recorded them; devices estimate them differently\.", swipes=3)[1]: raise Fail("the number of recorded days is not named", c.screen())
        c.snap("sleep times"); c.step("usual times across midnight; the day without times is not counted")
    finally:
        adb("shell", "am", "force-stop", PKG)
        put(before) if before.lstrip().startswith("<?xml") else adb("shell", "run-as", PKG, "rm", "-f", name)
        set_zone(had); adb("shell", "settings", "put", "global", "auto_time_zone", auto if auto in ("0", "1") else "1")


def add_sleep(c):
    """Sleep entered by hand for yesterday, without step counting or a watch: kept on the phone only, shown, and removed again."""
    name = f"shared_prefs/phone_sleep_{UID}.xml"; kept = lambda: adb("shell", "run-as", PKG, "cat", name)
    adb("shell", "am", "force-stop", PKG); before = kept(); adb("shell", "run-as", PKG, "rm", "-f", name)
    rows = len(c.db("items"))
    try:
        c.launch("health_hub", extra=AUTH + LIVE_MODULES); c.tap_scrolling("Add sleep", swipes=25, wait=2); c.tap("Day before", exact=True, wait=1)
        c.expect("Fell asleep: 23:00"); c.expect("Woke up: 07:00"); c.expect("8 h"); c.snap("add sleep"); c.tap("Save", exact=True, wait=2)
        if "own" not in kept() or len(c.db("items")) != rows: raise Fail(f"not kept on the phone only: {kept()}")
        c.tap_scrolling("Show the days", swipes=4, wait=2); s, hits = c.find_scrolling(r".*23:00 to 07:00, entered by you", swipes=4)
        if not hits: raise Fail("the entered sleep is not in the list", s)
        # The line below the list may still lie under the edge of the screen.
        s, hits = c.find_scrolling(r".*1 entered by you\. Recorded on 1 of 14 days\.", swipes=3)
        if not hits: raise Fail("the card does not say where the sleep comes from", s)
        c.snap("sleep entered"); c.step("entered for yesterday and shown as entered by the person")
        c.tap(next(n["text"] for n in s.nodes if "entered by you" in (n["text"] or "") and "23:00" in n["text"]), exact=True, wait=2); c.expect("Change sleep"); c.tap("Remove this sleep", exact=True, wait=2)
        if "own" in kept(): raise Fail("the removed sleep is still kept")
        c.expect("No sleep with times yet."); c.step("opened from the list and removed")
    finally:
        adb("shell", "am", "force-stop", PKG)
        if before.lstrip().startswith("<?xml"): adb("shell", f"echo {base64.b64encode(before.encode()).decode()} | base64 -d | run-as {PKG} sh -c 'cat > {name}'")
        else: adb("shell", "run-as", PKG, "rm", "-f", name)


def phone_sleep(c):
    """Sleep from phone use: asked about and not saved by itself, saved after Yes, only on the phone; real unlocking is noted."""
    import datetime, zoneinfo
    sleep, steps = f"shared_prefs/phone_sleep_{UID}.xml", f"shared_prefs/family_hub_steps_account_{UID}.xml"
    get = lambda name: adb("shell", "run-as", PKG, "cat", name)
    put = lambda name, text: adb("shell", f"echo {base64.b64encode(text.encode()).decode()} | base64 -d | run-as {PKG} sh -c 'mkdir -p shared_prefs; cat > {name}'")
    head = "<?xml version='1.0' encoding='utf-8' standalone='yes' ?><map>"
    adb("shell", "am", "force-stop", PKG); before = {n: get(n) for n in (sleep, steps)}
    zone, had = "Asia/Kolkata", adb("shell", "getprop", "persist.sys.timezone").strip() or "GMT"; tz = zoneinfo.ZoneInfo(zone)
    auto = adb("shell", "settings", "get", "global", "auto_time_zone").strip()
    adb("shell", "settings", "put", "global", "auto_time_zone", "0"); adb("shell", "cmd", "alarm", "set-timezone", zone)
    try:
        if adb("shell", "getprop", "persist.sys.timezone").strip() != zone:
            raise Fail(f"BLOCKED (not a product defect): the emulator's time zone stays {had}")
        day = datetime.date.fromisoformat(adb("shell", "date", "+%Y-%m-%d").strip()) + datetime.timedelta(days=1); _clock(f"{day} 10:00:00")
        def at(back, h, m):
            d = day - datetime.timedelta(days=back); return int(datetime.datetime(d.year, d.month, d.day, h, m, tzinfo=tz).timestamp() * 1000)
        events = [(at(1, 22, 0), "u"), (at(1, 23, 40), "o"), (at(0, 3, 0), "u"), (at(0, 3, 5), "o"), (at(0, 6, 50), "u"), (at(0, 7, 20), "o")]
        put(sleep, head + '<boolean name="on" value="true" /><string name="events">' + ";".join(f"{a},{k}" for a, k in events) + "</string></map>")
        put(steps, head + '<boolean name="enabled" value="true" /></map>')
        if "events" not in get(sleep) or "enabled" not in get(steps):
            raise Fail("harness: could not seed the phone times")
        c.launch("health_hub", extra=AUTH + LIVE_MODULES); s, hits = c.find_scrolling("Did you sleep from about 23:40 to 06:50\\?", swipes=25)
        if not hits:
            print("  [kept]", get(sleep)[:900]); raise Fail("the question of the morning is not shown", s)
        c.expect("7 h 5 min. 5 min on the phone in between is not counted.")
        if '"bed"' in get(sleep).replace("&quot;", '"'):
            raise Fail("the night was saved before the person agreed")
        c.step("asked, and nothing saved yet"); c.snap("question")
        c.tap_scrolling("Yes, save", swipes=3, wait=2); c.expect("Last night: 23:40 to 06:50, 7 h 5 min"); c.expect("Did you sleep from about", present=False)
        wait_until(lambda: '"bed"' in get(sleep).replace("&quot;", '"'), 10, "the night was not kept on the phone", c)
        if any("sleep" in json.dumps(d).lower() for col in ("items", "activity") for d in c.db(col) if d.get("kind") != "Sleep (hours)"):
            raise Fail("the estimated night went to the database")
        c.step("saved after Yes, on the phone only"); c.snap("answered")
        if "StepService" in adb("shell", "dumpsys", "activity", "services", PKG):
            count = lambda k: get(sleep).count("," + k); u, o = count("u"), count("o")
            adb("shell", "input", "keyevent", "223"); wait_until(lambda: count("o") > o, 15, "the screen going dark was not noted", c)
            adb("shell", "input", "keyevent", "224"); time.sleep(1); adb("shell", "wm", "dismiss-keyguard"); wait_until(lambda: count("u") > u, 15, "unlocking was not noted", c)
            c.step("the step service noted the phone going dark and being unlocked")
        else:
            c.step("NOT CHECKED: this emulator has no step counter, so the real screen events were not tried")
        c.launch("health_hub", extra=AUTH + LIVE_MODULES); c.expect("7h 5m", wait=8); c.expect("from phone use"); c.step("the Sleep tile shows it")
        s, hits = c.find_scrolling("Last night: 23:40 to 06:50, 7 h 5 min", swipes=25); c.tap("Change", exact=True, wait=2); c.expect("Fell asleep: 23:40"); c.tap("Remove this night", wait=2)
        c.expect("Last night:", present=False); c.expect("Did you sleep from about", present=False); c.step("removed, and not asked again")
    finally:
        adb("shell", "input", "keyevent", "224"); adb("shell", "wm", "dismiss-keyguard"); adb("shell", "am", "force-stop", PKG); _clock()
        for n, text in before.items():
            put(n, text) if text.lstrip().startswith("<?xml") else adb("shell", "run-as", PKG, "rm", "-f", n)
        adb("shell", "cmd", "alarm", "set-timezone", had); adb("shell", "settings", "put", "global", "auto_time_zone", auto if auto in ("0", "1") else "1")


def drinks(c):
    """Drinks by kind: saved once beside the water, which stays as it was; listed, added up with an earlier day, and removed."""
    import datetime
    today = datetime.date.fromisoformat(adb("shell", "date", "+%Y-%m-%d").strip()); key = lambda back: (today - datetime.timedelta(days=back)).strftime("%Y%m%d")
    path = lambda back: f"users/{UID}/activity/{key(back)}"
    row = lambda: next((d for d in c.db_path(f"users/{UID}/activity") if d["_id"] == key(0)), {})
    saved = lambda: [{k: next(iter(x.values())) for k, x in v["mapValue"]["fields"].items()} for v in ((row().get("drinks") or {}).get("fields") or {}).values()]
    now = int(time.time() * 1000)
    try:
        if c.rest("PATCH", path(0), {"day": key(0), "water": 4}) != 200 or c.rest("PATCH", path(3), {"day": key(3), "drinks": {"qa": {"kind": "Tea", "ml": 200, "at": now - 3 * 86_400_000}}}) != 200:
            raise Fail("harness: could not seed the days")
        c.launch("health_hub", extra=AUTH + LIVE_MODULES); c.tap_scrolling("Other drinks", swipes=25, wait=2); c.expect("Nothing noted yet.", wait=8)
        c.tap("Tea", exact=True, wait=1); c.tap("Add drink", exact=True, wait=2)
        wait_until(lambda: len(saved()) == 1, 20, "the tea was not saved exactly once", c)
        if saved()[0].get("kind") != "Tea" or int(saved()[0].get("ml", 0)) != 150 or int(row().get("water", 0)) != 4:
            raise Fail(f"saved something else, or the water changed: {row()}")
        c.step("one tea of 150 ml saved, the water is as it was")
        c.fill("Or another drink", "green tea"); c.fill("Amount in ml", "250"); c.tap_scrolling("Add drink", swipes=2, wait=2)
        wait_until(lambda: sorted(d.get("kind") for d in saved()) == ["Green tea", "Tea"], 20, "the own drink was not saved", c)
        s, hits = c.find_scrolling("Tea: 2 times on 2 days, 350 ml", swipes=4)
        if not hits:
            raise Fail("the two teas are not added up", s)
        c.snap("drinks"); c.tap("Remove Green tea, 250 ml", exact=True, wait=2)
        wait_until(lambda: [d.get("kind") for d in saved()] == ["Tea"], 20, "the drink was not removed", c); c.step("own drink saved and removed; two days added up")
        c.tap("Close", exact=True, wait=2); c.expect("Tea 1 (150 ml)"); c.step("today's drinks stand under the water")
    finally:
        for b in (0, 3): c.rest("DELETE", path(b))


def own_food_and_best(c):
    """Calories and gym records are the person's own; the lists still show the shared entries of others."""
    now, fam = int(time.time() * 1000), f"families/{FAMILY}/items/"
    base = {"isDeleted": False, "updatedAt": now, "createdAt": now, "createdByUid": UID, "_private": False, "dateMillis": now - 60_000}
    asha = {"memberName": "Asha", "createdByUid": "asha"}
    meal = {**base, "type": "food", "meal": "Lunch"}
    gym = {**base, "type": "workout", "activity": "Gym", "minutes": 5, "minutesText": "5 min"}
    lift = lambda kg: {"gymSets": [{"exercise": "QA press", "weight": kg, "reps": 5}], "volumeKg": kg * 5}
    seeds = {"qa_f_mine": {**meal, "title": "QA my dal", "kcal": 310, "kcalText": "310 kcal"},
             "qa_f_asha": {**meal, **asha, "title": "QA Asha meal", "kcal": 905, "kcalText": "905 kcal"},
             "qa_g_mine": {**gym, **lift(40)}, "qa_g_asha": {**gym, **asha, **lift(100)}}

    def today():
        c.launch("food", extra=AUTH + LIVE_MODULES); s = c.screen()
        found = [n["text"] for n in s.nodes if n["text"] and re.fullmatch(r"[\d,]+ kcal", n["text"])]
        return s, found
    try:
        for i in seeds:
            c.rest("DELETE", fam + i)
        for i, fields in seeds.items():
            if c.rest("PATCH", fam + i, fields) != 200:
                raise Fail(f"harness: could not seed {i}")
        s, found = today(); c.snap("food diary")
        if "310 kcal" not in found or "1215 kcal" in found:
            raise Fail(f"today should be my own 310 kcal, the card shows {found}", s)
        c.find_scrolling("QA Asha meal", swipes=6); c.expect("QA Asha meal"); c.step("today is my own 310 kcal; Asha's meal is still in the list")
        c.launch("gym", extra=AUTH + LIVE_MODULES); c.tap("History", exact=True, wait=2); s = c.snap("gym history")
        if not s.has("QA press: heaviest 40 kg") or s.has("QA press: heaviest 100 kg"):
            raise Fail("my record should be 40 kg, not Asha's 100 kg", s)
        c.find_scrolling(r".* · Asha", swipes=6); c.expect("· Asha"); c.step("my record is 40 kg; Asha's workout is listed under Asha's name")
    finally:
        for i in seeds:
            c.rest("DELETE", fam + i)


def dose_told_to_sarah(c):
    """"took X yesterday": SARAH asks which dose, then marks exactly that dose of yesterday and never today's."""
    mid = "qa_told_dose"; path = _seed_dose(c, mid, "Qazol", scheduled=True)
    if c.rest("PATCH", path, {"type": "medicine", "title": "Qazol", "times": "08:00, 21:00", "status": "Active", "stock": 10, "isDeleted": False, "_private": True,
                              "createdByUid": UID, "updatedAt": int(time.time() * 1000)}) != 200:
        raise Fail("harness: could not seed the medicine")
    today = adb("shell", "date", "+%Y%m%d").strip()
    yesterday = time.strftime("%Y%m%d", time.gmtime(calendar.timegm(time.strptime(today, "%Y%m%d")) - 86_400))
    med = lambda: next((d for d in c.db("items", "private", strict=True) if d["_id"] == mid), {})
    marks = lambda: json.dumps(med().get("taken") or {})

    def say(text, answer):
        c.fill("Ask, or say what to add", text); c.tap("Send", exact=True, wait=2)
        return c.expect(answer, wait=8)
    try:
        c.launch("assistant", extra=AUTH + LIVE_MODULES + ("--es", "ai_script", "typed"))
        s = say("took Qazol yesterday", "more than one dose this could be yesterday: 08:00 and 21:00"); c.snap("which dose")
        if s.find("Add", True):
            raise Fail("an unclear dose was offered as a card", s)
        say("took Qazol yesterday at 8 am", "Medicine taken: Qazol"); s = c.snap("the card")
        if not s.has("08:00") or len(s.find("Dismiss", True)) != 1:
            raise Fail("the card does not show the time of the dose, or there is more than one", s)
        if "true" in marks().lower():
            raise Fail("a dose was marked before Add was tapped", s)
        c.tap("Add", exact=True, wait=3)
        wait_until(lambda: f"{yesterday}_0800" in marks(), 20, "yesterday's 08:00 dose was not marked", c)
        time.sleep(4); d = med(); c.step(f"saved: taken {marks()}, stock {d.get('stock')}")
        if today in marks() or f"{yesterday}_2100" in marks() or float(d.get("stock")) != 9:
            raise Fail("something else than yesterday's 08:00 dose changed", c.screen())
        s = say("took Qazol yesterday at 8 am", "is already marked taken yesterday"); c.snap("said twice")
        if s.find("Add", True) or float(med().get("stock")) != 9:
            raise Fail("the same dose was offered or counted twice", s)
        c.step("yesterday's dose marked once, today's still open")
    finally:
        c.rest("DELETE", path)


def restore_fixture(kind):
    def run(c):
        """Restore from a synthetic backup file through the real Restore screen (picker answered by the debug registry)."""
        now = int(time.time() * 1000)
        base = {"type": "EXPENSE", "isDeleted": False, "dateMillis": now, "updatedAt": now, "createdAt": now, "createdByUid": UID}
        for rid in ("qa_r_new", "qa_r_whole", "qa_r_priv", "qa_r_scope"):   # an earlier restore scenario may have added these
            c.rest("DELETE", f"families/{FAMILY}/expenses/{rid}"); c.rest("DELETE", f"users/{UID}/expenses/{rid}")
        c.rest("PATCH", f"families/{FAMILY}/expenses/qa_r_same", {**base, "title": "QA restore qa_r_same", "amountInr": 222.5})
        c.rest("PATCH", f"families/{FAMILY}/expenses/qa_r_conflict", {**base, "title": "QA restore qa_r_conflict", "amountInr": 9.5})
        c.rest("PATCH", f"families/{FAMILY}/expenses/qa_r_scope", {**base, "title": "QA restore qa_r_scope", "amountInr": 8.5})
        # A restore writes only while this family is still the person's active one on the server, as the real app stores it.
        if c.rest("PATCH", f"users/{UID}", {"activeFamilyId": FAMILY}) != 200:
            raise Fail("harness: could not seed the user's active family")
        before = {sc: sorted(d["_id"] for d in c.db("expenses", sc)) for sc in ("family", "private")}
        c.launch("data_tools", extra=AUTH + ("--es", "restore_fixture", kind)); time.sleep(3)
        if not c.screen().find("Choose backup file"):
            raise Fail("BLOCKED (not a product defect): Restore screen/picker not reachable in this build", c.screen())
        c.tap("Choose backup file", wait=4); c.snap("after picking the synthetic backup")
        if kind == "same":
            c.tap("Restore", exact=True, wait=2)          # an old file must not restore before the warning is accepted
            if not c.screen().find("Restore legacy backup?") or any(d["_id"] == "qa_r_new" for d in c.db("expenses", "family")):
                raise Fail("restore: an unverified old backup was restored without the person's confirmation", c.screen())
            c.tap("I understand this legacy restore remains unverified.", exact=True)
        if kind != "other":
            c.tap_scrolling("Restore", exact=True, wait=6)
        time.sleep(6)
        fam = {d["_id"]: d for d in c.db("expenses", "family")}; prv = {d["_id"]: d for d in c.db("expenses", "private")}
        c.step(f"persisted family={sorted(fam)} private={sorted(prv)}")
        if kind == "other":
            after = {sc: sorted(d["_id"] for d in c.db("expenses", sc)) for sc in ("family", "private")}
            if after != before:
                raise Fail(f"isolation: a backup of another family wrote records: {before} -> {after}", c.screen())
            return
        if "qa_r_new" not in fam or float(fam["qa_r_new"].get("amountInr") or 0) != 111.5:
            raise Fail("restore: the NEW family record was not persisted with 111.5", c.screen())
        if "qa_r_whole" not in fam or float(fam["qa_r_whole"].get("amountInr") or 0) != 250:
            raise Fail("restore: the NEW family record with a whole amount was not persisted with 250", c.screen())
        # Every new entry, the whole amount included, must be recognised as restored: nothing may be called pending.
        text = ""
        for _ in range(8):
            text = next((nd["text"] for nd in c.screen().nodes if re.match(r"(Legacy v3 restore|Restore (verified|incomplete|pending|stopped|not started))", nd["text"] or "")), "")
            if text:
                break
            adb("shell", "input", "swipe", "540", "700", "540", "1700", "300"); time.sleep(1)
        if not text:
            raise Fail("restore: the final result message was not found", c.screen())
        if kind == "same_v4" and not text.startswith("Restore verified: 3 new entries"):
            raise Fail(f"restore: a checked backup was not reported as verified: {text}", c.screen())
        if "pending" in text or "incomplete" in text:
            raise Fail(f"restore: a complete restore was reported as incomplete: {text}", c.screen())
        c.step("final message: " + text)
        if "qa_r_priv" not in prv:
            raise Fail("restore: the NEW private record was not persisted", c.screen())
        if float(fam["qa_r_conflict"].get("amountInr") or 0) != 9.5:
            raise Fail("restore: a CONFLICT record was overwritten without a choice", c.screen())
        if "qa_r_scope" in prv:
            raise Fail("restore: a record that exists in the other scope was duplicated", c.screen())
    return run


def release_inert(c):
    """Production check on the PUBLISHED release APK (path in $QA_RELEASE_APK): the debug flags must do nothing. The release build is
    installed, started with every fixture flag, and the emulator database must stay unchanged. Not run without the APK."""
    apk = os.environ.get("QA_RELEASE_APK")
    if not apk or not os.path.exists(apk):
        raise Fail("BLOCKED (not a product defect): QA_RELEASE_APK not provided")
    snap = lambda: json.dumps([sorted(d["_id"] for d in c.db(k, sc)) for k in ("expenses", "items") for sc in ("family", "private")])
    before = snap()
    # The debug test build and the published release build share the package name but not the signing key, so the test build is removed first
    # (its data is local to the emulator; the emulator database is separate and is what this check compares).
    adb("shell", "am", "force-stop", PKG)
    adb("uninstall", PKG, timeout=120)
    inst = adb("install", "-d", apk, timeout=240)
    c.step(f"release install: {inst.strip()[:120]!r}")
    if "Success" not in inst:
        raise Fail(f"BLOCKED (not a product defect): the published release APK did not install: {inst.strip()[:200]}")
    flags = adb("shell", "dumpsys", "package", PKG)
    if "DEBUGGABLE" in flags:
        raise Fail("BLOCKED (not a product defect): the installed package is debuggable, so it is not the published release build")
    # REL-1 closure on the real production APK: a non-debuggable app must refuse run-as (debuggable ones allow shell access to private data).
    ra = adb("shell", "run-as", PKG, "id").strip()
    c.step(f"run-as on the published APK: {ra[:120]!r}")
    if "uid=" in ra:
        raise Fail("REL-1 NOT CLOSED: run-as succeeded on the published APK, so it is debuggable")
    if not any(w in ra.lower() for w in ("not debuggable", "unknown package", "is not an application", "not found")):
        raise Fail(f"BLOCKED (not a product defect): run-as gave an answer this check does not recognise: {ra[:160]!r}")
    out = adb("shell", "am", "start", "-W", "-n", f"{PKG}/.DemoActivity", "--es", "route", "home", "--es", "store", "emulator",
              "--es", "live_modules", "1", "--es", "ai_script", "expense40", "--es", "h2", f"users/{UID}/items/qa_h2_x",
              "--es", "h2_prepare", f"users/{UID}/items/qa_h2_x", "--es", "h2_alarm", f"users/{UID}/items/qa_h2_x", "--es", "h2_second", "1", "--es", "h2_switch_to", H2_OTHER_FAMILY,
              "--es", "h2_family", FAMILY, "--es", "auth", "emulator", "--es", "restore_fixture", "same",
              "--es", "auth_uid", "qa-user-w", "--es", "widget_fixture", "shopping", timeout=60)
    time.sleep(8)
    c.step(f"release DemoActivity start: {out.strip()[:160]!r}")
    if _notif_present():
        raise Fail("release build posted the QA dose notification")
    if c.screen().has("QA widget bound id") or c.screen().has("Publish verified family widget"):
        raise Fail("release build exposed the QA widget host")
    if snap() != before:
        raise Fail("release build wrote to the emulator database through a debug flag")


WIDGET_FIXTURE_UID = "qa-user-w"
WIDGET_FAMILIES = (("qa-widget-a", "QA widget Alpha groceries"), ("qa-widget-b", "QA widget Beta groceries"))


def _widget_body_matches(c, expected=None):
    """Actual AppWidgetHostView's provider-owned RemoteViews, not the host's status label or prefs."""
    screen = c.screen()
    if screen.has("QA widget FAILED"):
        raise Fail("widget host reported binding/publication failure", screen)
    root = screen._xml_root
    if root is None:
        return False
    def views(name):
        return [n for n in root.iter("node") if n.get("package") == PKG and n.get("resource-id") == f"{PKG}:id/{name}"]
    heads, bodies = views("widget_head"), views("widget_body")
    if len(heads) != 1 or len(bodies) > 1:
        return False
    body = bodies[0].get("text", "") if bodies else ""
    head = heads[0].get("text", "")
    if expected is None:
        return head == "Open SARAH AI" and not body
    return (head == "Available: 1 to buy" and expected in body and "QA widget private groceries" not in body
            and all(other not in body for _, other in WIDGET_FAMILIES if other != expected))


def _widget_consent_button(screen):
    """Recognize only the exact AOSP widget consent dialog, with persistent consent unchecked."""
    root = screen._xml_root
    if root is None:
        return None
    settings = [n for n in root.iter("node") if n.get("package") == "com.android.settings"]
    if not any(n.get("text", "").strip().lower() == "create widget and allow access?" for n in settings):
        return None
    always_allow = [n for n in settings if n.get("checkable") == "true"]
    if len(always_allow) != 1 or always_allow[0].get("checked") != "false":
        raise Fail("harness: widget consent must offer unchecked, non-persistent binding", screen)
    create = [n for n in settings if n.get("text", "").strip().lower() == "create"
              and n.get("class") == "android.widget.Button" and n.get("clickable") == "true"
              and n.get("enabled") == "true"]
    if len(create) != 1:
        raise Fail("harness: trusted widget consent Create button missing or ambiguous", screen)
    b = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", create[0].get("bounds", ""))
    if b is None:
        raise Fail("harness: widget consent Create button has no bounds", screen)
    x1, y1, x2, y2 = map(int, b.groups())
    if not (x1 < x2 and y1 < y2):
        raise Fail("harness: widget consent Create button has empty bounds", screen)
    return (x1 + x2) // 2, (y1 + y2) // 2


def _bind_widget_with_consent(c):
    """Await the real host's OS provider ID; approve at most one widget in Android Settings."""
    end = time.monotonic() + 60
    consented = False
    while time.monotonic() < end:
        screen = c.screen()
        owned = [n["text"] for n in screen.nodes if n["pkg"] == PKG]
        if any(re.fullmatch(r"QA widget bound id [1-9][0-9]*", text) for text in owned):
            c.step("actual OS widget provider/id verified in the host")
            return
        failures = [text for text in owned if text.startswith("QA widget FAILED:")]
        if failures:
            raise Fail("harness: " + failures[0], screen)
        coords = _widget_consent_button(screen)
        if coords is not None and not consented:
            adb("shell", "input", "tap", str(coords[0]), str(coords[1]))
            consented = True
            c.step("approved exactly one widget in Android Settings; persistent consent left unchecked")
        time.sleep(0.5)
    raise Fail("harness: no verified OS widget binding after consent", c.screen())


def shopping_widget_scope(c):
    """Bind a real ShoppingWidget on the emulator and observe the actual RemoteViews after family switch/revoke."""
    uid = WIDGET_FIXTURE_UID
    profile = f"users/{uid}"
    task = "qa_widget_item"
    private_path = f"{profile}/tasks/qa_widget_private"
    paths = [private_path, profile]
    opened = False
    try:
        for family, title in WIDGET_FAMILIES:
            table = f"families/{family}"
            for path, fields in ((table, {"name": "QA widget family", "ownerUid": uid}),
                                 (f"{table}/members/{uid}", {"uid": uid, "status": "ACTIVE", "role": "ADULT"}),
                                 (f"{table}/tasks/{task}", {"type": "SHOPPING", "title": title, "status": "Pending", "isCompleted": False, "isDeleted": False, "visibility": "Family"})):
                paths.append(path)
                if c.rest("PATCH", path, fields) != 200:
                    raise Fail("harness: failed to seed synthetic family/widget row")
        if c.rest("PATCH", profile, {"uid": uid, "name": "QA Widget", "activeFamilyId": WIDGET_FAMILIES[0][0]}) != 200:
            raise Fail("harness: failed to seed widget profile")
        if c.rest("PATCH", private_path, {"type": "SHOPPING", "title": "QA widget private groceries", "status": "Pending", "isCompleted": False, "isDeleted": False, "_private": True}) != 200:
            raise Fail("harness: failed to seed private negative-control row")
        c.launch("home", extra=AUTH + ("--es", "auth_uid", uid, "--es", "widget_fixture", "shopping"))
        opened = True
        _bind_widget_with_consent(c)
        wait_until(lambda: _widget_body_matches(c), 20, "bound widget did not start with a generic provider view", c)
        pid = adb("shell", "pidof", PKG).strip()
        if not pid:
            raise Fail("harness: no host process")
        c.tap("Publish verified family widget", exact=True)
        c.expect("QA widget published qa-widget-a", wait=45)
        wait_until(lambda: _widget_body_matches(c, WIDGET_FAMILIES[0][1]), 20, "real widget did not show verified family A only", c)
        c.step("bound OS provider shows family A title/count, no private or family B row")
        if c.rest("PATCH", profile + "?updateMask.fieldPaths=activeFamilyId", {"activeFamilyId": WIDGET_FAMILIES[1][0]}) != 200:
            raise Fail("harness: family switch failed")
        wait_until(lambda: _widget_body_matches(c), 30, "PRIVACY: old widget view not automatically masked on switch", c)
        # No new activity or manual refresh: the actual listener masks existing provider RemoteViews.
        c.tap("Publish verified family widget", exact=True)
        c.expect("QA widget published qa-widget-b", wait=45)
        wait_until(lambda: _widget_body_matches(c, WIDGET_FAMILIES[1][1]), 20, "real widget did not show verified family B only", c)
        if c.rest("DELETE", f"families/{WIDGET_FAMILIES[1][0]}/members/{uid}") not in (200, 204):
            raise Fail("harness: membership revocation failed")
        wait_until(lambda: _widget_body_matches(c), 30, "PRIVACY: existing widget not automatically masked on revoke", c)
        if adb("shell", "pidof", PKG).strip() != pid:
            raise Fail("harness: widget host process changed during scope transition")
        c.step("same OS widget switched to generic, displayed only family B on verified publication, then masked on revoked membership")
        c.tap("Clean up test widget", exact=True)
        c.expect("QA widget cleaned up", wait=8)
        opened = False
    finally:
        primary = sys.exc_info()[1]
        cleanup_errors = []
        if opened:
            try:
                c.tap("Clean up test widget", exact=True)
                c.expect("QA widget cleaned up", wait=8)
            except Exception as error:
                cleanup_errors.append(f"OS widget host: {error}")
        try:
            stopped = subprocess.run(["adb", "shell", "am", "force-stop", PKG],
                                     capture_output=True, text=True, timeout=30)
            if stopped.returncode:
                cleanup_errors.append(f"force-stop exit {stopped.returncode}: {stopped.stderr.strip()[:160]}")
        except Exception as error:
            cleanup_errors.append(f"force-stop: {error}")
        for path in reversed(paths):
            try:
                code = c.rest("DELETE", path)
                if code not in (200, 204, 404):
                    cleanup_errors.append(f"DELETE {path}: HTTP {code}")
            except Exception as error:
                cleanup_errors.append(f"DELETE {path}: {error}")
        if cleanup_errors:
            c.step("fixture cleanup failures: " + "; ".join(cleanup_errors))
            if primary is None:
                raise Fail("harness: synthetic widget fixture cleanup failed")
            c.step(f"preserving original fixture failure: {primary}")


FIXTURES = [
    ("fixture_f6_assistant_retry", "Money", f6_assistant_retry),
    ("fixture_shopping_widget_scope", "Life", shopping_widget_scope),
    ("fixture_s1_concurrent_edit", "Life", s1_concurrent_edit),
    ("fixture_f6_expense_total", "Money", f6_expense_total),
    ("fixture_search_no_egress", "Life", search_no_egress),
    ("fixture_h2_taken", "Health", h2_taken),
    ("fixture_h2_family_switch", "Health", h2_family_switch),
    ("fixture_h2_alarm_new_process", "Health", h2_alarm_new_process),
    ("fixture_dose_view_only", "Health", dose_view_only),
    ("fixture_dose_offline_restart", "Health", dose_survives_restart_offline),
    ("fixture_dose_killed", "Health", dose_survives_kill),
    ("fixture_add_medicine_pack", "Health", add_medicine_and_pack),
    ("fixture_doctor_summary", "Health", doctor_summary_two_people),
    ("fixture_interval_timer", "Health", interval_timer_saved_once),
    ("fixture_report_pdf", "Health", report_pdf_read),
    ("fixture_as_needed", "Health", as_needed_dose),
    ("fixture_diary", "Health", diary_private),
    ("fixture_route", "Health", route_recorded),
    ("fixture_food_barcode", "Health", food_barcode),
    ("fixture_food_by_hand", "Health", food_by_hand),
    ("fixture_macros", "Health", macros),
    ("fixture_meal_again", "Health", meal_again),
    ("fixture_tick_lists", "Daily life", tick_lists),
    ("fixture_journal", "Daily life", journal),
    ("fixture_utility_bills", "Money", utility_bills),
    ("fixture_parking", "Daily life", parking),
    ("fixture_bmi_history", "Health", bmi_history),
    ("fixture_repeat_edit", "Life", repeat_edit),
    ("fixture_icon_shortcuts", "Life", icon_shortcuts),
    ("fixture_fuel_log", "Life", fuel_log),
    ("fixture_record_templates", "Life", record_templates),
    ("fixture_saved_articles", "Life", saved_articles),
    ("fixture_workout_log", "Health", workout_log_form),
    ("fixture_appointment", "Health", appointment_form),
    ("fixture_vital_typo", "Health", vital_typo),
    ("fixture_health_sentence", "Health", health_sentence),
    ("fixture_dose_told_to_sarah", "Health", dose_told_to_sarah),
    ("fixture_own_goals", "Health", own_goals),
    ("fixture_own_week", "Health", own_week),
    ("fixture_step_hours", "Health", step_hours),
    ("fixture_sleep_times", "Health", sleep_times),
    ("fixture_phone_sleep", "Health", phone_sleep),
    ("fixture_add_sleep", "Health", add_sleep),
    ("fixture_drinks", "Health", drinks),
    ("fixture_emoji_keyboard", "Family", emoji_keyboard),
    ("fixture_achievements", "Health", achievements),
    ("fixture_water_history", "Health", water_history),
    ("fixture_own_plan", "Health", own_plan),
    ("fixture_visit_questions", "Health", visit_questions),
    ("fixture_dose_history", "Health", dose_history),
    ("fixture_own_food_and_best", "Health", own_food_and_best),
    ("fixture_gym_kept", "Health", gym_kept),
    ("fixture_private_recently_deleted", "Life", private_recently_deleted),
    ("fixture_family_handover", "Family", family_handover),
    ("fixture_restore_same", "Life", restore_fixture("same")),
    ("fixture_restore_same_v4", "Life", restore_fixture("same_v4")),
    ("fixture_restore_other_family", "Life", restore_fixture("other")),
    ("fixture_focus_timer", "Life", focus_timer),                     # moves the clock and puts it back
    ("fixture_repeat_alarm", "Life", repeat_alarm),                   # moves the emulator's clock and puts it back
    ("fixture_break_reminder", "Health", break_reminder_arrives),      # last: it moves the emulator's clock
]

if os.environ.get("QA_RELEASE_APK"):
    FIXTURES.append(("fixture_release_inert", "Life", release_inert))


def thumb(name):
    try:
        p = f"/tmp/e2e-{name}.png"
        pathlib.Path(p).write_bytes(adb("exec-out", "screencap", "-p", binary=True))
        subprocess.run(["convert", p, "-resize", "320x", "-quality", "45", p + ".jpg"], check=True, timeout=30)
        return f"SHOT_e2e_{name}:" + base64.b64encode(pathlib.Path(p + ".jpg").read_bytes()).decode()
    except Exception as e:
        return f"(no thumbnail: {e})"


# Scenarios allowed to end as WARNING (a recorded, visible observation that is not a confirmed defect). Every other
# scenario must pass cleanly: a warning from one of them fails the gate, so warnings cannot hide a P0/P1 failure.
WARNABLE = {"fixture_f6_assistant_retry", "sms_import_dedupe",
            "chat_send", "w3_row_icon_touch"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="e2e-results")
    ap.add_argument("--only", default="")
    ap.add_argument("--modules", action="store_true", help="also run the generic create scenario of every supported module form (opt-in until validated)")
    ap.add_argument("--fixtures", action="store_true", help="run ONLY the independent investigation fixtures (opt-in, agreed CI window)")
    ap.add_argument("--areas", default="", help="comma-separated areas to run (empty = every scenario); --list honours it, so the gate compares against the same set")
    ap.add_argument("--list", action="store_true", help="print the expected scenarios (name, area, warnable|strict) and exit")
    a = ap.parse_args()
    areas = set(filter(None, (x.strip() for x in a.areas.split(","))))
    scenarios = FIXTURES if a.fixtures else SCENARIOS + (module_scenarios() if a.modules else [])
    if a.list:
        only_l = set(filter(None, a.only.split(",")))
        for name, area, _ in scenarios:
            if (areas and area not in areas) or (only_l and name not in only_l):
                continue
            print(f"{name}\t{area}\t{'warnable' if name in WARNABLE else 'strict'}")
        return
    adb("shell", "settings", "put", "global", "hide_error_dialogs", "1")
    out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)
    only = set(filter(None, a.only.split(",")))
    results = open(out / "e2e-results.jsonl", "w")
    fails = 0
    for name, area, fn in scenarios:
        if (only and name not in only) or (areas and area not in areas):
            continue
        print(f"::group::E2E {name}", flush=True)
        if os.path.exists(MODE_FILE):
            open(MODE_FILE, "w").write("forward")      # every scenario starts with a normal network
        c = Ctx(name); status, detail = "pass", ""
        try:
            fn(c)
        except Fail as e:
            status, detail = "fail", str(e.args[0])
            if len(e.args) > 1:
                print("UI nodes at failure:"); [print("   ", l) for l in e.args[1].dump()]
            print(thumb(name))
        except Exception as e:  # harness errors are failures, never silent passes
            status, detail = "fail", f"harness error: {type(e).__name__}: {e}"
            print(thumb(name))
        if status == "pass" and c.warnings:
            status, detail = "warn", "; ".join(c.warnings)
        if os.path.exists(MODE_FILE):
            open(MODE_FILE, "w").write("forward")
        fails += status == "fail"
        print(f"E2E {name}: {status.upper()} {detail}")
        print("::endgroup::")
        if status == "fail":
            print(f"::error title=E2E {name}::{detail[:300]}")
        elif status == "warn":
            print(f"::warning title=E2E {name}::{detail[:300]}")
        results.write(json.dumps({"name": name, "area": area, "status": status, "steps": c.steps, "detail": detail}) + "\n"); results.flush()
    adb("logcat", "-d", "-b", "crash") and (out / "crash-logcat.txt").write_text(adb("logcat", "-d", "-b", "crash")[-20000:])
    sys.exit(0)


if __name__ == "__main__":
    main()
