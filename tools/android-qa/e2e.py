#!/usr/bin/env python3
"""Module end-to-end scenarios on the emulator: real UI actions, real saves, results verified in a test database.

    e2e.py --out e2e-results [--only name,name] [--pkg com.familyhub.app]

Isolation: the app opens DemoActivity (debug build only) with --es store emulator, which points Firestore at the
local test database (Firestore emulator on the runner, project demo-familyhub, family demo-family). No real account,
Google project or record is reachable; the database is empty at start and discarded with the runner.

Each scenario returns PASS/FAIL with evidence printed to the job log (labels seen, UI nodes on failure, a thumbnail).
Results: OUT/e2e-results.jsonl, one line per scenario: {name, area, status, steps, detail}.
"""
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


FS = f"http://localhost:8080/v1/projects/{_project()}/databases/(default)/documents"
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

    def launch(self, route, store="emulator"):
        adb("shell", "am", "force-stop", PKG); adb("logcat", "-c")
        adb("shell", "am", "start", "-W", "-n", f"{PKG}/.DemoActivity", "--es", "route", route, "--es", "store", store, timeout=90)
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

    def snap(self, note=""):
        """Print the visible labels so the log shows what each step produced."""
        s = self.screen()
        labels = [n["text"] or n["desc"] for n in s.nodes if (n["text"] or n["desc"]) and n["pkg"].startswith("com.familyhub")]
        print(f"    [screen{(' ' + note) if note else ''}] " + " | ".join(dict.fromkeys(labels))[:600], flush=True)
        return s

    def keyboard_up(self):
        return "mInputShown=true" in adb("shell", "dumpsys", "input_method")

    def fill(self, label, value, clear=False):
        """Type into the input whose caption (a text node drawn inside the field) starts with `label`.
        clear=True empties the field first (for edits)."""
        s = self.screen()
        caps = [n for n in s.nodes if n["text"].lower().startswith(label.lower()) and n["cls"] == "TextView"]
        field = None
        for cap in caps:
            cx, cy = s.center(cap)
            inside = [n for n in s.nodes if n["cls"] == "EditText" and n["b"][0] <= cx <= n["b"][2] and n["b"][1] <= cy <= n["b"][3]]
            if inside:
                field = inside[0]; break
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

    def db(self, collection, scope=None):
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
                print(f"  [db] read of {path} failed: {e}")
                continue
            for doc in d.get("documents", []):
                f = {k: next(iter(v.values())) for k, v in doc.get("fields", {}).items()}
                f["_id"] = doc["name"].rsplit("/", 1)[-1]; f["_scope"] = sc; out.append(f)
        return out


# ---------------- scenarios ----------------

