// Health set to "None", with two real sign-ins: what the server returns for the lab results, expiry dates, bought packs and
// stock events the Android app keeps on "health" and "medicine" records. Production rules, local emulator, synthetic data only.
// Its own project id, so it never clears the data of the test files that run beside it.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, getDocs, collection, query, where, orderBy, onSnapshot, deleteDoc } from 'firebase/firestore';

const F = 'fam1';
const items = `families/${F}/items`;
const lab = { type: 'health', category: 'Medical report', title: 'HbA1c', forName: 'Parent', labValue: '7.1', labUnit: '%', labLow: '4.0', labHigh: '5.6', labDateMillis: 1766534400000, isDeleted: false };
const med = {
  type: 'medicine', title: 'Synthetic syrup', unit: 'mL', stock: 120, expiry: '08/2027', isDeleted: false,
  packs: { 'pk-1': { exp: '08/2027', qty: '100', u: 'mL', at: '1766534400000', s: 'spare' } },
  ledger: { 'pk-1': { k: 'refill', id: 'pk-1', at: '1766534400000', u: 'mL', qty: '100' } },
};
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-familyhub-health',
    firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
after(async () => { await env?.cleanup(); });

const seed = (run) => env.withSecurityRulesDisabled((ctx) => run(ctx.firestore()));
const access = (uid, health) => seed((db) => setDoc(doc(db, `families/${F}/members/${uid}`), { uid, status: 'ACTIVE', ...(health ? { perms: { health } } : {}) }));
const as = (uid) => env.authenticatedContext(uid).firestore();

beforeEach(async () => {
  await env.clearFirestore();
  await seed(async (db) => {
    await setDoc(doc(db, `families/${F}`), { id: F, name: 'Test', ownerUid: 'owner' });
    await setDoc(doc(db, `families/${F}/members/owner`), { uid: 'owner', status: 'ACTIVE', role: 'OWNER' });
    await setDoc(doc(db, `${items}/lab1`), lab);
    await setDoc(doc(db, `${items}/med1`), med);
    await setDoc(doc(db, `${items}/doc1`), { type: 'document', title: 'Warranty', isDeleted: false });
    await setDoc(doc(db, 'users/carer/items/own1'), { ...lab, title: 'Private result' });
  });
  await access('carer');            // default: Edit everywhere
  await access('viewer', 'view');
  await access('blocked', 'none');
});

test('the two sign-ins differ: the carer sees both records, the blocked member neither', async () => {
  for (const id of ['lab1', 'med1']) {
    await assertSucceeds(getDoc(doc(as('carer'), `${items}/${id}`)));
    await assertFails(getDoc(doc(as('blocked'), `${items}/${id}`)));
  }
  const seen = await assertSucceeds(getDocs(query(collection(as('carer'), items), where('type', 'in', ['health', 'medicine']))));
  assert.deepEqual(seen.docs.map((d) => d.id).sort(), ['lab1', 'med1']);
});

test('None: no query reaches them, by kind, by a health field, or by listing everything', async () => {
  const col = collection(as('blocked'), items);
  for (const q of [col, query(col, where('type', '==', 'health')), query(col, where('type', '==', 'medicine')),
    query(col, where('type', 'in', ['document', 'health'])), query(col, where('labValue', '>', '')),
    query(col, orderBy('labDateMillis')), query(col, where('expiry', '==', '08/2027')), query(col, where('packs.pk-1.s', '==', 'spare'))]) {
    await assertFails(getDocs(q));
  }
});

test('None: the kinds the app does ask for come back without any health record', async () => {
  const seen = await assertSucceeds(getDocs(query(collection(as('blocked'), items), where('type', 'in', ['document', 'knowledge']))));
  assert.deepEqual(seen.docs.map((d) => d.id), ['doc1']);
});

