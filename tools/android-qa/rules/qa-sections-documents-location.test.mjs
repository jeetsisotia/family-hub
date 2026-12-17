// QA authorization tests against the PRODUCTION rules (firebase/firestore.rules), isolated synthetic accounts, local
// Firestore emulator only. Fills the thinnest spots of rules.test.mjs: section permissions on shared events, tasks and
// trips (None / View / Edit, admin-only hard delete), private documents (owner, chosen people, Super Admin), and live
// location sharing (viewer list, expiry, no listing, owner-only stop). Pending members and other families are rejected
// everywhere. CI copies this file next to rules.test.mjs so it resolves the same dependencies.
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, Timestamp, serverTimestamp } from 'firebase/firestore';

let env;
const A = 'famA', B = 'famB';

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-familyhub',
    firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
after(async () => { await env?.cleanup(); });

// famA: owner (Super Admin), admin, alice (default Edit everywhere), viewer (View everywhere), blocked (None for calendar,
// tasks and travel), pending (asked to join). famB: eve.
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `families/${A}`), { id: A, name: 'A', ownerUid: 'owner' });
    await setDoc(doc(db, `families/${A}/members/owner`), { uid: 'owner', status: 'ACTIVE', role: 'OWNER' });
    await setDoc(doc(db, `families/${A}/members/admin`), { uid: 'admin', status: 'ACTIVE', isAdmin: true });
    await setDoc(doc(db, `families/${A}/members/alice`), { uid: 'alice', status: 'ACTIVE' });
    await setDoc(doc(db, `families/${A}/members/viewer`), { uid: 'viewer', status: 'ACTIVE', perms: { calendar: 'view', tasks: 'view', travel: 'view' } });
    await setDoc(doc(db, `families/${A}/members/blocked`), { uid: 'blocked', status: 'ACTIVE', perms: { calendar: 'none', tasks: 'none', travel: 'none' } });
    await setDoc(doc(db, `families/${A}/members/pending`), { uid: 'pending', status: 'PENDING_APPROVAL' });
    await setDoc(doc(db, `families/${B}`), { id: B, name: 'B', ownerUid: 'eve' });
    await setDoc(doc(db, `families/${B}/members/eve`), { uid: 'eve', status: 'ACTIVE', role: 'OWNER' });
    for (const [c, d] of [['events', { title: 'Birthday', isDeleted: false }], ['tasks', { title: 'Call plumber', isDeleted: false }],
                          ['trips', { title: 'Goa', isDeleted: false }]]) {
      await setDoc(doc(db, `families/${A}/${c}/s1`), d);
    }
    await setDoc(doc(db, `families/${A}/documents/open`), { title: 'Insurance', isPrivate: false, ownerUid: 'alice' });
    await setDoc(doc(db, `families/${A}/documents/priv`), { title: 'Passport', isPrivate: true, ownerUid: 'alice', authorizedUids: ['viewer'] });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

for (const [c, section] of [['events', 'calendar'], ['tasks', 'tasks'], ['trips', 'travel']]) {
  const p = (id) => `families/${A}/${c}/${id}`;

  test(`${c}: default members read, add and edit (soft delete included)`, async () => {
    await assertSucceeds(getDoc(doc(as('alice'), p('s1'))));
    await assertSucceeds(getDocs(collection(as('alice'), `families/${A}/${c}`)));
    await assertSucceeds(setDoc(doc(as('alice'), p('s2')), { title: 'New', isDeleted: false }));
    await assertSucceeds(updateDoc(doc(as('alice'), p('s1')), { isDeleted: true }));
  });

  test(`${c}: View (${section}) reads but cannot add, edit or soft-delete`, async () => {
    await assertSucceeds(getDoc(doc(as('viewer'), p('s1'))));
    await assertFails(setDoc(doc(as('viewer'), p('s2')), { title: 'x' }));
    await assertFails(updateDoc(doc(as('viewer'), p('s1')), { title: 'changed' }));
    await assertFails(updateDoc(doc(as('viewer'), p('s1')), { isDeleted: true }));
  });

  test(`${c}: None (${section}) cannot even read or list; pending, other family and signed-out are rejected`, async () => {
    await assertFails(getDoc(doc(as('blocked'), p('s1'))));
    await assertFails(getDocs(collection(as('blocked'), `families/${A}/${c}`)));
    for (const who of ['pending', 'eve']) {
      await assertFails(getDoc(doc(as(who), p('s1'))));
      await assertFails(setDoc(doc(as(who), p('s9')), { title: 'x' }));
    }
    await assertFails(getDoc(doc(anon(), p('s1'))));
    await assertFails(setDoc(doc(anon(), p('s9')), { title: 'x' }));
  });

  test(`${c}: hard delete is for admins and the Super Admin only`, async () => {
    for (const who of ['alice', 'viewer', 'blocked', 'pending', 'eve']) await assertFails(deleteDoc(doc(as(who), p('s1'))));
    await assertSucceeds(deleteDoc(doc(as('admin'), p('s1'))));
    await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), p('s3')), { title: 'again' }));
    await assertSucceeds(deleteDoc(doc(as('owner'), p('s3'))));
  });
}

