"""Host-only regressions of Android QA fixture logic; no emulator or network needed."""
import ast
import io
import json
import pathlib
import re
import xml.etree.ElementTree as ET
import types
import unittest

TREE = ast.parse(pathlib.Path(__file__).with_name("e2e.py").read_text())


class Fail(Exception):
    pass


def extract(name, namespace, owner=None):
    nodes = TREE.body if owner is None else next(
        n.body for n in TREE.body if isinstance(n, ast.ClassDef) and n.name == owner
    )
    node = next(n for n in nodes if isinstance(n, ast.FunctionDef) and n.name == name)
    exec(compile(ast.Module(body=[node], type_ignores=[]), "e2e.py", "exec"), namespace)
    return namespace[name]


class Screen:
    def find(self, *args):
        return True

    def has(self, label):
        return label == "Save"


class Fixture:
    def __init__(self, mode="private"):
        self.shared, self.personal = {}, {}
        self.mode = mode
        self.title = ""

    def seed(self, ident, title):
        if self.mode != "missing-seed":
            self.shared[ident] = {"_id": ident, "title": title}

    def db(self, collection, scope, strict=False):
        assert strict, "permission test must not swallow database read errors"
        return list((self.shared if scope == "family" else self.personal).values())

    def launch(self, *args):
        # The real DemoStore seeds sample rows when both collections are empty.
        if not (self.shared or self.personal):
            self.shared["sample"] = {"_id": "sample", "title": "Sample data"}

    def space(self, *_):
        pass

    def snap(self, *_):
        return Screen()

    def screen(self):
        return Screen()

    def step(self, *_):
        pass

    def fill(self, field, value):
        if field == "Description":
            self.title = value

    def tap(self, label, **_):
        if label != "Save":
            return
        if self.mode == "family":
            self.shared["bad"] = {"_id": "bad", "title": self.title}
        elif self.mode == "changed-family":
            self.shared["qa-finance-view-only-anchor"] = {
                "_id": "qa-finance-view-only-anchor", "title": "Changed"
            }
        elif self.mode != "missing-private":
            self.personal["ok"] = {"_id": "ok", "title": self.title}
            if self.mode == "duplicate":
                self.personal["dup"] = {"_id": "dup", "title": self.title}


def wait_until(fn, _seconds, what, _ctx):
    if not fn():
        raise Fail(what)


def scenario():
    return extract("finance_view_only", {
        "Fail": Fail, "time": types.SimpleNamespace(time_ns=lambda: 1),
        "seed_expense": lambda c, ident, title: c.seed(ident, title),
        "wait_until": wait_until,
    })


class FinanceFixtureTest(unittest.TestCase):
    def test_cold_db_has_verified_anchor_and_private_save(self):
        c = Fixture()
        scenario()(c)
        self.assertEqual(set(c.shared), {"qa-finance-view-only-anchor"})
        self.assertEqual(len(c.personal), 1)

    def test_family_and_private_failure_modes(self):
        for mode, message in [
            ("missing-seed", "seed is missing"),
            ("family", "changed FAMILY"),
            ("changed-family", "changed FAMILY"),
            ("duplicate", "exactly one Personal"),
            ("missing-private", "did not reach Personal"),
        ]:
            with self.subTest(mode=mode):
                with self.assertRaisesRegex(Fail, message):
                    scenario()(Fixture(mode))

    def test_strict_db_read_fails_closed(self):
        def bad_read(*_, **__):
            raise OSError("unavailable")

        url = types.SimpleNamespace(Request=lambda *a, **k: None, urlopen=bad_read)
        db = extract("db", {"Fail": Fail, "FAMILY": "f", "UID": "u", "FS": "mock:",
                           "OWNER": {}, "urllib": types.SimpleNamespace(request=url),
                           "json": json}, owner="Ctx")
        with self.assertRaisesRegex(Fail, "could not read"):
            db(None, "expenses", "family", strict=True)
        self.assertEqual(db(None, "expenses", "family"), [])
        url.urlopen = lambda *a, **k: io.StringIO('{"nextPageToken":"next"}')
        with self.assertRaisesRegex(Fail, "incomplete snapshot"):
            db(None, "expenses", "family", strict=True)


class ExploreActionabilityTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        node = next(n for n in TREE.body if isinstance(n, ast.ClassDef) and n.name == "Screen")
        ns = {"ET": ET, "re": re, "PKG": "com.familyhub.app"}
        exec(compile(ast.Module(body=[node], type_ignores=[]), "e2e.py", "exec"), ns)
        cls.screen_type = ns["Screen"]

    def screen(self, xml):
        screen = self.screen_type.__new__(self.screen_type)
        screen._xml_root = ET.fromstring("<hierarchy>" + xml + "</hierarchy>")
        return screen

    def node(self, text="", children="", *, click=False, enabled=True, bounds="[0,0][100,100]", pkg="com.familyhub.app"):
        return (f'<node text="{text}" content-desc="" package="{pkg}" class="android.view.View" '
                f'clickable="{str(click).lower()}" enabled="{str(enabled).lower()}" bounds="{bounds}">'
                f'{children}</node>')

    def test_compose_child_label_maps_to_unique_clickable_parent(self):
        # Exact XML shape in failed run 52164474757: tile clickable, label not.
        label = self.node("Vitals", bounds="[135,765][214,804]")
        tile = self.node(children=label, click=True, bounds="[53,639][296,823]")
        s = self.screen(tile)
        self.assertEqual(len(s.find_actionable("Vitals")), 1)
        self.assertEqual(s.find_actionable("Vitals")[0].get("bounds"), "[53,639][296,823]")
        self.assertEqual(len(self.screen(self.node("Vitals", click=True)).find_actionable("Vitals")), 1)

    def test_family_negative_rejects_clickable_tile_but_not_notice_or_sibling(self):
        label = self.node("Vitals", bounds="[25,25][50,50]")
        # An unrelated clickable sibling can overlap the label; it is NOT an ancestor.
        shortcut = self.node("Show in Personal", click=True)
        self.assertFalse(self.screen(label + shortcut).find_actionable("Vitals"))
        self.assertFalse(self.screen(self.node("Vitals is only available in Personal", click=True)).find_actionable("Vitals"))
        self.assertFalse(self.screen(self.node(children=label, click=True, enabled=False)).find_actionable("Vitals"))
        self.assertFalse(self.screen(self.node(children=label, click=True, pkg="android")).find_actionable("Vitals"))
        self.assertFalse(self.screen(self.node(children=label, click=True, bounds="[0,0][10,10]")).find_actionable("Vitals"))
        self.assertTrue(self.screen(self.node(children=label, click=True)).find_actionable("Vitals"))

    def test_duplicate_routes_are_not_unique(self):
        label = self.node("Vitals", bounds="[25,25][50,50]")
        tile = self.node(children=label, click=True)
        self.assertEqual(len(self.screen(tile + tile).find_actionable("Vitals")), 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
