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

// Isolated reciprocal move rules slice. The actual emulator (not a mock) is required
// for the positive transition, access-call limits and scalar type preservation.
// The bounded moved-live edit/lifecycle path now preserves the prior event.
function firstMove(uid, familyId, id, from, old, moveId = 'c'.repeat(64)) {
  const to = from === 'personal' ? 'family' : 'personal';
  const sourcePath = from === 'personal' ? personal(uid, id) : family(familyId, id);
  const destinationPath = to === 'personal' ? personal(uid, id) : family(familyId, id);
  const beforeRevision = old.scopeRevision ?? null;
  const afterRevision = beforeRevision == null ? 0 : beforeRevision + 1;
  const lineageId = old.scopeLineageId ?? lineage;
  const tombstone = {
    ...old, ...scope(uid, from, from === 'family' ? familyId : '', afterRevision, lineageId),
    isDeleted: true, scopeMoveId: moveId, scopeMovedToKind: to,
    scopeMovedToFamilyId: to === 'family' ? familyId : '', scopeMovedAt: serverTimestamp(),
  };
  const destination = {
    ...old, ...scope(uid, to, to === 'family' ? familyId : '', afterRevision, lineageId),
    isDeleted: false, scopeMoveId: moveId, scopeMovedFromKind: from,
    scopeMovedFromFamilyId: from === 'family' ? familyId : '', scopeMovedAt: serverTimestamp(),
  };
  const event = {
    scopeMoveId: moveId, scopeSchema: 1, scopeLineageId: lineageId, scopePersonalUid: uid,
    sourcePath, destinationPath, sourceKind: from, destinationKind: to, familyId, documentId: id,
    beforeRevision, afterRevision, actorUid: uid, scopeMovedAt: serverTimestamp(),
  };
  return { uid, sourcePath, destinationPath, eventPath: personal(uid, moveId, 'scopeMoveEvents'),
    tombstone, destination, event };
}
// Build a reverse from the live copy; never retain either leg's old direction
// markers. Scope/revision and the new move event are exactly those of a new leg.
function reverseMove(uid, familyId, id, from, live, moveId = 'e'.repeat(64)) {
  const payload = { ...live };
  for (const key of ['scopeMoveId','scopeMovedAt','scopeMovedFromKind','scopeMovedFromFamilyId',
    'scopeMovedToKind','scopeMovedToFamilyId']) delete payload[key];
  return firstMove(uid,familyId,id,from,payload,moveId);
}
function moveBatch(m, parts = [true, true, true], extra = () => {}) {
  const db = dbAs(m.uid);
  const batch = writeBatch(db);
  if (parts[0]) batch.set(doc(db, m.sourcePath), m.tombstone);
  if (parts[1]) batch.set(doc(db, m.destinationPath), m.destination);
  if (parts[2]) batch.set(doc(db, m.eventPath), m.event);
  extra(batch, db);
  return batch.commit();
}
async function deniedMove(m, old, expectedDestination = undefined, expectedEvent = undefined, parts, extra) {
  await assertFails(moveBatch(m, parts, extra));
  assert.deepEqual(await raw(m.sourcePath), old);
  assert.deepEqual(await raw(m.destinationPath), expectedDestination);
  assert.deepEqual(await raw(m.eventPath), expectedEvent);
}

test('first reciprocal moves in both directions upgrade legacy or advance schema1, with private immutable event', async () => {
  let i = 0;
  for (const uid of [actor, admin]) {
    for (const kind of ['personal','family']) {
      for (const modern of [false,true]) {
        // Different IDs and event IDs prove each operation independently.
        const moveId = (++i).toString(16).padStart(64,'0');
        const form = { ...business, type: i % 2 ? 'EXPENSE' : 'INCOME', amountInr: 100.25,
          accountId: '', account: 'None', cardId: '', card: 'None', toAccountId: '', toAccount: 'None',
          dateMillis: 1700000000000, createdAt: 1700000000000, isPaid: true, notes: 'preserve', familyId: B,
          memberUid:uid, memberName:'Self attribution',
        };
        const original = modern ? { ...form, ...scope(uid, kind, kind === 'family' ? B : '', 4) } : form;
        const m = firstMove(uid, B, 'first-' + i, kind, original, moveId);
        await seed(m.sourcePath, original);
        await assertSucceeds(moveBatch(m));
        const tombstone = await raw(m.sourcePath);
        const destination = await raw(m.destinationPath);
        const event = await raw(m.eventPath);
        assert.deepEqual(tombstone, { ...m.tombstone, scopeMovedAt: tombstone.scopeMovedAt });
        assert.deepEqual(destination, { ...m.destination, scopeMovedAt: tombstone.scopeMovedAt });
        assert.deepEqual(event, { ...m.event, scopeMovedAt: tombstone.scopeMovedAt });
        assert.equal(event.beforeRevision, modern ? 4 : null);
        assert.equal(event.afterRevision, modern ? 5 : 0);
        await assertSucceeds(getDoc(ref(uid, m.eventPath)));
        await assertFails(getDoc(ref(uid === actor ? admin : actor, m.eventPath)));
        await assertFails(updateDoc(ref(uid,m.eventPath), { actorUid: member }));
        await assertFails(deleteDoc(ref(uid,m.eventPath)));
        await assertFails(deleteDoc(ref(uid,m.sourcePath)));
        // A stale markerless writer cannot edit or delete a moved-live copy.
        await assertFails(updateDoc(ref(uid,m.destinationPath), { title: 'Edited', scopeRevision: event.afterRevision }));
        await assertFails(updateDoc(ref(uid,m.destinationPath), softDelete(uid,event.afterRevision)));
      }
    }
  }
});

