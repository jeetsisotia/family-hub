#!/usr/bin/env python3
"""Every assistant action that creates a record must save under the card's fixed record id (newId = a.recordId()).

Without it, tapping Retry after a save that failed or was cancelled part-way could add the same vital, workout, expense
or task twice. Scans applyAction in ui/ai/AiActions.kt for saveScoped(... null, ...) calls without newId.
Run: python3 tools/ai-audit/check.py [--self-test]
"""
import pathlib, re, sys

SRC = pathlib.Path(__file__).resolve().parents[2] / "app/src/main/java/com/familyhub/app/ui/ai/AiActions.kt"


def calls(text):
    i = 0
    while True:
        j = text.find("saveScoped(", i)
        if j < 0:
            return
        k, depth, instr = j + len("saveScoped("), 1, False
        while depth and k < len(text):
            c = text[k]
            if c == '"' and text[k - 1] != "\\":
                instr = not instr
            elif not instr:
                depth += {"(": 1, ")": -1}.get(c, 0)
            k += 1
        yield text.count("\n", 0, j) + 1, text[j:k]
        i = k


def scan(text):
    a, b = text.find("suspend fun applyAction"), text.find("suspend fun runAiAction")
    if a < 0 or b < 0:
        return ["applyAction not found: the audit needs updating"]
    body, base = text[a:b], text.count("\n", 0, a)
    bad = []
    for line, c in calls(body):
        if re.search(r'"[a-z]+",\s*null,', c) and "newId" not in c:
            bad.append(f"AiActions.kt:{base + line}: creates a record without newId = a.recordId(): {c[:90]!r}")
    return bad


def main():
    if "--self-test" in sys.argv:
        assert scan('suspend fun applyAction(){ repo.saveScoped(f, u, "items", null, mapOf("a" to 1), true) }\nsuspend fun runAiAction'), "missing newId must be flagged"
        assert not scan('suspend fun applyAction(){ repo.saveScoped(f, u, "items", null, mapOf("a" to 1), true, newId = a.recordId()) }\nsuspend fun runAiAction')
        assert not scan('suspend fun applyAction(){ repo.saveScoped(f, u, "items", cur, upd, true) }\nsuspend fun runAiAction'), "edits are not creates"
        print("ai-audit self-test OK")
        return 0
    bad = scan(SRC.read_text())
    for b in bad:
        print("FAIL", b)
    print("ai-audit: " + ("FAILED" if bad else "every assistant create keeps one record id per card"))
    return 1 if bad else 0


sys.exit(main())