test('documents: a public document is readable by every active member, not by outsiders or pending members', async () => {
  const d = `families/${A}/documents/open`;
  for (const who of ['alice', 'viewer', 'blocked', 'admin', 'owner']) await assertSucceeds(getDoc(doc(as(who), d)));
  for (const who of ['pending', 'eve']) await assertFails(getDoc(doc(as(who), d)));
  await assertFails(getDoc(doc(anon(), d)));
});

test('documents: a private document is visible only to its owner, the people chosen and the Super Admin', async () => {
  const d = `families/${A}/documents/priv`;
  for (const who of ['alice', 'viewer', 'owner']) await assertSucceeds(getDoc(doc(as(who), d)));
  for (const who of ['admin', 'blocked', 'pending', 'eve']) await assertFails(getDoc(doc(as(who), d)));
  await assertFails(getDoc(doc(anon(), d)));
});

test('documents: members add only documents they own; only the owner of a document or the Super Admin edits or deletes it', async () => {
  const mine = `families/${A}/documents/new1`;
  await assertSucceeds(setDoc(doc(as('viewer'), mine), { title: 'Mine', isPrivate: false, ownerUid: 'viewer' }));
  await assertFails(setDoc(doc(as('viewer'), `families/${A}/documents/new2`), { title: 'Forged', isPrivate: false, ownerUid: 'alice' }));
  await assertFails(setDoc(doc(as('pending'), `families/${A}/documents/new3`), { title: 'x', ownerUid: 'pending' }));
  await assertFails(setDoc(doc(as('eve'), `families/${A}/documents/new4`), { title: 'x', ownerUid: 'eve' }));
  await assertSucceeds(updateDoc(doc(as('viewer'), mine), { title: 'Mine, edited' }));
  await assertFails(updateDoc(doc(as('alice'), mine), { title: 'not yours' }));
  await assertFails(deleteDoc(doc(as('admin'), mine)));           // a Family Admin is not the document owner
  await assertSucceeds(updateDoc(doc(as('owner'), mine), { title: 'Super Admin edit' }));
  await assertSucceeds(deleteDoc(doc(as('viewer'), mine)));
  await assertSucceeds(deleteDoc(doc(as('owner'), `families/${A}/documents/open`)));
});

const loc = (uid) => `families/${A}/locations/${uid}`;
const share = (uid, over = {}) => ({
  uid, name: 'Alice', lat: 12.97, lng: 77.59, accuracy: 20, battery: 80, updatedAt: serverTimestamp(),
  fixAt: Timestamp.now(), expiresAt: Timestamp.fromMillis(Date.now() + 3600_000), endAt: Date.now() + 3600_000,
  viewerUids: ['viewer'], ...over,
});

test('location: only the owner shares, and only with a bounded, expiring, non-empty viewer list that excludes themself', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), loc('alice')), share('alice')));
  await assertFails(setDoc(doc(as('viewer'), loc('alice')), share('alice')));                         // someone else's slot
  await assertFails(setDoc(doc(as('pending'), loc('pending')), share('pending')));                    // not an active member
  await assertFails(setDoc(doc(as('alice'), loc('alice')), share('alice', { viewerUids: [] })));
  await assertFails(setDoc(doc(as('alice'), loc('alice')), share('alice', { viewerUids: ['alice'] })));
  await assertFails(setDoc(doc(as('alice'), loc('alice')), share('alice', { lat: 91 })));
  await assertFails(setDoc(doc(as('alice'), loc('alice')), share('alice', { expiresAt: Timestamp.fromMillis(Date.now() + 12 * 3600_000) })));
  await assertFails(setDoc(doc(as('alice'), loc('alice')), share('alice', { expiresAt: Timestamp.fromMillis(Date.now() - 1000) })));
  await assertFails(setDoc(doc(as('alice'), loc('alice')), { ...share('alice'), extra: 'not allowed' }));
});

test('location: only the owner and a chosen viewer can read it, never list, and only the owner can stop sharing', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), loc('alice')), share('alice')));
  await assertSucceeds(getDoc(doc(as('alice'), loc('alice'))));
  await assertSucceeds(getDoc(doc(as('viewer'), loc('alice'))));
  for (const who of ['admin', 'owner', 'blocked', 'pending', 'eve']) await assertFails(getDoc(doc(as(who), loc('alice'))));
  await assertFails(getDoc(doc(anon(), loc('alice'))));
  await assertFails(getDocs(collection(as('viewer'), `families/${A}/locations`)));
  await assertFails(deleteDoc(doc(as('viewer'), loc('alice'))));
  await assertFails(deleteDoc(doc(as('owner'), loc('alice'))));
  await assertSucceeds(deleteDoc(doc(as('alice'), loc('alice'))));
});