test('exact event alone or any missing companion fails; no first-move partial writes', async () => {
  const original = expense(actor, 'personal', '', 5);
  const m = firstMove(actor, B, 'missing-companion', 'personal', original);
  await seed(m.sourcePath, original);
  for (const parts of [[true,false,false],[false,true,false],[false,false,true],
    [true,true,false],[true,false,true],[false,true,true]]) {
    await deniedMove(m, original, undefined, undefined, parts);
  }
});

test('first-move event and reciprocal metadata/path/payload forgery fail atomically', async () => {
  const original = { ...expense(actor, 'personal', '', 5), notes: 'unchanged', amountInr: 10.75 };
  const base = firstMove(actor, B, 'forged-first', 'personal', original);
  await seed(base.sourcePath, original);
  const eventPatches = [
    { scopeSchema: 0 }, { scopePersonalUid: admin }, { actorUid: admin }, { scopeLineageId: otherLineage },
    { scopeMoveId: 'd'.repeat(64) }, { scopeMoveId: 'bogus' }, { beforeRevision: null },
    { beforeRevision: 3 }, { afterRevision: 5 }, { afterRevision: 7 },
    { sourcePath: family(B,'forged-first') }, { destinationPath: family(A,'forged-first') },
    { sourceKind: 'family' }, { familyId: 'bad/id' }, { documentId: 'wrong-id' }, { documentId: 'bad/id' },
    { scopeMovedAt: new Date(0) }, { amountInr: 10.75 },
  ];
  for (const patch of eventPatches) {
    await deniedMove({ ...base, event: { ...base.event, ...patch } }, original);
  }
  await deniedMove({ ...base, eventPath: personal(actor,'d'.repeat(64),'scopeMoveEvents') }, original);
  const sourcePatches = [
    { isDeleted: false }, { scopeRevision: 5 }, { scopeLineageId: otherLineage }, { scopePersonalUid: admin },
    { scopeMovedToFamilyId: A }, { scopeMovedToKind: 'personal' }, { scopeMovedFromKind: 'family' },
    { scopeMovedAt: new Date(0) }, { deletedAt }, { movedToPrivate: true }, { amountInr: 11.75 },
    { notes: null }, { _scopeReadUid: actor },
  ];
  const destPatches = [
    { isDeleted: true }, { scopeRevision: 7 }, { scopeKind: 'personal' }, { scopePersonalUid: admin },
    { scopeMovedFromFamilyId: A }, { scopeMovedFromKind: 'family' }, { scopeMovedToKind: 'personal' },
    { scopeMoveId: 'd'.repeat(64) }, { scopeMovedAt: new Date(0) }, { amountInr: 10 },
    { notes: 'changed' }, { familyId:B }, { memberUid:actor }, { memberName:'new attribution' },
    { unknownRelationship: 'hidden' }, { _scopeReadFingerprint: 'fake' },
  ];
  for (const patch of sourcePatches) await deniedMove({ ...base, tombstone: { ...base.tombstone, ...patch } }, original);
  for (const patch of destPatches) await deniedMove({ ...base, destination: { ...base.destination, ...patch } }, original);
});

test('first move cannot overwrite existing destination (live or deleted) or reuse an event ID', async () => {
  const original = expense(actor, 'personal', '', 2);
  const m = firstMove(actor, B, 'occupied', 'personal', original);
  await seed(m.sourcePath, original);
  for (const d of [expense(actor,'family',B,1), { ...expense(actor,'family',B,3), ...softDelete(actor,4) }]) {
    await seed(m.destinationPath,d);
    await deniedMove(m, original, d);
  }
  const clean = firstMove(actor, B, 'event-reuse', 'personal', original);
  await seed(clean.sourcePath,original);
  const existingEvent = { ...clean.event, scopeMovedAt: new Date(0) };
  await seed(clean.eventPath, existingEvent);
  await deniedMove(clean, original, undefined, await raw(clean.eventPath));
});

async function movedPair(id, from = 'personal', uid = actor, modern = true,
  firstId = 'd'.repeat(64), reverseId = 'e'.repeat(64)) {
  const payload = { ...business, amountInr: 100.25, notes: null, type: 'INCOME', familyId: B,
    memberUid: uid, memberName:'Self attribution', dateMillis:1700000000000 };
  const original = modern ? { ...payload, ...scope(uid, from, from === 'family' ? B : '', 4) } : payload;
  const forward = firstMove(uid, B, id, from, original, firstId);
  await seed(forward.sourcePath, original);
  await assertSucceeds(moveBatch(forward));
  const gone = await raw(forward.sourcePath);
  const live = await raw(forward.destinationPath);
  const prior = await raw(forward.eventPath);
  const reverse = reverseMove(uid,B,id,forward.event.destinationKind,live,reverseId);
  return { forward, reverse, live, gone, prior };
}

