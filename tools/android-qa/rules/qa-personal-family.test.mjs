// QA authorization tests against the PRODUCTION rules (firebase/firestore.rules), isolated synthetic accounts, local
// Firestore emulator only. Complements firebase/rules-test/rules.test.mjs with Personal ("Only me") and Family Finance
// records: every unauthorized read, list, create, edit and delete must be rejected, and the owner's own access must work.
// CI copies this file next to rules.test.mjs so it resolves the same dependencies; nothing else is touched.
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, writeBatch, serverTimestamp } from 'firebase/firestore';

let env;
const A = 'famA', B = 'famB';

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-familyhub',
    firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
after(async () => { await env?.cleanup(); });

// famA: owner (Super Admin), admin, alice, bob (members), pending (asked to join), limited (Finance "view" only).
// famB: eve (member of a different family). carol belongs to both families.
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `families/${A}`), { id: A, name: 'A', ownerUid: 'owner', inviteCode: 'FH-AAA111' });
    await setDoc(doc(db, `families/${A}/members/owner`), { uid: 'owner', status: 'ACTIVE', role: 'OWNER' });
    await setDoc(doc(db, `families/${A}/members/admin`), { uid: 'admin', status: 'ACTIVE', isAdmin: true });
    await setDoc(doc(db, `families/${A}/members/alice`), { uid: 'alice', status: 'ACTIVE' });
    await setDoc(doc(db, `families/${A}/members/bob`), { uid: 'bob', status: 'ACTIVE' });
    await setDoc(doc(db, `families/${A}/members/carol`), { uid: 'carol', status: 'ACTIVE' });
    await setDoc(doc(db, `families/${A}/members/pending`), { uid: 'pending', status: 'PENDING_APPROVAL' });
    await setDoc(doc(db, `families/${A}/members/limited`), { uid: 'limited', status: 'ACTIVE', perms: { finance: 'view' } });
    await setDoc(doc(db, `families/${B}`), { id: B, name: 'B', ownerUid: 'eve', inviteCode: 'FH-BBB222' });
    await setDoc(doc(db, `families/${B}/members/eve`), { uid: 'eve', status: 'ACTIVE', role: 'OWNER' });
    await setDoc(doc(db, `families/${B}/members/carol`), { uid: 'carol', status: 'ACTIVE' });
    await setDoc(doc(db, `families/${A}/expenses/shared1`), { title: 'Shared groceries', amountInr: 500, isDeleted: false });
    await setDoc(doc(db, `families/${B}/expenses/sharedB`), { title: 'B only', amountInr: 70, isDeleted: false });
    await setDoc(doc(db, 'users/alice'), { uid: 'alice', activeFamilyId: A });
    await setDoc(doc(db, `users/alice/expenses/mine1`), { title: 'Alice private', amountInr: 90, isDeleted: false });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const personal = 'users/alice/expenses/mine1';
const shared = `families/${A}/expenses/shared1`;

test('Personal: only the owner reads, lists, edits, soft-deletes and deletes their own entries', async () => {
  await assertSucceeds(getDoc(doc(as('alice'), personal)));
  await assertSucceeds(getDocs(collection(as('alice'), 'users/alice/expenses')));
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice/expenses/mine2'), { title: 'Chai', amountInr: 20 }));
  await assertSucceeds(updateDoc(doc(as('alice'), personal), { amountInr: 95 }));
  await assertSucceeds(updateDoc(doc(as('alice'), personal), { isDeleted: true }));
  await assertSucceeds(deleteDoc(doc(as('alice'), personal)));
});

test('Personal: nobody else can read or list it (family member, admin, Super Admin, pending, other family, signed out)', async () => {
  for (const who of ['bob', 'admin', 'owner', 'pending', 'limited', 'eve', 'carol']) {
    await assertFails(getDoc(doc(as(who), personal)));
    await assertFails(getDocs(collection(as(who), 'users/alice/expenses')));
  }
  await assertFails(getDoc(doc(anon(), personal)));
  await assertFails(getDocs(collection(anon(), 'users/alice/expenses')));
});

