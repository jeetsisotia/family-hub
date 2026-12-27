"""Host-only test of the late-delete QA assertion, not a device/toast test."""
import ast
from pathlib import Path
import types
import unittest

SOURCE = ast.parse(Path(__file__).with_name("e2e.py").read_text())


class Fail(Exception):
    pass


class Screen:
    def has(self, label):
        return label in {"Could not delete", "Retry"}


class FakeCtx:
    def __init__(self, rows):
        self.rows = rows
        self.warnings = []
        self.steps = []

    def rest(self, *_args, **_kwargs):
        return 403

    def net(self, *_args):
        pass

    def expect(self, *_args, **_kwargs):
        return Screen()

    def tap(self, *_args, **_kwargs):
        pass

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
    clock = iter([0, 21])
    ns = dict(Fail=Fail, FAMILY="family", seed_expense=lambda *_: None,
              open_delete_dialog=lambda *_: None,
              press_delete=lambda *_: ("accepted", Screen()),
              server_deleted=lambda *_: False,
              time=types.SimpleNamespace(time=lambda: next(clock), sleep=lambda _: None))
    node = next(n for n in SOURCE.body if isinstance(n, ast.FunctionDef) and n.name == "delete_rejected_after_timeout")
    exec(compile(ast.Module(body=[node], type_ignores=[]), "e2e.py", "exec"), ns)
    ns[node.name](ctx)


class DeleteTimeoutFixtureTest(unittest.TestCase):
    def test_unobserved_toast_still_requires_retained_server_row(self):
        ctx = FakeCtx([{"_id": "qa-lock-b", "isDeleted": False}])
        run(ctx)
        self.assertEqual(len(ctx.warnings), 1)
        self.assertIn("not visible", ctx.warnings[0])
        self.assertIn("server entry remains undeleted", ctx.steps[-1])

    def test_missing_or_deleted_row_rejected_even_with_visible_ui_row(self):
        for rows in ([], [{"_id": "qa-lock-b", "isDeleted": True}],
                     [{"_id": "qa-lock-b", "isDeleted": "true"}]):
            with self.subTest(rows=rows), self.assertRaisesRegex(Fail, "entry was removed on the server"):
                run(FakeCtx(rows))


if __name__ == "__main__":
    unittest.main()