test('reciprocal round trips reuse only paired tombstones and preserve every immutable event', async () => {
  let n = 0;
  // Independently exercise both original directions and legacy/schema-1 first
  // moves; owner/admin path authority is unchanged throughout the trip.
  for (const [from,uid,modern] of [['personal',actor,true],['family',actor,false],
    ['personal',admin,false],['family',admin,true]]) {
    // Unique synthetic events across fixtures; no prior event is removed.
    const id = 'roundtrip-' + (++n);
    const hexId = leg => (n*10+leg).toString(16).padStart(64,'0');
    const { forward, reverse, live, gone, prior } = await movedPair(id,from,uid,modern,hexId(1),hexId(2));
    await assertSucceeds(moveBatch(reverse));
    const reversedGone = await raw(reverse.sourcePath);
    const reversedLive = await raw(reverse.destinationPath);
    const secondEvent = await raw(reverse.eventPath);
    assert.deepEqual(reversedGone, { ...reverse.tombstone, scopeMovedAt: reversedGone.scopeMovedAt });
    assert.deepEqual(reversedLive, { ...reverse.destination, scopeMovedAt: reversedGone.scopeMovedAt });
    assert.deepEqual(secondEvent, { ...reverse.event, scopeMovedAt: reversedGone.scopeMovedAt });
    assert.equal(secondEvent.beforeRevision, live.scopeRevision);
    assert.equal(secondEvent.afterRevision, live.scopeRevision + 1);
    assert.equal(reversedLive.scopeLineageId, gone.scopeLineageId);
    assert.deepEqual(await raw(forward.eventPath), prior);
    // Exact replay is not a second write, event overwrite or stale reversal.
    await deniedMove(reverse,reversedGone,reversedLive,secondEvent);
    await assertFails(updateDoc(ref(uid,reverse.destinationPath), { title:'Stale edit',scopeRevision: secondEvent.afterRevision }));
    await assertFails(deleteDoc(ref(uid,reverse.sourcePath)));
    const next = reverseMove(uid,B,id,from,reversedLive,hexId(3));
    await assertSucceeds(moveBatch(next));
    assert.equal((await raw(next.destinationPath)).scopeRevision,secondEvent.afterRevision+1);
    assert.deepEqual(await raw(forward.eventPath),prior);
    assert.deepEqual(await raw(reverse.eventPath),secondEvent);
    await assertFails(deleteDoc(ref(uid,forward.eventPath)));
    await assertFails(updateDoc(ref(uid,reverse.eventPath), { actorUid:member }));
  }
});

test('reverse rejects missing companions, stale replay and moved-to/moved-from role confusion', async () => {
  const { forward, reverse, live, gone, prior } = await movedPair('reverse-partials');
  for (const parts of [[true,false,false],[false,true,false],[false,false,true],
    [true,true,false],[true,false,true],[false,true,true]]) {
    await deniedMove(reverse,live,gone,undefined,parts);
  }
  // Old client's destination-first set/full overwrite and hard deletion stay denied.
  await assertFails(setDoc(ref(actor,reverse.destinationPath),live));
  await assertFails(setDoc(ref(actor,reverse.destinationPath),business));
  await assertFails(deleteDoc(ref(actor,reverse.sourcePath)));
  await assertFails(updateDoc(ref(actor,reverse.destinationPath), { isDeleted:false }));
  // A same-side source/destination role cannot be swapped in the document writes.
  await deniedMove({ ...reverse, tombstone:reverse.destination,destination:reverse.tombstone },live,gone);
  await deniedMove({ ...reverse, tombstone:{...reverse.tombstone,scopeMovedFromKind:'personal'} },live,gone);
  await deniedMove({ ...reverse, destination:{...reverse.destination,scopeMovedToKind:'family'} },live,gone);
  assert.deepEqual(await raw(forward.eventPath),prior);
});

test('reverse requires the existing exact immutable previous event, not a supplied or repaired event', async () => {
  const { forward, reverse, live, gone, prior } = await movedPair('reverse-prior');
  await env.withSecurityRulesDisabled(c => deleteDoc(doc(c.firestore(),forward.eventPath)));
  await deniedMove(reverse,live,gone);
  await deniedMove(reverse,live,gone,undefined,undefined,(batch,db) => batch.set(doc(db,forward.eventPath),prior));
  const invalidPrior = [
    { scopeMoveId:'b'.repeat(64) }, { scopeSchema:0 }, { actorUid:admin }, { scopePersonalUid:admin },
    { documentId:'other' }, { sourceKind:'family' }, { destinationPath:family(A,'reverse-prior') },
    { familyId:A }, { scopeLineageId:otherLineage }, { afterRevision:live.scopeRevision-1,beforeRevision:live.scopeRevision-2 },
    { beforeRevision:live.scopeRevision }, { scopeMovedAt:new Date(0) }, { unexpected:'not an event field' },
  ];
  for (const patch of invalidPrior) {
    const corrupt = { ...prior,...patch };
    await seed(forward.eventPath,corrupt);
    const stored = await raw(forward.eventPath);
    await deniedMove(reverse,live,gone);
    assert.deepEqual(await raw(forward.eventPath),stored);
  }
  await seed(forward.eventPath,prior);
  await assertSucceeds(moveBatch(reverse));
  assert.deepEqual(await raw(forward.eventPath),prior);
});

