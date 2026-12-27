#!/usr/bin/env python3
"""Every assistant action that creates a record must save under the card's fixed record id (newId = a.recordId()).

Without it, tapping Retry after a save that failed or was cancelled part-way could add the same vital, workout, expense
or task twice. Scans applyAction in ui/ai/AiActions.kt for saveScoped(... null, ...) calls without newId.
Also checks the G2 task-history serializer never truncates its supplied rows.
Run: python3 tools/ai-audit/check.py [--self-test|--history-self-test|--history]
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


HISTORY_SRC = SRC.parent.parent / "platform/AgentRouting.kt"


def scan_agent_history(text):
    """Source contract, not an Android storage test: the actual save iterates the full list."""
    match = re.search(r"object AgentTaskStore\s*\{.*?private fun save\([^\n]*list: List<Task>\)\s*\{(.*?)\n    \}", text, re.S)
    if not match:
        return ["AgentTaskStore.save not found: the history audit needs updating"]
    body = match.group(1)
    if len(re.findall(r"\blist\b", body)) != 1 or not re.search(r"\blist\.forEach\s*\{\s*a\.put\(", body):
        return ["AgentTaskStore.save must serialize every task, without an implicit history limit"]
    if not re.search(r'write\(c,\s*uid,\s*"t",\s*a\.toString\(\)\)', body):
        return ["AgentTaskStore.save must write the serialized task array to this account"]
    return []


def test_agent_history_contract():
    fixture = """object AgentTaskStore {
    private fun save(c: Context, uid: String, list: List<Task>) {
        val a = JSONArray(); list.forEach { a.put(JSONObject()) }
        write(c, uid, "t", a.toString())
    }
}"""
    assert not scan_agent_history(fixture)
    assert scan_agent_history(fixture.replace("list.forEach", "list.take(60).forEach")), "G2 regression silently evicts the 61st task"
    assert scan_agent_history(fixture.replace("list.forEach", "list.filter { it.status == \"done\" }.forEach")), "filtering would lose tasks"
    assert scan_agent_history(fixture.replace('write(c, uid, "t", a.toString())', 'write(c, "", "t", a.toString())')), "must preserve account scope"
    assert scan_agent_history(""), "missing source is not a pass"


def main():
    if "--history-self-test" in sys.argv:
        test_agent_history_contract()
        print("agent history source-contract self-test OK")
        return 0
    if "--history" in sys.argv:
        bad = scan_agent_history(HISTORY_SRC.read_text())
        for b in bad:
            print("FAIL", b)
        print("agent history source contract: " + ("FAILED" if bad else "all supplied task rows serialized in account scope"))
        return 1 if bad else 0
    if "--self-test" in sys.argv:
        assert scan('suspend fun applyAction(){ repo.saveScoped(f, u, "items", null, mapOf("a" to 1), true) }\nsuspend fun runAiAction'), "missing newId must be flagged"
        assert not scan('suspend fun applyAction(){ repo.saveScoped(f, u, "items", null, mapOf("a" to 1), true, newId = a.recordId()) }\nsuspend fun runAiAction')
        assert not scan('suspend fun applyAction(){ repo.saveScoped(f, u, "items", cur, upd, true) }\nsuspend fun runAiAction'), "edits are not creates"
        test_agent_history_contract()
        print("ai-audit self-test OK (including agent history source contract)")
        return 0
    bad = scan(SRC.read_text()) + scan_agent_history(HISTORY_SRC.read_text())
    for b in bad:
        print("FAIL", b)
    print("ai-audit: " + ("FAILED" if bad else "every assistant create keeps one record id per card; full activity history serialized"))
    return 1 if bad else 0


sys.exit(main())
