#!/usr/bin/env python3
"""Static regression for the final transactional backup-restore write boundary."""

from pathlib import Path

repo = Path(__file__).resolve().parents[2]
source = (repo / "app/src/main/java/com/familyhub/app/data/remote/RecordRepository.kt").read_text()
start = source.index("    suspend fun putScopedIfMissing(")
end = source.index("\n    /** The last record", start)
body = source[start:end]

def require(message: str, condition: bool) -> None:
    if not condition:
        raise AssertionError(message)

run = body.index("firestore.runTransaction")
read_destination = body.index("tx.get(destination)", run)
read_other = body.index("tx.get(otherScope)", read_destination)
decision = body.index("RestorePlan.writeDecision", run)
write_guard = body.rindex('check(auth.currentUser === account)')
write = body.index("tx.set(destination", write_guard)

require("transaction must begin before destination read", run < read_destination)
require("decision must evaluate both exact-scope reads before the write guard", decision < read_destination < read_other < write_guard)
require("account must be rechecked after both reads and immediately before write", read_other < write_guard < write)
require("restore create must not merge into an existing record", "SetOptions.merge" not in body)
require("restore create must not delete either scope", "tx.delete" not in body)
require("restore create must not use a non-transactional document write", ".document(id).set" not in body)

require("only a private restore may skip a family section the member cannot read",
        "if (!private || e.code !=" in body and "Code.PERMISSION_DENIED) throw e" in body and body.count("create(readOtherScope = false)") == 1)

print("PASS restore create-if-missing transaction source guard")