test('reverse rejects mismatched paired tombstone, previous revision, and unapproved business edits', async () => {
  const { forward, reverse, live, gone, prior } = await movedPair('reverse-mismatch','family');
  for (const patch of [
    { isDeleted:false }, { scopeRevision:gone.scopeRevision+1 }, { scopeLineageId:otherLineage },
    { scopePersonalUid:admin }, { scopeKind:'personal' }, { scopeFamilyId:A }, { scopeMoveId:'b'.repeat(64) },
    { scopeMovedToKind:'family' }, { scopeMovedToFamilyId:A }, { scopeMovedFromKind:'family' },
    { scopeMovedAt:new Date(0) }, { deletedAt }, { amountInr:10 }, { notes:'not equal' }, { unknown:'link' },
  ]) {
    await seed(reverse.destinationPath,{...gone,...patch});
    await deniedMove(reverse,live,await raw(reverse.destinationPath));
  }
  await seed(reverse.destinationPath,gone);
  await seed(reverse.sourcePath,{ ...live, scopeRevision:live.scopeRevision+1, createdByUid:admin });
  const advanced = await raw(reverse.sourcePath);
  await deniedMove(reverseMove(actor,B,'reverse-mismatch','personal',advanced),advanced,gone);
  await seed(reverse.sourcePath,{ ...live, accountId:'bank' });
  const linked = await raw(reverse.sourcePath);
  await deniedMove(reverseMove(actor,B,'reverse-mismatch','personal',linked),linked,gone);
  await seed(reverse.sourcePath,live);
  // Reject wrong after-payload even when new event looks well formed.
  await deniedMove({ ...reverse,tombstone:{...reverse.tombstone,amountInr:5} },live,gone);
  await deniedMove({ ...reverse,destination:{...reverse.destination,title:'new payload'} },live,gone);
  await deniedMove({ ...reverse,event:{...reverse.event,beforeRevision:live.scopeRevision-1,afterRevision:live.scopeRevision} },live,gone);
  assert.deepEqual(await raw(forward.eventPath),prior);
  await assertSucceeds(moveBatch(reverse));
});

test('moved-live edits and ordinary delete/restore advance only live revision; reverse copies the current payload', async () => {
  let n = 0;
  for (const [from, modern] of [['personal',true],['family',false]]) {
    const id = 'advanced-' + (++n);
    const hexId = leg => (n*10+leg).toString(16).padStart(64,'0');
    const { forward, reverse, live, gone, prior } = await movedPair(id,from,actor,modern,hexId(1),hexId(2));
    const editingUid = from === 'personal' ? member : actor;
    const d = ref(editingUid,forward.destinationPath);
    if (from === 'personal') {
      await assertFails(getDoc(ref(editingUid,forward.eventPath)));
      await assertFails(getDoc(ref(editingUid,forward.sourcePath)));
    }
    const edit = { title:'Edited expense', type:'EXPENSE', amountInr:75.5, dateMillis:deletedAt+1000,
      notes:'changed', category:'Groceries', updatedAt:deletedAt, updatedByUid:editingUid,
      scopeRevision:live.scopeRevision+1 };
    await assertSucceeds(updateDoc(d,edit));
    const edited = await raw(forward.destinationPath);
    assert.deepEqual(edited,{...live,...edit});
    // An event constructed against the old live revision must not overwrite a current edit.
    await deniedMove(reverse,edited,gone);
    await assertSucceeds(updateDoc(d,softDelete(editingUid,edited.scopeRevision+1)));
    const deleted = await raw(forward.destinationPath);
    assert.deepEqual(deleted,{...edited,...softDelete(editingUid,edited.scopeRevision+1)});
    const invalidReverse = reverseMove(actor,B,id,forward.event.destinationKind,deleted,hexId(2));
    await deniedMove(invalidReverse,deleted,gone);
    await assertSucceeds(updateDoc(d,restore(deleted.scopeRevision+1)));
    const restored = await raw(forward.destinationPath);
    assert.deepEqual(restored,{...edited,scopeRevision:deleted.scopeRevision+1});
    assert.deepEqual(await raw(forward.sourcePath),gone);
    assert.deepEqual(await raw(forward.eventPath),prior);
    const currentReverse = reverseMove(actor,B,id,forward.event.destinationKind,restored,hexId(2));
    await assertSucceeds(moveBatch(currentReverse));
    const newLive = await raw(currentReverse.destinationPath);
    assert.equal(newLive.title,edit.title);
    assert.equal(newLive.amountInr,edit.amountInr);
    assert.equal(newLive.notes,edit.notes);
    assert.equal(newLive.scopeRevision,restored.scopeRevision+1);
    assert.equal((await raw(currentReverse.eventPath)).beforeRevision,restored.scopeRevision);
    assert.deepEqual(await raw(forward.eventPath),prior);
  }
});

