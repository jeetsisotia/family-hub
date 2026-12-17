// QA authorization tests (production rules, local Firestore emulator, synthetic accounts) for backup RESTORATION scope:
// the app restores through putScoped(family, uid, collection, id, record, private). These tests pin what the server
// itself guarantees, so a restore can never reach a scope the person may not write. What the rules cannot know (which
// family a backup file came from) is asserted as a documented limitation and must be enforced by the app (#172 2.1).
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';

let env;
const A = 'famA', B = 'famB';
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-familyhub', firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `families/${A}`), { id: A, name: 'A', ownerUid: 'owner' });
    await setDoc(doc(db, `families/${A}/members/owner`), { uid: 'owner', status: 'ACTIVE', role: 'OWNER' });
    await setDoc(doc(db, `families/${A}/members/admin`), { uid: 'admin', status: 'ACTIVE', isAdmin: true });
    await setDoc(doc(db, `families/${A}/members/alice`), { uid: 'alice', status: 'ACTIVE' });
    await setDoc(doc(db, `families/${A}/members/bob`), { uid: 'bob', status: 'ACTIVE' });
    await setDoc(doc(db, `families/${A}/members/carol`), { uid: 'carol', status: 'ACTIVE' });
    await setDoc(doc(db, `families/${A}/members/pending`), { uid: 'pending', status: 'PENDING_APPROVAL' });
    await setDoc(doc(db, `families/${A}/members/limited`), { uid: 'limited', status: 'ACTIVE', perms: { finance: 'view' } });
    await setDoc(doc(db, `families/${B}`), { id: B, name: 'B', ownerUid: 'eve' });
    await setDoc(doc(db, `families/${B}/members/eve`), { uid: 'eve', status: 'ACTIVE', role: 'OWNER' });
    await setDoc(doc(db, `families/${B}/members/carol`), { uid: 'carol', status: 'ACTIVE' });
  });
});
const as = (uid) => env.authenticatedContext(uid).firestore();
const rec = (title, extra = {}) => ({ id: 'same-id', type: 'account', title, isDeleted: false, ...extra });

test('identical id in Personal and Family scopes are two independent documents', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), `users/alice/items/same-id`), rec('Private ICICI')));
  await assertSucceeds(setDoc(doc(as('alice'), `families/${A}/items/same-id`), rec('Family ICICI')));
  await assertSucceeds(updateDoc(doc(as('alice'), `users/alice/items/same-id`), { title: 'Private ICICI (edited)' }));
  const fam = await getDoc(doc(as('alice'), `families/${A}/items/same-id`));
  const mine = await getDoc(doc(as('alice'), `users/alice/items/same-id`));
  if (fam.data().title !== 'Family ICICI' || mine.data().title !== 'Private ICICI (edited)') throw new Error('scopes bled into each other');
});
test('another member cannot read or overwrite someone\'s Personal copy; Family copy stays visible to members', async () => {
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), `users/alice/items/same-id`), rec('Private')); await setDoc(doc(c.firestore(), `families/${A}/items/same-id`), rec('Family')); });
  await assertFails(getDoc(doc(as('bob'), `users/alice/items/same-id`)));
  await assertFails(setDoc(doc(as('bob'), `users/alice/items/same-id`), rec('Hijack')));
  await assertSucceeds(getDoc(doc(as('bob'), `families/${A}/items/same-id`)));
});
test('restore into another person\'s Personal scope is rejected (including admins and the family owner)', async () => {
  for (const uid of ['bob', 'admin', 'owner']) await assertFails(setDoc(doc(as(uid), `users/alice/items/restored`), rec('x', { id: 'restored' })));
});
test('cross-family restore: a person outside the family cannot write or read its records', async () => {
  await assertFails(setDoc(doc(as('eve'), `families/${A}/items/restored`), rec('From family B backup', { id: 'restored' })));
  await assertFails(getDoc(doc(as('eve'), `families/${A}/items/restored`)));
});
test('pending, signed-out and removed people cannot restore into a family', async () => {
  await assertFails(setDoc(doc(as('pending'), `families/${A}/items/r1`), rec('x', { id: 'r1' })));
  await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), `families/${A}/items/r1`), rec('x', { id: 'r1' })));
});
test('section permission: a view-only Finance member cannot restore finance records, but can restore other sections', async () => {
  await assertFails(setDoc(doc(as('limited'), `families/${A}/items/r2`), rec('Account', { id: 'r2', type: 'account' })));
  await assertSucceeds(setDoc(doc(as('limited'), `families/${A}/items/r3`), rec('Note', { id: 'r3', type: 'note' })));
});
test('revoked permission mid-restore: after access drops to none, further restore writes are rejected', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), `families/${A}/items/m1`), rec('First', { id: 'm1', type: 'account' })));
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), `families/${A}/members/alice`), { uid: 'alice', status: 'ACTIVE', perms: { finance: 'none' } }); });
  await assertFails(setDoc(doc(as('alice'), `families/${A}/items/m2`), rec('Second', { id: 'm2', type: 'account' })));
});
test('restore must not be able to delete: a non-admin cannot remove a family record (reset/undo stays admin-only)', async () => {
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), `families/${A}/items/d1`), rec('x', { id: 'd1' })); });
  await assertFails(deleteDoc(doc(as('bob'), `families/${A}/items/d1`)));
});
test('DOCUMENTED LIMITATION: a member of two families can write any backup into either one (rules cannot see the backup\'s source family)', async () => {
  // The app must compare the backup's stored familyId with the current family before restoring (#172 2.1/A02/A11).
  await assertSucceeds(setDoc(doc(as('carol'), `families/${A}/items/x1`), rec('From B backup', { id: 'x1' })));
  await assertSucceeds(setDoc(doc(as('carol'), `families/${B}/items/x1`), rec('From A backup', { id: 'x1' })));
});
test('DOCUMENTED LIMITATION: rules allow overwriting an existing record (update); restore must skip existing scoped keys itself', async () => {
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), `families/${A}/items/o1`), rec('Newer', { id: 'o1' })); });
  await assertSucceeds(setDoc(doc(as('alice'), `families/${A}/items/o1`), rec('Older from backup', { id: 'o1' })));
});
