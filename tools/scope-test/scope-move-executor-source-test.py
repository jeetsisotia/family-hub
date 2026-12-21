"""Structural regression checks only; no Android SDK/Firebase runtime is exercised.

These catch accidental removal of ordering and the internal-only integration hold.
The emulator, Android transaction/retry behavior and independent release QA remain
mandatory; a passing source check is not evidence of a working transaction.
"""

import pathlib
import unittest


ROOT = pathlib.Path(__file__).resolve().parents[2]
APP = ROOT / "app/src/main/java/com/familyhub/app"
EXECUTOR = (APP / "money/scope/ScopeMoveExecutor.kt").read_text()
REPOSITORY = (APP / "data/remote/RecordRepository.kt").read_text()
DATA_TOOLS = (APP / "ui/settings/DataToolsScreen.kt").read_text()


def part(source, start, end):
    return source[source.index(start):source.index(end, source.index(start))]


class ScopeMoveExecutorSourceTest(unittest.TestCase):
    def assert_order(self, source, *steps):
        cursor = 0
        for step in steps:
            index = source.find(step, cursor)
            self.assertNotEqual(index, -1, f"Missing ordered step: {step}")
            cursor = index + len(step)

    def test_authoritative_paths_metadata_and_access(self):
        reads = part(EXECUTOR, "fun read(tx:", "fun paths(")
        for guard in [
            "snapshot.reference.path == path", "!snapshot.metadata.isFromCache",
            "!snapshot.metadata.hasPendingWrites()", 'read(tx, "users/$uid")',
            'read(tx, "families/$familyId")', 'read(tx, "families/$familyId/members/$uid")',
            'profileData["activeFamilyId"] == familyId', 'memberData["status"] == "ACTIVE"',
            'finance == "edit"', 'familyData["ownerUid"] == uid', 'memberData["isAdmin"] == true',
        ]:
            self.assertIn(guard, reads)
        self.assertIn("auth.currentUser?.takeIf { it.uid == uid }", EXECUTOR)
        self.assertIn("ScopeSnapshotFirebase.requireCurrentSelection(auth, account, started, live)", EXECUTOR)

    def test_preflight_reads_before_journal_and_atomic_write(self):
        preflight = part(EXECUTOR, "private fun prepareRead(", "private fun eventPath")
        self.assert_order(preflight, "session.authorization(tx)", "session.read(tx, paths.source)",
                          "session.read(tx, paths.destination)", "check(!destination.exists())",
                          "ScopeMovePlan.firstMove(", "sourceData[\"scopeMoveId\"]", "destination.exists()",
                          "session.fresh(paths.destination, destination)", "session.read(tx, previousEventPath(session.uid, priorId))",
                          "ScopeMovePlan.reverseMove(", "session.read(tx, plan.eventPath())", "plan.writes(")
        first = part(EXECUTOR, "suspend fun move(", "suspend fun reconcile(")
        self.assert_order(first, "operationLock.withLock", "opened.requireCurrent(session.current())",
                          "ScopeMoveJournal.pending(", "check(local.none", "UUID.randomUUID()",
                          "val prepared = awaitOnline(firestore.runTransaction", "prepareRead(tx,",
                          "ScopeMoveJournal.prepare(", "session.current()", "caller.ensureActive()",
                          "val committing = firestore.runTransaction", "prepareRead(tx,",
                          "recomputed.plan.operation() == operation",
                          "recomputed.writes.source() == prepared.writes.source()",
                          "recomputed.writes.destination() == prepared.writes.destination()",
                          "recomputed.writes.event() == prepared.writes.event()",
                          "session.current()", "tx.set(firestore.document(paths.source)",
                          "tx.set(firestore.document(paths.destination)",
                          "tx.set(firestore.document(recomputed.plan.eventPath())",
                          "withContext(NonCancellable) { awaitOnline(committing) }",
                          "caller.ensureActive()", "session.current()", "verifyAndComplete(")
        self.assertEqual(EXECUTOR.count("tx.set("), 3)
        self.assertNotIn("tx.update(", EXECUTOR)
        self.assertNotIn("tx.delete(", EXECUTOR)
        self.assertNotIn("SetOptions.merge", EXECUTOR)
        self.assertEqual(EXECUTOR.count("FieldValue.serverTimestamp()"), 1)

    def test_read_only_reconciliation_and_proof_bound_completion(self):
        recovery = EXECUTOR[EXECUTOR.index("suspend fun reconcile("):]
        self.assert_order(recovery, "operationLock.withLock", "ScopeMoveJournal.pending(",
                          ".singleOrNull { it.operationId == operationId }", "verifyAndComplete(",
                          "session.recoveryPaths(operation)", "caller.ensureActive()", "session.current()",
                          "val proof = awaitOnline(firestore.runTransaction", "session.authorization(tx)",
                          "session.read(tx, paths.source)", "session.read(tx, paths.destination)",
                          "session.read(tx, eventPath(operation))", "check(event.exists())",
                          "val priorId = operation.priorMoveId", "ScopeMovePlan.requireCommittedFirstMove(",
                          "session.read(tx, previousEventPath(session.uid, priorId))", "check(prior.exists())",
                          "ScopeMovePlan.requireCommittedReverse(", "caller.ensureActive()",
                          "proof.requireSelection(session.current())", "ScopeMoveJournal.completeVerified(",
                          "caller.ensureActive()", "session.current()")
        self.assertNotIn("ScopeMoveJournal.prepare", recovery)
        self.assertNotIn("tx.set(", recovery)
        self.assertEqual(EXECUTOR.count("ScopeMoveJournal.completeVerified("), 1)
        self.assertIn("check(op.uid == uid)", EXECUTOR)
        self.assertIn("expected.source == op.sourcePath && expected.destination == op.destinationPath", EXECUTOR)

    def test_repository_retains_move_hold(self):
        self.assertIn("internal suspend fun moveMoneyExpense(", REPOSITORY)
        self.assertIn("internal suspend fun reconcileMoneyExpenseMove(", REPOSITORY)
        self.assertIn("(opened as? ScopeMoneyRecord)?.provenance", REPOSITORY)
        self.assertIn("scopeMoves.move(context, uid, familyId, captured, toPersonal)", REPOSITORY)
        self.assertIn('require(existing == null || (existing[PRIVATE_FLAG] == true) == personal)', REPOSITORY)
        self.assertIn("Money scope moves are temporarily unavailable; the original record has not changed.", REPOSITORY)
        # The internal entrypoints are declarations only in the local source
        # checkpoint, not invoked by ordinary saves or public UI callers.
        for name in ["moveMoneyExpense(", "reconcileMoneyExpenseMove("]:
            call_sites = sum(path.read_text().count(name) for path in APP.rglob("*.kt"))
            self.assertEqual(call_sites, 1)

    def test_moved_live_same_path_lifecycle(self):
        verify = part(REPOSITORY, "fun verify(opened:", "fun assertOpened(")
        for guard in ["allowMovedLive: Boolean = false", "captured.requireSameFreshRead(fresh, current())",
                      'stored.containsKey("scopeMovedFromKind")', '!stored.containsKey("scopeMovedToKind")',
                      '!stored.containsKey("scopeMovedToFamilyId")', 'data["status"] == "ACTIVE"',
                      'perms["finance"]', '!member.metadata.hasPendingWrites()', '!member.metadata.isFromCache']:
            self.assertIn(guard, verify)
        save = part(REPOSITORY, "private suspend fun saveMoney(", "private fun listen(")
        self.assert_order(save, "session.checkProfile(tx)", "session.verify(existing, snapshot, allowMovedLive",
                          "LoanPayments.editPatch(", 'fresh.storageSnapshot().containsKey("scopeMoveId")',
                          "session.checkMovedLivePermission(tx)", "ScopeMovedLiveLifecycle.edit(",
                          "session.current()", "tx.set(ref, next)")
        mutation = part(REPOSITORY, "private suspend fun mutateMoney(", "suspend fun setFieldsMany(")
        self.assert_order(mutation, "session.checkProfile(tx)", "session.verify(opened, tx.get(ref), allowMovedLive",
                          "session.checkMovedLivePermission(tx)", "refs.forEachIndexed", "ScopeMovedLiveLifecycle.deletion(",
                          "ScopeMovedLiveLifecycle.edit(", "session.current()", "tx.set(ref, next)")
        self.assertIn("!link && !purge", mutation)
        self.assertIn('!it.containsKey("scopeMovedToKind") && !it.containsKey("scopeMovedToFamilyId")', DATA_TOOLS)
        self.assertIn("ordinaryMovedDeletion", DATA_TOOLS)
        self.assertIn("env.isAdmin && !protectedDeletion(r)", DATA_TOOLS)


if __name__ == "__main__":
    unittest.main()