test('moved-live transition rejects stale, linked, metadata, attribution, combined lifecycle and tombstone writes', async () => {
  const { forward, live, gone, prior } = await movedPair('strict-moved-live');
  const d = ref(actor,forward.destinationPath);
  const next = live.scopeRevision+1;
  for (const patch of [
    { title:'skip',scopeRevision:next+1 }, { title:'old',scopeRevision:live.scopeRevision },
    { scopeMoveId:'b'.repeat(64) }, { scopeMovedAt:serverTimestamp() }, { scopeMovedFromKind:'family' },
    { scopeMovedFromFamilyId:B }, { scopeMovedToKind:'personal' }, { scopeSchema:deleteField() },
    { scopeKind:'personal' }, { scopeFamilyId:A }, { scopePersonalUid:admin }, { scopeLineageId:otherLineage },
    { type:'EMI' }, { amountInr:'10' }, { dateMillis:0.25 }, { accountId:'bank' }, { cardId:'card' },
    { loanId:'loan' }, { refundOf:'credit' }, { proofPhoto:'attachment' }, { unknown:'nested' },
    { memberUid:member }, { familyId:A }, { createdByUid:admin }, { createdAt:deletedAt },
    { ...softDelete(actor,next), title:'combined' }, { ...softDelete(member,next) },
    { isDeleted:true }, { deletedAt }, { movedToPrivate:true },
  ]) {
    await assertFails(updateDoc(d,{scopeRevision:next,...patch}));
    assert.deepEqual(await raw(forward.destinationPath),live);
  }
  await assertFails(updateDoc(d,{title:'markerless stale'}));
  await assertFails(deleteDoc(d));
  await assertFails(setDoc(d,{...business}));
  await assertFails(updateDoc(ref(actor,forward.sourcePath),{title:'tombstone',scopeRevision:gone.scopeRevision+1}));
  await assertFails(updateDoc(ref(actor,forward.sourcePath),restore(gone.scopeRevision+1)));
  await assertFails(updateDoc(ref(actor,forward.sourcePath),softDelete(actor,gone.scopeRevision+1)));
  await assertFails(deleteDoc(ref(actor,forward.sourcePath)));
  await assertSucceeds(updateDoc(d,softDelete(actor,next)));
  const deleted = await raw(forward.destinationPath);
  for (const patch of [{title:'while deleted'}, { deletedAt:deletedAt+1 },
    {...restore(next+1),amountInr:5}, {isDeleted:false}, { ...softDelete(actor,next+1) }]) {
    await assertFails(updateDoc(d,{scopeRevision:next+1,...patch}));
    assert.deepEqual(await raw(forward.destinationPath),deleted);
  }
  await assertSucceeds(updateDoc(d,restore(next+1)));
  assert.deepEqual(await raw(forward.destinationPath),{...live,scopeRevision:next+1});
  assert.deepEqual(await raw(forward.sourcePath),gone);
  assert.deepEqual(await raw(forward.eventPath),prior);
});

test('moved-live family edit requires active Finance Edit before and after; personal remains usable without former-family access', async () => {
  const { forward, live, gone, prior } = await movedPair('moved-live-family-auth');
  const d = ref(actor,forward.destinationPath);
  const next = live.scopeRevision+1;
  const profile = `users/${actor}`, actorMember = `families/${B}/members/${actor}`;
  const oldProfile = await raw(profile), oldMember = await raw(actorMember);
  for (const uid of [restricted,'stranger']) {
    await assertFails(updateDoc(ref(uid,forward.destinationPath),{title:'unauthorized',scopeRevision:next}));
    await assertFails(updateDoc(ref(uid,forward.destinationPath),softDelete(uid,next)));
  }
  for (const patch of [{status:'PENDING_APPROVAL'},{perms:{finance:'view'}},{perms:{finance:'none'}}]) {
    await seed(actorMember,{...oldMember,...patch});
    await assertFails(updateDoc(d,{title:'owner shortcut forbidden',scopeRevision:next}));
    assert.deepEqual(await raw(forward.destinationPath),live);
  }
  await seed(actorMember,oldMember);
  await seed(profile,{...oldProfile,activeFamilyId:A});
  await assertFails(updateDoc(d,{title:'inactive family',scopeRevision:next}));
  await seed(profile,oldProfile);
  for (const [path,patch] of [[profile,{activeFamilyId:A}],[actorMember,{perms:{finance:'none'}}]]) {
    const db = dbAs(actor), batch = writeBatch(db);
    batch.update(doc(db,forward.destinationPath),{title:'permission changed',scopeRevision:next});
    batch.update(doc(db,path),patch);
    await assertFails(batch.commit());
  }
  assert.deepEqual(await raw(forward.destinationPath),live);
  assert.deepEqual(await raw(forward.sourcePath),gone);
  assert.deepEqual(await raw(forward.eventPath),prior);
  const own = await movedPair('moved-live-personal-auth','family',actor,true,'a'.repeat(64),'b'.repeat(64));
  // Personal lifecycle must not read the previous family record/event: removing
  // access and selecting a different family cannot block the current live copy.
  await seed(profile,{...oldProfile,activeFamilyId:A});
  await env.withSecurityRulesDisabled(c => deleteDoc(doc(c.firestore(),actorMember)));
  const p = ref(actor,own.forward.destinationPath);
  const r = own.live.scopeRevision;
  await assertSucceeds(updateDoc(p,{title:'private edit',scopeRevision:r+1}));
  await assertSucceeds(updateDoc(p,softDelete(actor,r+2)));
  await assertSucceeds(updateDoc(p,restore(r+3)));
  await assertFails(updateDoc(ref(admin,own.forward.destinationPath),{title:'foreign',scopeRevision:r+4}));
  assert.deepEqual(await raw(own.forward.destinationPath),{...own.live,title:'private edit',scopeRevision:r+3});
  assert.deepEqual(await raw(own.forward.sourcePath),own.gone);
  assert.deepEqual(await raw(own.forward.eventPath),own.prior);
});

