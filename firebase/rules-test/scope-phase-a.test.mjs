// MNY-SCOPE-2 Phase A contract tests, against the real repository rules.
// Run inside firebase/rules-test with a local Firestore emulator on 127.0.0.1:8080:
//   node --test scope-phase-a.test.mjs
// Deliberately RED on the held candidate until the Phase A rules implementation is complete.
// No real users, data, Firebase project or deployment. Phase B must have its own strict cutover tests.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, serverTimestamp, writeBatch } from 'firebase/firestore';

let env;
const A = 'fam-a';
const B = 'fam-b';
const actor = 'alice';
const admin = 'other-admin';
const member = 'member';
const restricted = 'restricted';
const personal = (uid, id, collection = 'expenses') => `users/${uid}/${collection}/${id}`;
const family = (familyId, id, collection = 'expenses') => `families/${familyId}/${collection}/${id}`;
const business = { type: 'EXPENSE', title: 'Synthetic expense', amountInr: 100, isDeleted: false };
const lineage = '550e8400-e29b-41d4-a716-446655440000';
const otherLineage = '550e8400-e29b-41d4-a716-446655440001';
const scope = (uid, kind, familyId = '', revision = 0, lineageId = lineage) => ({
  scopeSchema: 1,
  scopeKind: kind,
  scopeFamilyId: familyId,
  scopeRevision: revision,
  scopeLineageId: lineageId,
  scopePersonalUid: uid,
});
const expense = (uid, kind, familyId = '', revision = 0, lineageId = lineage) => ({
  ...business, ...scope(uid, kind, familyId, revision, lineageId),
});
const dbAs = uid => env.authenticatedContext(uid).firestore();
const ref = (uid, path) => doc(dbAs(uid), path);
const seed = async (path, value) => env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), path), value));
const raw = async path => env.withSecurityRulesDisabled(async c => {
  const snap = await getDoc(doc(c.firestore(), path));
  return snap.exists() ? snap.data() : undefined;
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-familyhub',
    firestore: {
      rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    for (const f of [A, B]) {
      await setDoc(doc(db, `families/${f}`), { id: f, name: f, ownerUid: actor });
      await setDoc(doc(db, `families/${f}/members/${actor}`), { uid: actor, status: 'ACTIVE', role: 'OWNER' });
      await setDoc(doc(db, `families/${f}/members/${admin}`), { uid: admin, status: 'ACTIVE', isAdmin: true });
      await setDoc(doc(db, `families/${f}/members/${member}`), { uid: member, status: 'ACTIVE' });
      await setDoc(doc(db, `families/${f}/members/${restricted}`), {
        uid: restricted, status: 'ACTIVE', perms: { finance: 'none' },
      });
    }
    for (const uid of [actor, admin, member, restricted]) {
      await setDoc(doc(db, `users/${uid}`), { uid, familyIds: [A, B], activeFamilyId: B });
    }
    await setDoc(doc(db, 'users/solo'), { uid: 'solo', familyIds: [], activeFamilyId: '' });
  });
});

test('schema-1 personal create: finance-none cannot observe whether a chosen family ID exists', async () => {
  // An explicit new personal lineage is not a move. Family metadata must not influence allow/deny.
  await seed(family(B, 'collision'), expense(actor, 'family', B));
  await assertFails(getDoc(ref(restricted, family(B, 'collision'))));
  await assertSucceeds(setDoc(ref(restricted, personal(restricted, 'collision')),
    expense(restricted, 'personal', '', 0, otherLineage)));
  await assertSucceeds(setDoc(ref(restricted, personal(restricted, 'absent')),
    expense(restricted, 'personal')));
  assert.equal((await raw(family(B, 'collision'))).scopePersonalUid, actor);
  assert.equal((await raw(personal(restricted, 'collision'))).scopePersonalUid, restricted);
});