def dump_db():
    """Diagnostic: what the test database holds under each project id (names only), plus the app's own database log lines."""
    for proj in sorted({_project(), "demo-familyhub", "family-hub-1465f"}):
        base = f"http://localhost:8080/v1/projects/{proj}/databases/(default)/documents"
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
                req = urllib.request.Request(f"http://localhost:8080/v1/projects/{proj}/databases/(default)/documents:runQuery", data=body, headers={"Content-Type": "application/json", **OWNER})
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
    c.fill("Amount", "200"); c.fill("Description", key)
    c.tap("Save", exact=True, wait=3)
    r = wait_for(lambda r: any(float(d.get("amountInr") or 0) == 200 for d in r), "new entry not saved with ₹200")
    c.step(f"created: {len(r)} document(s), amountInr=200")
    # Edit
    c.launch("finance"); c.expect(key); c.tap(key, exact=True, wait=2)
    c.tap_scrolling("Edit details"); c.snap("edit form")
    c.fill("Amount", "250", clear=True)
    c.tap("Save", exact=True, wait=3)
    wait_for(lambda r: len(r) == 1 and float(r[0].get("amountInr") or 0) == 250, "edited amount ₹250 not in the database (or the edit made a duplicate)")
    c.step("edit persisted: amountInr=250, still one document")
    c.launch("finance"); c.expect("₹250"); c.step("edited amount shown after a cold restart")
    # Delete
    c.tap(key, exact=True, wait=2)
    c.tap_scrolling("Delete"); c.expect("Delete this entry?")
    b = c.wait_stable("Delete")  # W1: tap only once the dialog has stopped moving
    t0 = time.time()
    c.tap("Delete", exact=True, nth=-1, wait=2.5)  # the dialog's button (last match), not the sheet action
    if c.screen().has("Delete this entry?"):
        # W1 evidence: one tap on a settled, visible button did nothing. Never retried silently: recorded as a warning.
        c.warn(f"W1: first tap on the confirm dialog's Delete (bounds {b}, settled, {time.time() - t0:.1f}s) did nothing")
        c.tap("Delete", exact=True, nth=-1, wait=2.5)
        if c.screen().has("Delete this entry?"):
            raise Fail("confirm dialog's Delete button did nothing after two taps", c.screen())
        c.step("diagnostic second tap worked")
    wait_for(lambda r: not r or all(d.get("isDeleted") in (True, "true") for d in r), "deleted entry still live in the database")
    c.step("delete persisted (removed or marked deleted)")
    c.launch("finance"); c.expect(key, present=False); c.step("deleted entry gone after a cold restart")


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
    c.launch("finance"); c.expect("QA Locked", wait=8); c.tap("QA Locked", exact=True, wait=2)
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
    before = len(all_expenses(c))
    c.launch("import"); time.sleep(3)
    s = c.snap("import found")
    m = [re.fullmatch(r"Add (\d+) to Finance", n["text"]) for n in s.nodes]
    m = [x for x in m if x]
    if not m:
        raise Fail("no 'Add N to Finance' after parsing the sample bank SMS", s)
    n = int(m[0].group(1)); c.step(f"parsed {n} transaction(s) from the sample SMS")
    c.tap(f"Add {n} to Finance", exact=True, wait=3)
    end = time.time() + 15
    while time.time() < end and len(all_expenses(c)) < before + n:
        time.sleep(1)
    rows = all_expenses(c)
    if len(rows) != before + n:
        raise Fail(f"expected {n} new entries in the database, found {len(rows) - before}", c.screen())
    amounts = {float(d.get("amountInr") or 0) for d in rows}
    for want in (450.0, 2199.0):
        if want not in amounts:
            raise Fail(f"imported amount ₹{want:g} missing from the database", c.screen())
    c.step(f"{n} entries saved, amounts ₹450 and ₹2,199 present")
    c.launch("import"); time.sleep(3)
    s = c.snap("import again")
    again = [int(x.group(1)) for x in (re.fullmatch(r"Add (\d+) to Finance", nd["text"]) for nd in s.nodes) if x]
    if again and again[0] > 0:
        raise Fail(f"re-importing the same SMS offers {again[0]} entries again (duplicates)", s)
    if not (s.has("already in Finance") or s.has("Everything found is already")):
        c.warn("re-import offered nothing new but did not say the messages are already in Finance")
    time.sleep(2)
    if len(all_expenses(c)) != before + n:
        raise Fail("database changed on re-import", c.screen())
    c.step("re-import added nothing (duplicates prevented)")


def finance_private_isolation(c):
    """Personal vs Family: an 'Only me' entry is stored privately (users/<uid>/expenses), never in the family path,
    and appears only in the Personal view."""
    key = "QA Private Chai"
    c.launch("finance")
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
    c.expect(key, wait=5); c.step("visible in Personal")


def finance_view_only(c):
    """Permissions: a member a Family Admin limited to view-only Finance cannot add an entry."""
    before = len(all_expenses(c))
    c.launch("limited:finance")
    s = c.snap("view-only finance")
    if s.find("Add transaction", True):
        c.tap("Add transaction", exact=True, wait=2)
        s = c.snap("after tapping add")
        if s.has("Save") and not s.has("view-only"):
            c.fill("Amount", "11"); c.fill("Description", "QA Should Not Save")
            c.tap("Save", exact=True, wait=3)
    time.sleep(2)
    if [d for d in all_expenses(c) if d.get("title") == "QA Should Not Save"] or len(all_expenses(c)) != before:
        raise Fail("a view-only member changed Finance", c.screen())
    c.step("no change reached the database as a view-only member")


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
    if [o for o in others if len(o["text"]) > 12]:
        c.warn(f"sent message is not the last in the thread (below it: {[o['text'][:30] for o in others][:3]})")
    if [n for n in c.screen().nodes if n["cls"] == "EditText" and "QA hello" in n["text"]]:
        raise Fail("message box was not cleared after sending", c.screen())
    c.step("message shown in the thread, box cleared")