test('advanced reverse still proves prior tombstone revision and immutable business fields', async () => {
  const { forward, live, gone, prior } = await movedPair('advanced-mismatch','family');
  await assertSucceeds(updateDoc(ref(actor,forward.destinationPath),{title:'new title',amountInr:3.5,scopeRevision:live.scopeRevision+1}));
  const advanced = await raw(forward.destinationPath);
  const move = reverseMove(actor,B,'advanced-mismatch','personal',advanced);
  for (const patch of [{scopeRevision:gone.scopeRevision-1},{scopeRevision:advanced.scopeRevision},
    {scopeLineageId:otherLineage},{scopeMoveId:'b'.repeat(64)},{scopeMovedAt:new Date(0)},
    {memberName:'different attribution'},{createdByUid:admin},{familyId:A},{accountId:'old link'},
    {deletedAt},{amountInr:'bad amount'},{unknown:'not allowed'}]) {
    await seed(forward.sourcePath,{...gone,...patch});
    await deniedMove(move,advanced,await raw(forward.sourcePath));
  }
  await seed(forward.sourcePath,gone);
  await seed(forward.eventPath,{...prior,afterRevision:gone.scopeRevision-1,beforeRevision:gone.scopeRevision-2});
  await deniedMove(move,advanced,gone);
  await seed(forward.eventPath,prior);
  await deniedMove({...move,destination:{...move.destination,amountInr:gone.amountInr}},advanced,gone);
  await deniedMove({...move,tombstone:{...move.tombstone,title:gone.title}},advanced,gone);
  await deniedMove(move,advanced,gone,undefined,[true,true,false]);
  await assertSucceeds(moveBatch(move));
  assert.equal((await raw(move.destinationPath)).amountInr,3.5);
  assert.deepEqual(await raw(forward.eventPath),prior);
});

test('reverse rechecks exact current membership, owner/admin, Finance Edit and family before and after', async () => {
  const { forward, reverse, live, gone, prior } = await movedPair('reverse-auth','personal');
  const profile = 'users/' + actor;
  const memberPath = 'families/' + B + '/members/' + actor;
  const originalProfile = await raw(profile);
  const originalMember = await raw(memberPath);
  await deniedMove(reverse,live,gone,undefined,undefined,(batch,db) => batch.update(doc(db,profile),{activeFamilyId:A}));
  await deniedMove(reverse,live,gone,undefined,undefined,(batch,db) => batch.update(doc(db,'families/' + B),{ownerUid:admin}));
  await deniedMove(reverse,live,gone,undefined,undefined,(batch,db) => batch.update(doc(db,memberPath),{perms:{finance:'none'}}));
  await seed(profile,{...originalProfile,activeFamilyId:A});
  await deniedMove(reverse,live,gone);
  await seed(profile,originalProfile);
  for (const patch of [{ status:'PENDING_APPROVAL' },{ perms:{finance:'view'} },{ perms:{finance:'none'} }]) {
    await seed(memberPath,{ ...originalMember,...patch });
    await deniedMove(reverse,live,gone);
  }
  await env.withSecurityRulesDisabled(c => deleteDoc(doc(c.firestore(),memberPath)));
  await deniedMove(reverse,live,gone);
  await seed(memberPath,originalMember);
  // Another authorized family admin cannot take over a different personal lineage.
  const foreign = reverseMove(admin,B,'reverse-auth','family',live,'a'.repeat(64));
  await deniedMove(foreign,live,undefined);
  assert.deepEqual(await raw(reverse.destinationPath),gone);
  assert.deepEqual(await raw(forward.eventPath),prior);
  await assertSucceeds(moveBatch(reverse));
});