test('schema-1 solo owner creates own personal record; other account cannot write/read', async () => {
  const path = personal('solo', 'own');
  await assertSucceeds(setDoc(ref('solo', path), expense('solo', 'personal')));
  await assertFails(getDoc(ref(actor, path)));
  await assertFails(updateDoc(ref(admin, path), { title: 'other account' }));
});

test('schema-1 invalid personal creates cannot forge path, revision or transition metadata', async () => {
  const invalid = [
    { scopeKind: 'family', scopeFamilyId: B },
    { scopeFamilyId: B },
    { scopePersonalUid: admin },
    { scopeRevision: 1 },
    { scopeRevision: -1 },
    { scopeLineageId: '' },
    { scopeMoveId: 'fake' },
    { scopeMovedFromKind: 'family', scopeMovedFromFamilyId: A },
    { scopeMovedToKind: 'family', scopeMovedToFamilyId: B },
    { scopeMovedAt: serverTimestamp() },
    { _scopeReadUid: actor },
  ];
  for (const [i, patch] of invalid.entries()) {
    const path = personal(actor, 'invalid-' + i);
    await assertFails(setDoc(ref(actor, path), { ...expense(actor, 'personal'), ...patch }));
    assert.equal(await raw(path), undefined);
  }
});

test('schema-1 family create binds exact family path and current active membership', async () => {
  const path = family(B, 'valid');
  await assertSucceeds(setDoc(ref(actor, path), expense(actor, 'family', B)));
  await assertFails(setDoc(ref(actor, family(B, 'forged')), expense(actor, 'family', A)));
  await assertFails(setDoc(ref(restricted, family(B, 'forbidden')), expense(restricted, 'family', B)));
  await assertFails(setDoc(ref('stranger', family(B, 'forbidden2')), expense('stranger', 'family', B)));
});

test('same-path compatible legacy metadata edit preserves schema fields, new edit increases revision by one', async () => {
  const path = personal(actor, 'existing');
  await seed(path, expense(actor, 'personal', '', 2));
  const d = ref(actor, path);
  await assertSucceeds(setDoc(d, { title: 'Legacy merge' }, { merge: true }));
  assert.equal((await raw(path)).scopeRevision, 2);
  assert.equal((await raw(path)).scopePersonalUid, actor);
  await assertSucceeds(updateDoc(d, { title: 'Schema-aware edit', scopeRevision: 3 }));
  assert.equal((await raw(path)).scopeRevision, 3);
  await assertFails(updateDoc(d, { title: 'Revision jumped', scopeRevision: 5 }));
  await assertFails(updateDoc(d, { title: 'Revision went backwards', scopeRevision: 2 }));
  assert.equal((await raw(path)).title, 'Schema-aware edit');
});

test('schema-1 same-path edits cannot replace provenance or introduce transient metadata', async () => {
  const path = personal(actor, 'immutable');
  const original = expense(actor, 'personal', '', 4);
  await seed(path, original);
  const d = ref(actor, path);
  for (const patch of [
    { scopeSchema: deleteField() }, { scopeKind: 'family' }, { scopeFamilyId: B },
    { scopeLineageId: otherLineage }, { scopePersonalUid: admin }, { scopeRevision: deleteField() },
    { scopeMoveId: 'forged' }, { scopeMovedFromKind: 'family' }, { _scopeReadFingerprint: 'forged' },
  ]) {
    await assertFails(updateDoc(d, { title: 'Unauthorized change', ...patch }));
    assert.deepEqual(await raw(path), original);
  }
  await assertFails(setDoc(d, business)); // full overwrite drops provenance
  assert.deepEqual(await raw(path), original);
});

test('Phase A keeps ordinary markerless Build 368 new personal creation available without family permission', async () => {
  // Compatibility deliberately retains schema-0 creation. This is NOT evidence that stale markerless moves are closed.
  await seed(family(B, 'legacy-collision'), business);
  for (const id of ['legacy-collision', 'legacy-absent']) {
    await assertSucceeds(setDoc(ref(restricted, personal(restricted, id)), business));
    assert.equal((await raw(personal(restricted, id))).scopeSchema, undefined);
  }
});

