"""The stale-edit guard must keep offline edits and new entries working (source check; behaviour is covered on the emulator)."""
import pathlib, sys
root = pathlib.Path(__file__).resolve().parents[2] / "app/src/main/java/com/familyhub/app"
repo = (root / "data/remote/RecordRepository.kt").read_text()
start = repo.index("private suspend fun mutateFreshExpense")
guard = repo[start:repo.index("private fun renewalClaims(raw", start)]
checks = {
    "online check and write share a transaction": "runTransaction" in guard and "val stored = tx.get(ref)" in guard and "checked(stored)" in guard,
    "only a missing connection falls back": "Code.UNAVAILABLE) throw e" in guard,
    "offline uses the phone's copy and the same check": "Source.CACHE" in guard and "checked(cached)" in guard,
    "another account is refused before and at the write": "account == null || account.uid == uid" in guard and "auth.currentUser === account" in guard,
    "a new entry under a reserved id is not an edit": "!com.familyhub.app.money.LoanPayments.isReservedId(existing)" in repo,
    "the assistant's undo uses its receipt, never an id alone": 'if (c.collection == "expenses") env.repo.undoAiExpense(' in (root / "ui/ai/AiActions.kt").read_text(),
}
home = (root / "ui/money/FinanceHome.kt").read_text()
checks["an open sheet follows the stored entry"] = "val rec = Ledger.scopedRecord(all, Ledger.id(opened), Ledger.isPersonal(opened)) ?: opened" in home
checks["known offline queues at once"] = "if (!SyncStatus.flow.value.online) { queueOffline(); return }" in guard
checks["a phone that only thinks it is online keeps the change too"] = "withTimeoutOrNull(SERVER_ANSWER_MS)" in guard and "if (answered == null) { givenUp.set(true); queueOffline(afterAttempt = true) }" in guard
checks["a slow delete that arrived is not an error"] = "if (removing) return" in guard and "if (removing && !cached.exists()) return" in guard
checks["a late retry after the hand-over writes nothing"] = guard.index("val stored = tx.get(ref)") < guard.index("if (givenUp.get()) return@runTransaction null") < guard.index("checked(stored)")
for name, ok in checks.items(): print("PASS" if ok else "FAIL", name)
sys.exit(0 if all(checks.values()) else 1)