test('None: cannot add, change or relabel a health record', async () => {
  const db = as('blocked');
  await assertFails(setDoc(doc(db, `${items}/lab2`), lab));
  await assertFails(updateDoc(doc(db, `${items}/med1`), { 'packs.pk-1.s': 'gone' }));
  await assertFails(updateDoc(doc(db, `${items}/med1`), { expiry: '01/2030' }));
  await assertFails(updateDoc(doc(db, `${items}/lab1`), { type: 'document' }));
  await assertFails(updateDoc(doc(db, `${items}/doc1`), { type: 'health', labValue: '1' }));
});

test('View: reads results and packs, but cannot add a pack or change the count', async () => {
  const db = as('viewer');
  await assertSucceeds(getDoc(doc(db, `${items}/lab1`)));
  await assertSucceeds(getDoc(doc(db, `${items}/med1`)));
  await assertFails(updateDoc(doc(db, `${items}/med1`), { stock: 220, 'ledger.pk-2': { k: 'refill', id: 'pk-2', at: '1', u: 'mL', qty: '100' } }));
  await assertFails(updateDoc(doc(db, `${items}/med1`), { 'packs.pk-1.s': 'open', expiry: '08/2027' }));
});

test('Edit: a bought pack is saved with the fields the app writes', async () => {
  await assertSucceeds(updateDoc(doc(as('carer'), `${items}/med1`), {
    'ledger.pk-2': { k: 'refill', id: 'pk-2', at: '1766534500000', u: 'mL', qty: '50' }, stock: 170, ledgerMirror: 170,
    'packs.pk-2': { exp: '01/2028', qty: '50', u: 'mL', at: '1766534500000', s: 'spare' },
  }));
});

test('taking Health away ends a live view that was already open', async () => {
  await access('later');
  const q = query(collection(as('later'), items), where('type', 'in', ['health', 'medicine']));
  let first; let ended;
  const opened = new Promise((r) => { first = r; }); const refused = new Promise((r) => { ended = r; });
  const stop = onSnapshot(q, (s) => first(s.size), (e) => ended(e.code));
  assert.equal(await opened, 2);
  await access('later', 'none');
  // The server checks a listener again when a matching record changes.
  await seed((db) => updateDoc(doc(db, `${items}/lab1`), { labValue: '9.9' }));
  const late = await Promise.race([refused, new Promise((r) => setTimeout(() => r('still open'), 5000))]);
  stop();
  await assertFails(getDocs(q));
  assert.equal(late, 'permission-denied');
});

test('"Only me" results stay with their owner, whatever the others may see', async () => {
  await assertSucceeds(getDoc(doc(as('carer'), 'users/carer/items/own1')));
  for (const who of ['owner', 'viewer', 'blocked']) await assertFails(getDoc(doc(as(who), 'users/carer/items/own1')));
});

test('a waiting member, another account and a signed-out visitor get nothing', async () => {
  await seed((db) => setDoc(doc(db, `families/${F}/members/waiting`), { uid: 'waiting', status: 'PENDING_APPROVAL' }));
  for (const db of [as('waiting'), as('stranger'), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(db, `${items}/lab1`)));
    await assertFails(getDocs(query(collection(db, items), where('type', '==', 'medicine'))));
  }
});

test('Recently deleted of an Only me entry: only its owner, not even a family admin', async () => {
  const path = 'users/carer/deleted/items__own1';
  const copy = { collection: 'items', id: 'own1', deletedAt: 1766534400000, record: { ...lab, title: 'Private result' } };
  await assertSucceeds(setDoc(doc(as('carer'), path), copy));
  await assertSucceeds(getDocs(query(collection(as('carer'), 'users/carer/deleted'), where('deletedAt', '<', 1866534400000))));
  for (const uid of ['owner', 'viewer', 'stranger']) {
    await assertFails(getDoc(doc(as(uid), path)));
    await assertFails(getDocs(collection(as(uid), 'users/carer/deleted')));
    await assertFails(setDoc(doc(as(uid), path), copy));
    await assertFails(deleteDoc(doc(as(uid), path)));
  }
  await assertSucceeds(deleteDoc(doc(as('carer'), path)));
});
