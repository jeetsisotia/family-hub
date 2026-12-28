"""Host-only test of the strict late-delete QA assertion, not a device test."""
import ast
from pathlib import Path
import unittest

SOURCE = ast.parse(Path(__file__).with_name("e2e.py").read_text())


class Fail(Exception):
    pass


class Screen:
    def __init__(self, labels=()):
        self.labels = labels

    def has(self, label):
        return label in self.labels


class FakeCtx:
    def __init__(self, rows, notice=("Delete not completed", "QA Locked B", "not deleted")):
        self.rows = rows
        self.notice = notice
        self.taps = []
        self.warnings = []
        self.steps = []

    def rest(self, *_args, **_kwargs):
        return 403

    def net(self, *_args):
        pass

    def expect(self, label, **_kwargs):
        if label == "Delete not completed":
            if label not in self.notice:
                raise Fail("missing persistent refusal notice")
            return Screen(self.notice)
        return Screen(("Could not delete", "Retry"))

    def tap(self, label, **_kwargs):
        self.taps.append(label)

    def screen(self):
        return Screen()

    def step(self, text):
        self.steps.append(text)

    def warn(self, text):
        self.warnings.append(text)

    def db(self, collection, scope, *, strict=False):
        assert (collection, scope, strict) == ("expenses", "family", True)
        return self.rows


def run(ctx):
    ns = dict(Fail=Fail, FAMILY="family", seed_expense=lambda *_: None,
              open_delete_dialog=lambda *_: None,
              press_delete=lambda *_: ("accepted", Screen()),
              server_deleted=lambda *_: False)
    node = next(n for n in SOURCE.body if isinstance(n, ast.FunctionDef) and n.name == "delete_rejected_after_timeout")
    exec(compile(ast.Module(body=[node], type_ignores=[]), "e2e.py", "exec"), ns)
    ns[node.name](ctx)


class DeleteTimeoutFixtureTest(unittest.TestCase):
    def test_persistent_notice_and_retained_server_row(self):
        ctx = FakeCtx([{"_id": "qa-lock-b", "isDeleted": False}])
        run(ctx)
        self.assertEqual(ctx.warnings, [])
        self.assertIn("OK", ctx.taps)
        self.assertIn("server entry remains undeleted", ctx.steps[-1])

    def test_missing_notice_is_a_failure(self):
        with self.assertRaisesRegex(Fail, "missing persistent refusal notice"):
            run(FakeCtx([{"_id": "qa-lock-b", "isDeleted": False}], notice=()))

    def test_wrong_entry_notice_is_a_failure(self):
        with self.assertRaisesRegex(Fail, "did not name the undeleted entry"):
            run(FakeCtx([{"_id": "qa-lock-b", "isDeleted": False}],
                        notice=("Delete not completed", "QA Locked A", "not deleted")))

    def test_missing_or_deleted_row_rejected_even_with_visible_ui_row(self):
        for rows in ([], [{"_id": "qa-lock-b", "isDeleted": True}],
                     [{"_id": "qa-lock-b", "isDeleted": "true"}]):
            with self.subTest(rows=rows), self.assertRaisesRegex(Fail, "entry was removed on the server"):
                run(FakeCtx(rows))


if __name__ == "__main__":
    unittest.main()