def offline_recovery(c):
    """Offline: a Finance entry saved with the database unreachable must not be lost or duplicated. On the next
    launch with the database reachable it either arrives exactly once, or the app had told the user it was not saved."""
    key = "QA Offline Tea"
    c.launch("finance", store="offline")
    c.tap("Add transaction", exact=True)
    c.fill("Amount", "99"); c.fill("Description", key)
    c.tap("Save", exact=True, wait=6)
    s = c.snap("after offline save")
    told = any(re.search(r"offline|not saved|could not|waiting|will be sent|no connection|try again", n["text"], re.I) for n in s.nodes)
    if [d for d in c.db("expenses") if d.get("title") == key]:
        raise Fail("reached the database while it was unreachable (test setup wrong)")
    c.step(f"offline: not in the database; user told it is pending/not saved: {told}")
    c.launch("finance", store="emulator")
    end = time.time() + 25
    rows = []
    while time.time() < end:
        rows = [d for d in c.db("expenses") if d.get("title") == key]
        if rows:
            time.sleep(3); rows = [d for d in c.db("expenses") if d.get("title") == key]; break
        time.sleep(1)
    if len(rows) > 1:
        raise Fail(f"offline entry duplicated on recovery ({len(rows)} copies)", c.screen())
    if rows:
        c.step("back online: the entry reached the database exactly once")
    elif told:
        c.step("not sent after recovery, and the user had been told it was not saved")
    else:
        raise Fail("offline entry silently lost: never reached the database and the user was not told", c.screen())


SCENARIOS = [
    ("calendar_tap_targets", "Life", calendar_targets),
    ("crud_notes", "Life", crud("notes", "items", [("Title", "QA Note Alpha")], "QA Note Alpha", "Life")),
    ("crud_wishlist", "Life", crud("wishlist", "items", [("Product", "QA Wish Alpha")], "QA Wish Alpha", "Life")),
    ("crud_finance", "Money", crud("finance", "expenses", [("Amount", "321"), ("Description", "QA Lunch")], "QA Lunch", "Money", add_label="Add transaction", ui_list=True)),
    ("finance_edit_delete", "Money", finance_edit_delete),
    ("finance_delete_refused", "Money", finance_delete_refused),
    ("sms_import_dedupe", "Money", sms_import_dedupe),
    ("finance_private_isolation", "Money", finance_private_isolation),
    ("finance_view_only", "Settings & You", finance_view_only),
    ("w3_row_icon_touch", "Life", w3_row_icon_touch),
    ("chat_send", "Family", chat_send),
    ("offline_recovery", "Money", offline_recovery),
]


def thumb(name):
    try:
        p = f"/tmp/e2e-{name}.png"
        pathlib.Path(p).write_bytes(adb("exec-out", "screencap", "-p", binary=True))
        subprocess.run(["convert", p, "-resize", "320x", "-quality", "45", p + ".jpg"], check=True, timeout=30)
        return f"SHOT_e2e_{name}:" + base64.b64encode(pathlib.Path(p + ".jpg").read_bytes()).decode()
    except Exception as e:
        return f"(no thumbnail: {e})"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="e2e-results")
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    adb("shell", "settings", "put", "global", "hide_error_dialogs", "1")
    out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)
    only = set(filter(None, a.only.split(",")))
    results = open(out / "e2e-results.jsonl", "a")
    fails = 0
    for name, area, fn in SCENARIOS:
        if only and name not in only:
            continue
        print(f"::group::E2E {name}", flush=True)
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