test('reverse rejects numeric type drift in the paired tombstone or newly written copies', async () => {
  const id = 'typed-reverse';
  const original = { ...expense(actor,'personal','',3), dateMillis:1700000000000 };
  const forward = firstMove(actor,B,id,'personal',original);
  await seed(forward.sourcePath,original);
  await assertSucceeds(moveBatch(forward));
  const prior = await raw(forward.eventPath);
  const clean = await raw(forward.sourcePath);
  const auth = { Authorization:'Bearer owner' };
  const endpoint = path => 'http://127.0.0.1:8080/v1/projects/demo-familyhub/databases/(default)/documents/' + path;
  const putDouble = async (path,key,value) => {
    const result = await fetch(endpoint(path)+'?updateMask.fieldPaths='+key, {
      method:'PATCH', headers:{ ...auth,'Content-Type':'application/json' },
      body:JSON.stringify({ fields:{ [key]:{ doubleValue:value } } }),
    });
    assert.equal(result.ok,true,await result.text());
    const read = await fetch(endpoint(path), { headers:auth });
    assert.equal(read.ok,true);
    assert.deepEqual((await read.json()).fields[key], { doubleValue:value });
  };
  // JS presents both int and double as the same Number. Rule-side typed
  // equality must reject a different type on a stored old paired copy.
  for (const [key,value] of [['amountInr',100],['dateMillis',1700000000000]]) {
    await putDouble(forward.sourcePath,key,value);
    const live = await raw(forward.destinationPath);
    await deniedMove(reverseMove(actor,B,id,'family',live),live,await raw(forward.sourcePath));
    await seed(forward.sourcePath,clean);
  }
  // If an exact old pair stored a double-valued integral amount, the JS SDK's
  // integer encoding cannot be used for either new copy even if numbers compare equal.
  await putDouble(forward.sourcePath,'amountInr',100);
  await putDouble(forward.destinationPath,'amountInr',100);
  const live = await raw(forward.destinationPath);
  const liveRef = ref(actor,forward.destinationPath);
  // A lifecycle update cannot silently normalize a stored double to int,
  // even when Firestore's map diff considers the numeric values equal.
  await assertFails(updateDoc(liveRef,{...softDelete(actor,live.scopeRevision+1),amountInr:100}));
  assert.deepEqual(await raw(forward.destinationPath),live);
  await assertSucceeds(updateDoc(liveRef,softDelete(actor,live.scopeRevision+1)));
  const deleted = await raw(forward.destinationPath);
  await assertFails(updateDoc(liveRef,{...restore(deleted.scopeRevision+1),amountInr:100}));
  assert.deepEqual(await raw(forward.destinationPath),deleted);
  await assertSucceeds(updateDoc(liveRef,restore(deleted.scopeRevision+1)));
  const restored = await raw(forward.destinationPath);
  const stored = await fetch(endpoint(forward.destinationPath),{headers:auth});
  assert.equal(stored.ok,true);
  assert.deepEqual((await stored.json()).fields.amountInr,{doubleValue:100});
  await deniedMove(reverseMove(actor,B,id,'family',restored),restored,await raw(forward.sourcePath));
  assert.deepEqual(await raw(forward.eventPath),prior);
});

test('reverse denies inaccessible family live or tombstone IDs identically whether present or absent', async () => {
  const memberPath = 'families/' + B + '/members/' + restricted;
  const deniedMember = await raw(memberPath);
  // First genuinely move while authorized, then downgrade; neither a stale
  // opened copy nor a private prior event may expose denied family IDs.
  for (const [from,firstId,reverseId] of [['personal','a','b'],['family','c','d']]) {
    await seed(memberPath,{...deniedMember,isAdmin:true,perms:{finance:'edit'}});
    const { forward, reverse, live, gone, prior } = await movedPair('hidden-reverse-'+from,
      from,restricted,true,firstId.repeat(64),reverseId.repeat(64));
    await seed(memberPath,deniedMember);
    const hiddenPath = from === 'personal' ? reverse.sourcePath : reverse.destinationPath;
    await assertFails(getDoc(ref(restricted,hiddenPath)));
    await deniedMove(reverse,live,gone);
    await env.withSecurityRulesDisabled(c => deleteDoc(doc(c.firestore(),hiddenPath)));
    await assertFails(getDoc(ref(restricted,hiddenPath)));
    await deniedMove(reverse,from === 'personal' ? undefined : live,from === 'family' ? undefined : gone);
    assert.deepEqual(await raw(forward.eventPath),prior);
  }
});

test('only an active owner/admin with Finance Edit and matching lineage may move', async () => {
  const viewAdmin = 'view-admin';
  await seed('users/' + viewAdmin, { uid: viewAdmin, familyIds: [A,B], activeFamilyId:B });
  await seed('families/' + B + '/members/' + viewAdmin, { uid:viewAdmin,status:'ACTIVE',isAdmin:true,perms:{finance:'view'} });
  const pending = 'pending-admin';
  await seed('users/' + pending, {uid:pending,familyIds:[A,B],activeFamilyId:B});
  await seed('families/' + B + '/members/' + pending, {uid:pending,status:'PENDING_APPROVAL',isAdmin:true});
  const removed = 'removed-admin';
  await seed('users/' + removed, {uid:removed,familyIds:[A,B],activeFamilyId:B});
  for (const uid of [member,restricted,viewAdmin,pending,removed]) {
    const old = expense(uid,'personal','',2);
    const m = firstMove(uid,B,'role-' + uid,'personal',old);
    await seed(m.sourcePath,old);
    await deniedMove(m,old);
  }
  const foreign = expense(actor,'family',B,2);
  const m = firstMove(admin,B,'other-lineage','family',foreign);
  await seed(m.sourcePath,foreign);
  await deniedMove(m,foreign);
  const inactive = expense(actor,'family',A,2);
  const stale = firstMove(actor,A,'stale-first','family',inactive);
  await seed(stale.sourcePath,inactive);
  await deniedMove(stale,inactive);
});