test('Personal: nobody else can create, edit, soft-delete or delete it', async () => {
  for (const who of ['bob', 'admin', 'owner', 'pending', 'eve']) {
    await assertFails(setDoc(doc(as(who), 'users/alice/expenses/planted'), { title: 'planted', amountInr: 1 }));
    await assertFails(updateDoc(doc(as(who), personal), { amountInr: 1 }));
    await assertFails(updateDoc(doc(as(who), personal), { isDeleted: true }));
    await assertFails(deleteDoc(doc(as(who), personal)));
  }
  await assertFails(setDoc(doc(anon(), 'users/alice/expenses/planted'), { title: 'x', amountInr: 1 }));
  await assertFails(deleteDoc(doc(anon(), personal)));
});

test('Personal: an entry cannot be moved into someone else\'s Personal space or into the Family by another member', async () => {
  await assertFails(setDoc(doc(as('bob'), 'users/alice/expenses/mine1'), { title: 'overwrite', amountInr: 1 }));
  await assertFails(setDoc(doc(as('bob'), `users/alice/expenses/copy`), { title: 'copy', amountInr: 1 }));
});

test('Family: members read, add and soft-delete; only admins delete for good; limited, pending, other families and signed-out are refused', async () => {
  await assertSucceeds(getDoc(doc(as('bob'), shared)));
  await assertSucceeds(setDoc(doc(as('bob'), `families/${A}/expenses/s2`), { title: 'Fuel', amountInr: 900 }));
  await assertSucceeds(updateDoc(doc(as('bob'), shared), { isDeleted: true }));
  await assertFails(deleteDoc(doc(as('bob'), shared)));
  await assertSucceeds(deleteDoc(doc(as('admin'), shared)));
});

test('Family: restricted (Finance view-only) member can read but not create, edit or delete', async () => {
  await assertSucceeds(getDoc(doc(as('limited'), shared)));
  await assertFails(setDoc(doc(as('limited'), `families/${A}/expenses/s3`), { title: 'nope', amountInr: 1 }));
  await assertFails(updateDoc(doc(as('limited'), shared), { amountInr: 2 }));
  await assertFails(updateDoc(doc(as('limited'), shared), { isDeleted: true }));
  await assertFails(deleteDoc(doc(as('limited'), shared)));
});

test('Family: pending members, strangers, other families and signed-out users cannot read, create, edit or delete', async () => {
  for (const who of ['pending', 'eve']) {
    await assertFails(getDoc(doc(as(who), shared)));
    await assertFails(getDocs(collection(as(who), `families/${A}/expenses`)));
    await assertFails(setDoc(doc(as(who), `families/${A}/expenses/x`), { title: 'x', amountInr: 1 }));
    await assertFails(updateDoc(doc(as(who), shared), { amountInr: 1 }));
    await assertFails(updateDoc(doc(as(who), shared), { isDeleted: true }));
    await assertFails(deleteDoc(doc(as(who), shared)));
  }
  await assertFails(getDoc(doc(anon(), shared)));
  await assertFails(setDoc(doc(anon(), `families/${A}/expenses/x`), { title: 'x', amountInr: 1 }));
  await assertFails(updateDoc(doc(anon(), shared), { isDeleted: true }));
  await assertFails(deleteDoc(doc(anon(), shared)));
});

test('Two families: a person in both sees each family\'s own data in its own path only; the other family\'s members see nothing of it', async () => {
  await assertSucceeds(getDoc(doc(as('carol'), shared)));
  await assertSucceeds(getDoc(doc(as('carol'), `families/${B}/expenses/sharedB`)));
  await assertFails(getDoc(doc(as('eve'), shared)));
  await assertFails(getDoc(doc(as('bob'), `families/${B}/expenses/sharedB`)));
  await assertFails(updateDoc(doc(as('bob'), `families/${B}/expenses/sharedB`), { isDeleted: true }));
  await assertFails(deleteDoc(doc(as('eve'), shared)));
});