test('schema-1 old-client destination-first family A to personal fails after active family changes to B', async () => {
  const src = family(A, 'stale');
  const dst = personal(actor, 'stale');
  const original = expense(actor, 'family', A, 2);
  await seed(src, original);
  // Build 368 copies unknown fields unchanged, then would delete or tombstone the old record.
  await assertFails(setDoc(ref(actor, dst), original));
  await assertFails(deleteDoc(ref(actor, src)));
  assert.deepEqual(await raw(src), original);
  assert.equal(await raw(dst), undefined);
});

test('one-sided schema-1 move destination, source tombstone and forged event cannot commit independently', async () => {
  const id = 'one-sided';
  const src = personal(actor, id), dst = family(B, id);
  const original = expense(actor, 'personal', '', 2);
  const moveId = 'a'.repeat(64);
  await seed(src, original);
  await assertFails(setDoc(ref(actor, dst), {
    ...expense(actor, 'family', B, 3), scopeMoveId: moveId, scopeMovedFromKind: 'personal',
    scopeMovedFromFamilyId: '', scopeMovedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(ref(actor, src), {
    isDeleted: true, scopeRevision: 3, scopeMoveId: moveId,
    scopeMovedToKind: 'family', scopeMovedToFamilyId: B, scopeMovedAt: serverTimestamp(),
  }));
  // Exact event schema will be fixed with the runtime transaction. An independently forged event must fail.
  const eventPath = `users/${actor}/scopeMoveEvents/${moveId}`;
  await assertFails(setDoc(ref(actor, eventPath), { scopeMoveId: moveId, scopePersonalUid: actor }));
  assert.deepEqual(await raw(src), original);
  assert.equal(await raw(dst), undefined);
  assert.equal(await raw(eventPath), undefined);
});

test('old schema-1 Money item destination-first copy is denied and source stays unchanged', async () => {
  const id = 'account';
  const src = personal(actor, id, 'items'), dst = family(B, id, 'items');
  const original = { type: 'account', title: 'Synthetic bank', ...scope(actor, 'personal') };
  await seed(src, original);
  await assertFails(setDoc(ref(actor, dst), original));
  assert.deepEqual(await raw(src), original);
  assert.equal(await raw(dst), undefined);
});

test('move tombstone cannot be overwritten, edited, restored without reciprocal operation, or purged', async () => {
  const path = personal(actor, 'tombstone');
  const original = {
    ...expense(actor, 'personal', '', 4), isDeleted: true, scopeMoveId: 'b'.repeat(64),
    scopeMovedToKind: 'family', scopeMovedToFamilyId: B, scopeMovedAt: new Date(0),
  };
  await seed(path, original);
  // Keep the emulator's canonical Timestamp value for comparisons.
  const before = await raw(path);
  const d = ref(actor, path);
  await assertFails(setDoc(d, expense(actor, 'personal', '', 0, otherLineage)));
  await assertFails(updateDoc(d, { title: 'Change tombstone' }));
  await assertFails(updateDoc(d, { isDeleted: false }));
  await assertFails(deleteDoc(d));
  assert.deepEqual(await raw(path), before);
});

test('active family required on schema-aware create and revision increment, legacy same-path merge remains compatible', async () => {
  const oldPath = family(A, 'inactive');
  const activePath = family(B, 'active');
  await seed(oldPath, expense(actor, 'family', A, 2));
  await assertFails(setDoc(ref(actor, family(A, 'new')), expense(actor, 'family', A)));
  await assertFails(updateDoc(ref(actor, oldPath), { title: 'New inactive edit', scopeRevision: 3 }));
  await assertSucceeds(updateDoc(ref(actor, oldPath), { title: 'Old same-path edit' }));
  assert.equal((await raw(oldPath)).scopeRevision, 2);
  await assertSucceeds(setDoc(ref(actor, activePath), expense(actor, 'family', B)));
  await assertSucceeds(updateDoc(ref(actor, activePath), { title: 'Active edit', scopeRevision: 1 }));
});

test('ordinary existing legacy document can acquire provenance exactly once at revision zero', async () => {
  const path = personal(actor, 'legacy-upgrade');
  await seed(path, business);
  const d = ref(actor, path);
  await assertFails(updateDoc(d, { ...scope(actor, 'personal', '', 1), title: 'wrong revision' }));
  await assertFails(updateDoc(d, { ...scope(admin, 'personal'), title: 'wrong owner' }));
  await assertSucceeds(updateDoc(d, { ...scope(actor, 'personal'), title: 'upgraded' }));
  assert.equal((await raw(path)).scopeRevision, 0);
  await assertSucceeds(updateDoc(d, { title: 'edited', scopeRevision: 1 }));
  await assertFails(updateDoc(d, { scopeLineageId: otherLineage }));
  await assertFails(deleteDoc(d));
});

test('schema-1 Money item create and ordinary update do not authorize a type or path rewrite', async () => {
  const path = personal(actor, 'item-edit', 'items');
  const d = ref(actor, path);
  await assertSucceeds(setDoc(d, { type: 'account', title: 'Synthetic account', ...scope(actor, 'personal') }));
  await assertSucceeds(updateDoc(d, { title: 'Updated', scopeRevision: 1 }));
  await assertFails(updateDoc(d, { type: 'note', scopeRevision: 2 }));
  await assertFails(updateDoc(d, { scopeKind: 'family', scopeFamilyId: B, scopeRevision: 2 }));
  await assertFails(updateDoc(d, { scopeMoveId: 'f'.repeat(64), scopeRevision: 2 }));
  assert.equal((await raw(path)).title, 'Updated');
  assert.equal((await raw(path)).scopeRevision, 1);
});

const deletedAt = 1700000000000;
const softDelete = (uid, revision) => ({ isDeleted: true, deletedAt, deletedByUid: uid, scopeRevision: revision });
const restore = revision => ({
  isDeleted: false, deletedAt: deleteField(), deletedByUid: deleteField(), scopeRevision: revision,
});

test('ordinary schema-1 personal and current-family expense lifecycle preserves exact payload and increments revision', async () => {
  for (const [path, uid, original] of [
    [personal('solo', 'ordinary-lifecycle'), 'solo', {
      ...expense('solo', 'personal', '', 2), accountId: '', account: 'None', cardId: '', card: 'None',
      toAccountId: '', toAccount: 'None',
    }],
    [family(B, 'ordinary-lifecycle'), member, { ...expense(actor, 'family', B, 2), type: 'INCOME' }],
  ]) {
    await seed(path, original);
    const d = ref(uid, path);
    await assertSucceeds(updateDoc(d, softDelete(uid, 3)));
    assert.deepEqual(await raw(path), { ...original, ...softDelete(uid, 3) });
    await assertSucceeds(updateDoc(d, restore(4)));
    assert.deepEqual(await raw(path), { ...original, scopeRevision: 4 });
    await assertFails(deleteDoc(d)); // hard deletion stays held, even after restore
  }
});

test('schema-1 lifecycle requires exact revision, actor, marker shape and no business or provenance patch', async () => {
  const path = personal(actor, 'ordinary-lifecycle-forgery');
  const original = expense(actor, 'personal', '', 2);
  await seed(path, original);
  const d = ref(actor, path);
  const deletion = softDelete(actor, 3);
  for (const patch of [
    { isDeleted: true }, softDelete(actor, 2), softDelete(actor, 4),
    { ...deletion, deletedAt: 0 }, { ...deletion, deletedAt: '1700000000000' },
    { ...deletion, deletedAt: 0.25 }, { ...deletion, deletedAt: deleteField() },
    { ...deletion, deletedByUid: admin }, { ...deletion, deletedByUid: deleteField() },
    { ...deletion, amountInr: 10 }, { ...deletion, title: 'Other payload' },
    { ...deletion, scopePersonalUid: admin }, { ...deletion, scopeLineageId: otherLineage },
    { ...deletion, movedToPrivate: true }, { ...deletion, scopeMoveId: 'a'.repeat(64) },
    { ...deletion, _scopeReadUid: actor },
  ]) {
    await assertFails(updateDoc(d, patch));
    assert.deepEqual(await raw(path), original);
  }
  await assertFails(updateDoc(ref(admin, path), deletion));
  await assertSucceeds(updateDoc(d, deletion));
  const removed = { ...original, ...deletion };
  for (const patch of [
    restore(3), restore(5), { isDeleted: false, scopeRevision: 4 },
    { ...restore(4), deletedAt: null, deletedByUid: null }, { ...restore(4), deletedByUid: actor },
    { ...restore(4), title: 'Different on restore' }, { ...restore(4), scopeLineageId: otherLineage },
    { ...restore(4), movedToPrivate: true }, { ...restore(4), scopeMovedToKind: 'family' },
    { title: 'Edit deleted payload', scopeRevision: 4 }, softDelete(actor, 4),
  ]) {
    await assertFails(updateDoc(d, patch));
    assert.deepEqual(await raw(path), removed);
  }
  await assertFails(deleteDoc(d));
  await assertSucceeds(updateDoc(d, restore(4)));
  assert.deepEqual(await raw(path), { ...original, scopeRevision: 4 });
});

test('schema-1 ordinary lifecycle rejects both deletion and restoration of linked, malformed or non-ordinary rows', async () => {
  const protectedShapes = [
    { type: 'EMI' }, { type: 'TRANSFER' }, { refundOf: 'purchase' }, { refundAmount: 1 },
    { refundCreditId: 'credit' }, { refundAppliedPaise: 0 }, { isRefund: true },
    { pendingLoanCredit: true }, { pendingLoanCredit: 'false' }, { excessPaise: '0' },
    { importedRenewal: true }, { importedRenewal: 'false' }, { mergedInto: 'debit' },
    { loanId: 'loan' }, { loanEvent: 'PREPAY' }, { loanLinkSourceId: 'debit' },
    { loanLinkUndo: {} }, { loanLinkMergedUndo: {} }, { emiLinkUndo: {} },
    { emiMergedOriginals: {} }, { emiLinkedAt: 0 }, { principalPaise: 0 },
    { interestPaise: 0 }, { feePaise: 0 }, { unallocatedPaise: 0 },
    { reversed: true }, { reversed: 'false' }, { reversedAtMillis: 1 },
    { statusBeforeReversal: 'POSTED' }, { subscriptionId: 'sub' }, { dueKey: 'due' },
    { dueKind: 'loan' }, { dueDateMillis: 1 }, { installmentNo: 1 },
    { accountId: 'account' }, { cardId: 'card' }, { account: 'Bank' }, { card: 'Bank' },
    { accountId: 'None' }, { cardId: 'None' },
    { toAccountId: 'account' }, { toAccount: 'Bank' }, { statementReferenceKey: 'statement' },
    { sourceKey: 'source' }, { transactionId: 'related' }, { operationId: 'operation' },
    { duplicateOf: 'duplicate' }, { refNo: 'ref' }, { statementSettlementCorrected: true },
    { paidByUid: 'payer' }, { splitMode: 'equal' }, { splitSharesPaise: {} },
    { foreignCurrency: 'USD' }, { foreignAmount: 1 }, { fxRate: 80 }, { fxRateDateMillis: 1 },
    { fxRateSource: 'source' }, { fxFeeInr: 1 }, { fxRefRate: 80 }, { fxRefRateDateMillis: 1 },
    { fxRefSource: 'source' }, { rupeeAmountMissing: true }, { rupeeAmountConfirmed: true },
    { sourceReviewRequired: true },
    { settled: true }, { skipped: true }, { notExpense: true }, { movedToPrivate: true },
    { scopeMoveId: 'a'.repeat(64) },
  ];
  for (const [i, patch] of protectedShapes.entries()) {
    const p = personal(actor, 'ordinary-lifecycle-protected-' + i);
    const original = { ...expense(actor, 'personal', '', 2), ...patch };
    await seed(p, original);
    await assertFails(updateDoc(ref(actor, p), softDelete(actor, 3)));
    assert.deepEqual(await raw(p), original);
    const removed = { ...original, ...softDelete(actor, 3) };
    await seed(p, removed);
    await assertFails(updateDoc(ref(actor, p), restore(4)));
    assert.deepEqual(await raw(p), removed);
  }
});

test('malformed deletion markers and schema-1 Money item lifecycle stay held', async () => {
  for (const [i, patch] of [
    { isDeleted: true }, { ...softDelete(actor, 3), deletedAt: null },
    { ...softDelete(actor, 3), deletedByUid: '' }, { ...softDelete(actor, 3), deletedByUid: 'not/a/uid' },
  ].entries()) {
    const path = personal(actor, 'bad-delete-marker-' + i);
    const original = { ...expense(actor, 'personal', '', 3), ...patch };
    await seed(path, original);
    await assertFails(updateDoc(ref(actor, path), restore(4)));
    assert.deepEqual(await raw(path), original);
  }
  for (const [path, uid, original] of [
    [personal(actor, 'ordinary-item', 'items'), actor, { type: 'account', title: 'Synthetic account', ...scope(actor, 'personal', '', 2) }],
    [family(B, 'ordinary-item', 'items'), member, { type: 'subscription', title: 'Synthetic subscription', ...scope(actor, 'family', B, 2) }],
  ]) {
    await seed(path, original);
    await assertFails(updateDoc(ref(uid, path), softDelete(uid, 3)));
    assert.deepEqual(await raw(path), original);
    const removed = { ...original, ...softDelete(uid, 3) };
    await seed(path, removed);
    await assertFails(updateDoc(ref(uid, path), restore(4)));
    await assertFails(deleteDoc(ref(uid, path)));
    assert.deepEqual(await raw(path), removed);
  }
});

test('family lifecycle requires active path and Finance Edit in both directions, including profile-switch batch', async () => {
  const active = family(B, 'lifecycle-auth-active');
  const inactive = family(A, 'lifecycle-auth-inactive');
  const current = expense(actor, 'family', B, 2);
  const stale = expense(actor, 'family', A, 2);
  await seed(active, current);
  await seed(inactive, stale);
  const viewOnly = 'view-only';
  await seed(`families/${B}/members/${viewOnly}`, { uid: viewOnly, status: 'ACTIVE', perms: { finance: 'view' } });
  await seed(`users/${viewOnly}`, { uid: viewOnly, familyIds: [A, B], activeFamilyId: B });
  for (const uid of [viewOnly, restricted, 'stranger']) {
    await assertFails(updateDoc(ref(uid, active), softDelete(uid, 3)));
  }
  await assertFails(updateDoc(ref(member, inactive), softDelete(member, 3)));
  const db = dbAs(member);
  const batch = writeBatch(db);
  batch.update(doc(db, `users/${member}`), { activeFamilyId: A });
  batch.update(doc(db, active), softDelete(member, 3));
  await assertFails(batch.commit());
  assert.equal((await raw(`users/${member}`)).activeFamilyId, B);
  assert.deepEqual(await raw(active), current);
  assert.deepEqual(await raw(inactive), stale);
  await seed(active, { ...current, ...softDelete(actor, 3) });
  await seed(inactive, { ...stale, ...softDelete(actor, 3) });
  for (const uid of [viewOnly, restricted, 'stranger']) {
    await assertFails(updateDoc(ref(uid, active), restore(4)));
  }
  await assertFails(updateDoc(ref(member, inactive), restore(4)));
  await assertSucceeds(updateDoc(ref(member, active), restore(4)));
  assert.deepEqual(await raw(active), { ...current, scopeRevision: 4 });
});

test('ordinary schema-1 restore retains visible collision safety without a Finance-none chosen-ID oracle', async () => {
  await seed(family(B, 'lifecycle-collision'), expense(actor, 'family', B));
  // Both hidden-family existence cases must have the same outcome for restricted member.
  for (const id of ['lifecycle-collision', 'lifecycle-no-collision']) {
    const path = personal(restricted, id);
    const original = expense(restricted, 'personal', '', 2);
    await seed(path, { ...original, ...softDelete(restricted, 3) });
    await assertSucceeds(updateDoc(ref(restricted, path), restore(4)));
    assert.deepEqual(await raw(path), { ...original, scopeRevision: 4 });
  }
  // The owner can read the active family opposite record; collision stays held for review.
  const own = personal(actor, 'lifecycle-collision');
  const removed = { ...expense(actor, 'personal', '', 2), ...softDelete(actor, 3) };
  await seed(own, removed);
  await assertFails(updateDoc(ref(actor, own), restore(4)));
  assert.deepEqual(await raw(own), removed);
  // Family restoration may inspect the requester's own readable personal counterpart.
  const opposite = family(B, 'lifecycle-family-collision');
  await seed(opposite, { ...expense(actor, 'family', B, 2), ...softDelete(actor, 3) });
  await seed(personal(member, 'lifecycle-family-collision'), expense(member, 'personal'));
  await assertFails(updateDoc(ref(member, opposite), restore(4)));
  assert.equal((await raw(opposite)).isDeleted, true);
});

test('ordinary schema-1 deletion is never proof of a move for a readable markerless opposite record', async () => {
  for (const [src, dst, sourceData] of [
    [personal(actor, 'personal-deleted-copy'), family(B, 'personal-deleted-copy'), expense(actor, 'personal', '', 2)],
    [family(B, 'family-deleted-copy'), personal(actor, 'family-deleted-copy'), expense(actor, 'family', B, 2)],
  ]) {
    await seed(src, sourceData);
    const db = dbAs(actor);
    const batch = writeBatch(db);
    batch.update(doc(db, src), softDelete(actor, 3));
    batch.set(doc(db, dst), business); // markerless destination does not inherit provenance
    await assertFails(batch.commit());
    assert.deepEqual(await raw(src), sourceData);
    assert.equal(await raw(dst), undefined);
    await assertSucceeds(updateDoc(ref(actor, src), softDelete(actor, 3)));
    await assertFails(setDoc(ref(actor, dst), business));
    assert.equal(await raw(dst), undefined);
    const legacyRemoved = { ...business, isDeleted: true, deletedAt, deletedByUid: actor };
    await seed(dst, legacyRemoved);
    await assertFails(updateDoc(ref(actor, dst), {
      isDeleted: false, deletedAt: deleteField(), deletedByUid: deleteField(),
    }));
    assert.deepEqual(await raw(dst), legacyRemoved);
    assert.deepEqual(await raw(src), { ...sourceData, ...softDelete(actor, 3) });
  }
});

test('Phase A schema-0 opposite deleted compatibility remains, and inaccessible-family case stays no-oracle', async () => {
  for (const [src, dst] of [
    [personal(actor, 'legacy-personal-delete'), family(B, 'legacy-personal-delete')],
    [family(B, 'legacy-family-delete'), personal(actor, 'legacy-family-delete')],
  ]) {
    await seed(src, { ...business, isDeleted: true });
    await assertSucceeds(setDoc(ref(actor, dst), business));
    assert.deepEqual(await raw(dst), business);
  }
  // Unknown hidden-family source identity cannot be used to produce an oracle.
  // This is a residual legacy markerless ambiguity, not Phase-B closure.
  const hidden = family(B, 'hidden-deleted-schema-one');
  await seed(hidden, { ...expense(actor, 'family', B, 2), ...softDelete(actor, 3) });
  await assertFails(getDoc(ref(restricted, hidden)));
  for (const id of ['hidden-deleted-schema-one', 'hidden-absent']) {
    await assertSucceeds(setDoc(ref(restricted, personal(restricted, id)), business));
  }
});

test('legacy EMI reversal normalization retains exact prior status and timestamp; linked or malformed rows stay blocked', async () => {
  for (const [kind, parent] of [['personal', actor], ['family', B]]) {
    for (const [index, prior] of [undefined, null, '', 'POSTED'].entries()) {
      const path = kind === 'personal' ? personal(parent, 'repair-' + index) : family(parent, 'repair-' + index);
      const original = { type: 'EMI', loanEvent: 'PREPAY', amountInr: 100, principalPaise: 10000,
        reversed: true, reversedAtMillis: 12345, ...(prior === undefined ? {} : { status: prior }) };
      await seed(path, original);
      const d = ref(actor, path);
      await assertFails(updateDoc(d, { status: 'VOID', statusBeforeReversal: 'OTHER' }));
      await assertFails(updateDoc(d, { status: 'VOID', statusBeforeReversal: prior ?? null, reversedAtMillis: 5 }));
      await assertSucceeds(updateDoc(d, { status: 'VOID', statusBeforeReversal: prior ?? null }));
      assert.deepEqual(await raw(path), { ...original, status: 'VOID', statusBeforeReversal: prior ?? null });
      await seed(path, original);
      await assertFails(updateDoc(d, { reversed: false, reversedAtMillis: 45678 }));
      await assertFails(updateDoc(d, { reversed: false, reversedAtMillis: null, amountInr: 10 }));
      await assertFails(updateDoc(d, { reversed: false, reversedAtMillis: null, status: 'VOID' }));
      await assertSucceeds(updateDoc(d, { reversed: false, reversedAtMillis: null }));
      assert.deepEqual(await raw(path), { ...original, reversed: false, reversedAtMillis: null });
    }
    for (const [i, patch] of [{ excessPaise: 1 }, { excessPaise: '0' }, { pendingLoanCredit: true },
      { loanLinkUndo: {} }, { refundCreditId: 'credit' }, { isPaid: false }, { statusBeforeReversal: 'POSTED' }, { status: 'OTHER' }, { isDeleted: true }].entries()) {
      const path = kind === 'personal' ? personal(parent, 'blocked-' + i) : family(parent, 'blocked-' + i);
      const original = { type: 'EMI', loanEvent: 'FORECLOSE', amountInr: 100, principalPaise: 10000,
        reversed: true, reversedAtMillis: 12345, status: 'POSTED', ...patch };
      await seed(path, original);
      await assertFails(updateDoc(ref(actor, path), { status: 'VOID', statusBeforeReversal: 'POSTED' }));
      await assertFails(updateDoc(ref(actor, path), { reversed: false, reversedAtMillis: null }));
      assert.deepEqual(await raw(path), original);
    }
  }
});

test('malformed lender markers cannot be introduced through either schema generation', async () => {
  for (const schema of [false, true]) {
    const base = schema ? expense(actor, 'personal') : business;
    for (const [i, patch] of [{ excessPaise: '0' }, { excessPaise: 1 }, { pendingLoanCredit: 'false' },
      { pendingLoanCredit: true }, { pendingLoanCredit: 0 }].entries()) {
      const p = personal(actor, `unsupported-${schema}-${i}`);
      await assertFails(setDoc(ref(actor, p), { ...base, ...patch }));
      assert.equal(await raw(p), undefined);
      await seed(p, base);
      await assertFails(updateDoc(ref(actor, p), patch));
      assert.deepEqual(await raw(p), base);
    }
  }
});