test('first move cannot use a simultaneous profile change, owner handoff, member removal or Finance change', async () => {
  const old = expense(actor,'personal','',2);
  const m = firstMove(actor,B,'context-switch','personal',old);
  await seed(m.sourcePath,old);
  const memberPath = 'families/' + B + '/members/' + actor;
  await deniedMove(m,old,undefined,undefined,undefined,(batch,db) => batch.update(doc(db,'users/' + actor), {activeFamilyId:A}));
  await deniedMove(m,old,undefined,undefined,undefined,(batch,db) => batch.update(doc(db,'families/' + B), {ownerUid:admin}));
  await deniedMove(m,old,undefined,undefined,undefined,(batch,db) => batch.delete(doc(db,memberPath)));
  await deniedMove(m,old,undefined,undefined,undefined,(batch,db) => batch.update(doc(db,memberPath), {perms:{finance:'none'}}));
  await seed(memberPath, {uid:actor,status:'ACTIVE',role:'OWNER',perms:{finance:'none'}});
  await deniedMove(m,old,undefined,undefined,undefined,(batch,db) => batch.update(doc(db,memberPath), {perms:{finance:'edit'}}));
});

test('restricted callers cannot infer an inaccessible family expense ID by requesting a first move', async () => {
  for (const id of ['hidden-first','hidden-no-first']) {
    const old = expense(restricted,'family',B,2);
    if (id === 'hidden-first') await seed(family(B,id),old);
    const m = firstMove(restricted,B,id,'family',old);
    await assertFails(getDoc(ref(restricted,m.sourcePath)));
    await deniedMove(m,id === 'hidden-first' ? old : undefined);
  }
});

test('linked, unknown or non-scalar payloads, move metadata and malformed sources fail closed', async () => {
  const shapes = [
    { type:'EMI' }, { type:'TRANSFER' }, { accountId:'account' }, { cardId:'card' }, { account:'Bank' },
    { refundOf:'purchase' }, { refundAmount:1 }, { loanEvent:'PREPAY' }, { mergedInto:'debit' },
    { pendingLoanCredit:true }, { sourceKey:'import' }, { foreignCurrency:'USD' }, { splitSharesPaise:{} },
    { unknownRelationship:'not-allowlisted' }, { notes:{} }, { proofPhoto:[] }, { proofPhoto:'private-attachment' },
    { memberUid:'another-member' }, { memberName:'member attribution' }, { memberUid:actor, memberName:{} },
    { amountInr:'100' }, { familyId:A },
    { isDeleted:true }, { isDeleted:null }, { deletedAt }, { movedToPrivate:false }, { scopeRevision:-1 },
    { scopeMoveId:'d'.repeat(64) },
  ];
  for (const [i,patch] of shapes.entries()) {
    const old = { ...expense(actor,'personal','',2), ...patch };
    const m = firstMove(actor,B,'linked-first-' + i,'personal',old);
    await seed(m.sourcePath,old);
    await deniedMove(m,old);
  }
});

test('first move rejects integer re-encoding of a Firestore double even with equal numeric value', async () => {
  // JS writes safe integral Numbers as int. Seed a typed double via the emulator's
  // admin REST interface (localhost/demo project only), then prove the SDK batch
  // cannot move it by silently converting that value to an int.
  const id = 'typed-first';
  const original = expense(actor,'personal','',2);
  const path = personal(actor,id);
  await seed(path,original);
  const endpoint = 'http://127.0.0.1:8080/v1/projects/demo-familyhub/databases/(default)/documents/' + path;
  const auth = { Authorization: 'Bearer owner' };
  const patch = await fetch(endpoint + '?updateMask.fieldPaths=amountInr', {
    method:'PATCH', headers:{ ...auth, 'Content-Type':'application/json' },
    body: JSON.stringify({fields:{amountInr:{doubleValue:100}}}),
  });
  assert.equal(patch.ok,true,await patch.text());
  const read = await fetch(endpoint,{headers:auth});
  assert.equal(read.ok,true);
  assert.deepEqual((await read.json()).fields.amountInr,{doubleValue:100});
  const m = firstMove(actor,B,id,'personal',original);
  await deniedMove(m,original);
  const reread = await fetch(endpoint,{headers:auth});
  assert.equal(reread.ok,true);
  assert.deepEqual((await reread.json()).fields.amountInr,{doubleValue:100});
});