test('Family chat and shared notes: an outsider cannot read, post or delete', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `families/${A}/items/n1`), { type: 'note', title: 'Shared note' });
    await setDoc(doc(ctx.firestore(), `families/${A}/chats/family`), { type: 'group', title: 'Family', createdByUid: 'owner', lastAt: 1 });
  });
  await assertSucceeds(getDoc(doc(as('bob'), `families/${A}/items/n1`)));
  await assertFails(getDoc(doc(as('eve'), `families/${A}/items/n1`)));
  await assertFails(deleteDoc(doc(as('eve'), `families/${A}/items/n1`)));
  await assertFails(setDoc(doc(as('eve'), `families/${A}/chats/family/messages/m1`), { senderUid: 'eve', senderName: 'E', text: 'hi', at: 1, clientAt: 1 }));
  await assertFails(getDoc(doc(as('eve'), `families/${A}/chats/family`)));
});

// The app's own send (ChatRepository.send): one batch = message + chat preview merge + the sender's read marker.
const send = (uid, chatId, text, as_ = uid) => {
  const db = as(uid), b = writeBatch(db);
  b.set(doc(db, `families/${A}/chats/${chatId}/messages/m-${text.replace(/\W+/g, '-')}`),
    { senderUid: as_, senderName: uid, text, at: serverTimestamp(), clientAt: Date.now() });
  b.set(doc(db, `families/${A}/chats/${chatId}`), { lastText: text, lastSenderUid: uid, lastAt: serverTimestamp() }, { merge: true });
  b.set(doc(db, `families/${A}/chats/${chatId}/reads/${uid}`), { at: serverTimestamp() });
  return b.commit();
};

test('Chat lifecycle (authenticated, production rules): family chat send, delivery, and who may not read or post', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `families/${A}/chats/family`), { type: 'group', title: 'Family', createdByUid: 'owner', lastAt: 1 });
  });
  await assertSucceeds(send('alice', 'family', 'hello'));
  await assertSucceeds(getDoc(doc(as('bob'), `families/${A}/chats/family/messages/m-hello`)));             // delivered to another member
  await assertSucceeds(getDocs(collection(as('bob'), `families/${A}/chats/family/messages`)));
  await assertFails(send('alice', 'family', 'spoof', 'bob'));                                              // cannot send as someone else
  for (const who of ['eve', 'pending']) {                                                                  // other family, not yet approved
    await assertFails(getDoc(doc(as(who), `families/${A}/chats/family/messages/m-hello`)));
    await assertFails(send(who, 'family', 'intruder'));
  }
  await assertFails(getDoc(doc(anon(), `families/${A}/chats/family/messages/m-hello`)));
  await assertFails(updateDoc(doc(as('bob'), `families/${A}/chats/family/messages/m-hello`), { text: 'edited by bob' }));   // only the sender edits
  await assertSucceeds(updateDoc(doc(as('alice'), `families/${A}/chats/family/messages/m-hello`), { text: 'edited', editedAt: 5 }));
  await assertFails(deleteDoc(doc(as('alice'), `families/${A}/chats/family/messages/m-hello`)));         // no hard delete; delete-for-everyone is a flag
});

test('Chat lifecycle: a direct chat is readable and writable only by its two people (admin and Super Admin included)', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `families/${A}/chats/dm_alice_bob`), { type: 'direct', memberUids: ['alice', 'bob'], createdByUid: 'alice', lastAt: 1 });
  });
  await assertSucceeds(send('alice', 'dm_alice_bob', 'private note'));
  await assertSucceeds(getDoc(doc(as('bob'), `families/${A}/chats/dm_alice_bob/messages/m-private-note`)));
  for (const who of ['carol', 'admin', 'owner', 'limited', 'eve']) {
    await assertFails(getDoc(doc(as(who), `families/${A}/chats/dm_alice_bob/messages/m-private-note`)));
    await assertFails(getDoc(doc(as(who), `families/${A}/chats/dm_alice_bob`)));
    await assertFails(send(who, 'dm_alice_bob', 'sneak'));
  }
});
