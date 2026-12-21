// MNY-SCOPE-2 Phase A contract tests, against the real repository rules.
// Run inside firebase/rules-test with a local Firestore emulator on 127.0.0.1:8080:
//   node --test scope-phase-a.test.mjs
// Deliberately RED on the held candidate until the Phase A rules implementation is complete.
// No real users, data, Firebase project or deployment. Phase B must have its own strict cutover tests.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, serverTimestamp } from 'firebase/firestore';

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
