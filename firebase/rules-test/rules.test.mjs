// Firestore rules tests. They run only in the local Firestore emulator with made-up data
// ("demo-familyhub" project), never against the real database.
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, collection, getDocs, query, where, writeBatch, runTransaction, orderBy, limit, serverTimestamp, Timestamp } from 'firebase/firestore';

let env;
const F = 'fam1';
const CODE = 'FH-ABC123';
const DM = 'dm_admin_member';

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-familyhub',
    firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});

after(async () => { await env?.cleanup(); });

// owner: Super Admin. admin: Family Admin. member: ordinary member. pending: asked to join. stranger: not in the family.
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `families/${F}`), { id: F, name: 'Test Family', ownerUid: 'owner', inviteCode: CODE, monthlyBudget: 50000 });
    await setDoc(doc(db, `families/${F}/members/owner`), { uid: 'owner', status: 'ACTIVE', role: 'OWNER' });
    await setDoc(doc(db, `families/${F}/members/admin`), { uid: 'admin', status: 'ACTIVE', isAdmin: true });
    await setDoc(doc(db, `families/${F}/members/member`), { uid: 'member', status: 'ACTIVE' });
    await setDoc(doc(db, `families/${F}/members/pending`), { uid: 'pending', status: 'PENDING_APPROVAL' });
    await setDoc(doc(db, `families/${F}/expenses/e1`), { title: 'Groceries', amountInr: 500, isDeleted: false });
    await setDoc(doc(db, `invites/${CODE}`), { familyId: F, familyName: 'Test Family', createdByUid: 'owner', updatedAt: 1 });
    await setDoc(doc(db, `users/member`), { uid: 'member', name: 'M', activeFamilyId: F });
    await setDoc(doc(db, `families/other/members/stranger`), { uid: 'stranger', status: 'ACTIVE' });
    await setDoc(doc(db, `families/other`), { id: 'other', name: 'Other', ownerUid: 'stranger', inviteCode: 'FH-ZZZ999' });
    // Chats: the family group, and a direct chat between "admin" and "member" (the owner is not in it).
    await setDoc(doc(db, `families/${F}/chats/family`), { type: 'group', title: 'Family', createdByUid: 'owner', lastAt: 1 });
    await setDoc(doc(db, `families/${F}/chats/family/messages/g1`), { senderUid: 'member', senderName: 'M', text: 'Hi all', at: 1, clientAt: 1 });
    await setDoc(doc(db, `families/${F}/chats/${DM}`), { type: 'direct', memberUids: ['admin', 'member'], createdByUid: 'admin', lastAt: 1 });
    await setDoc(doc(db, `families/${F}/chats/${DM}/messages/d1`), { senderUid: 'admin', senderName: 'A', text: 'Private', at: 1, clientAt: 1 });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

test('assistant history: each account can sync its own conversation with the same ID', async () => {
  const memberPath = 'users/member/aiChats/shared-id';
  const adminPath = 'users/admin/aiChats/shared-id';
  await assertSucceeds(setDoc(doc(as('member'), memberPath), { t: 'Member conversation', m: '[]', dev: 'web' }));
  await assertSucceeds(setDoc(doc(as('admin'), adminPath), { t: 'Admin conversation', m: '[]', dev: 'android' }));
  const memberCopy = await assertSucceeds(getDoc(doc(as('member'), memberPath)));
  const adminCopy = await assertSucceeds(getDoc(doc(as('admin'), adminPath)));
  if (memberCopy.data().t !== 'Member conversation' || adminCopy.data().t !== 'Admin conversation') {
    throw new Error('Assistant conversations crossed accounts');
  }
});

test('assistant history: family roles cannot read, list, overwrite or delete another user’s chat', async () => {
  const path = 'users/member/aiChats/private';
  await assertSucceeds(setDoc(doc(as('member'), path), { t: 'Private conversation', m: '[]' }));
  await assertFails(getDoc(doc(anon(), path)));
  await assertFails(getDoc(doc(as('owner'), path)));
  await assertFails(getDocs(collection(as('admin'), 'users/member/aiChats')));
  await assertFails(setDoc(doc(as('admin'), path), { t: 'Overwrite' }));
  await assertFails(deleteDoc(doc(as('owner'), path)));
});

test('encrypted task summary: only its owner can write, read or delete it; family admins, owners and strangers cannot', async () => {
  const path = 'users/member/private/taskSummary';
  await assertSucceeds(setDoc(doc(as('member'), path), { v: 1, i: 310000, s: 'c2FsdA==', n: 'bm9uY2U=', c: 'Y2lwaGVy', updatedAt: 1 }));
  await assertSucceeds(getDoc(doc(as('member'), path)));
  await assertFails(getDoc(doc(anon(), path)));
  await assertFails(getDoc(doc(as('admin'), path)));
  await assertFails(getDoc(doc(as('owner'), path)));
  await assertFails(setDoc(doc(as('admin'), path), { v: 1 }));
  await assertFails(deleteDoc(doc(as('owner'), path)));
  await assertSucceeds(deleteDoc(doc(as('member'), path)));
});

test('daily steps remain private to their owner and merging them preserves legacy activity and water', async () => {
  const path = 'users/member/activity/20261208';
  const own = doc(as('member'), path);
  await assertSucceeds(setDoc(own, { day: '20261208', steps: 395128, water: 4 }));
  await assertSucceeds(setDoc(own, { dailyStepCount: 1234, dailyStepGoal: 8000, stepsUpdatedAt: 1796716800000 }, { merge: true }));
  const row = (await assertSucceeds(getDoc(own))).data();
  if (row.steps !== 395128 || row.water !== 4 || row.dailyStepCount !== 1234) throw new Error('Activity fields were lost or mixed');
  for (const uid of ['admin', 'owner', 'stranger']) {
    const db = as(uid);
    await assertFails(getDoc(doc(db, path)));
    await assertFails(getDocs(collection(db, 'users/member/activity')));
    await assertFails(setDoc(doc(db, path), { dailyStepCount: 9999 }, { merge: true }));
  }
  await assertFails(getDoc(doc(anon(), path)));
});

test('step sharing updates the selected member card only and other families cannot read it', async () => {
  const path = `families/${F}/members/member`;
  const count = { dailyStepCount: 1234, dailyStepDate: '20261208', weeklyStepCount: 4321 };
  await assertSucceeds(updateDoc(doc(as('member'), path), count));
  await assertSucceeds(getDoc(doc(as('owner'), path)));
  await assertFails(getDoc(doc(as('stranger'), path)));
  await assertFails(updateDoc(doc(as('stranger'), path), count));
  const other = await assertSucceeds(getDoc(doc(as('stranger'), 'families/other/members/stranger')));
  if (other.data().dailyStepCount !== undefined) throw new Error('Steps leaked into another family');
});

// ---------- families ----------
test('signed out: cannot read a family', async () => {
  await assertFails(getDoc(doc(anon(), `families/${F}`)));
});
test('stranger: cannot read a family that is not theirs', async () => {
  await assertFails(getDoc(doc(as('stranger'), `families/${F}`)));
});
test('stranger: cannot list or search families (no browsing for invite codes)', async () => {
  await assertFails(getDocs(collection(as('stranger'), 'families')));
  await assertFails(getDocs(query(collection(as('stranger'), 'families'), where('inviteCode', '==', CODE))));
});
test('member: can read their family', async () => {
  await assertSucceeds(getDoc(doc(as('member'), `families/${F}`)));
});
test('pending: can read the family they asked to join', async () => {
  await assertSucceeds(getDoc(doc(as('pending'), `families/${F}`)));
});
test('member: cannot change who owns the family', async () => {
  await assertFails(updateDoc(doc(as('member'), `families/${F}`), { ownerUid: 'member' }));
});
test('family admin: can change settings but not hand over the family', async () => {
  await assertSucceeds(updateDoc(doc(as('admin'), `families/${F}`), { monthlyBudget: 60000 }));
  await assertFails(updateDoc(doc(as('admin'), `families/${F}`), { ownerUid: 'admin' }));
});

// ---------- invites ----------
test('anyone signed in: can look up one invite code', async () => {
  await assertSucceeds(getDoc(doc(as('stranger'), `invites/${CODE}`)));
});
test('signed out: cannot look up an invite code', async () => {
  await assertFails(getDoc(doc(anon(), `invites/${CODE}`)));
});
test('nobody: can list invite codes', async () => {
  await assertFails(getDocs(collection(as('stranger'), 'invites')));
  await assertFails(getDocs(collection(as('owner'), 'invites')));
});
test('admin: can create the invite for their own family code', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => deleteDoc(doc(ctx.firestore(), `invites/${CODE}`)));
  await assertSucceeds(setDoc(doc(as('admin'), `invites/${CODE}`), { familyId: F, familyName: 'Test Family', createdByUid: 'admin', updatedAt: 2 }));
});
test('member who is not an admin: cannot create or change an invite', async () => {
  await assertFails(setDoc(doc(as('member'), `invites/${CODE}`), { familyId: F, familyName: 'X', createdByUid: 'member', updatedAt: 2 }));
});
test('stranger: cannot point an invite at someone else\'s family', async () => {
  await assertFails(setDoc(doc(as('stranger'), 'invites/FH-NEW111'), { familyId: F, familyName: 'Test Family', createdByUid: 'stranger', updatedAt: 2 }));
});
test('admin: cannot make an invite whose code is not the family\'s code', async () => {
  await assertFails(setDoc(doc(as('owner'), 'invites/FH-WRONG1'), { familyId: F, familyName: 'Test Family', createdByUid: 'owner', updatedAt: 2 }));
});
test('invite: extra fields are refused', async () => {
  await assertFails(setDoc(doc(as('owner'), `invites/${CODE}`), { familyId: F, familyName: 'Test Family', createdByUid: 'owner', updatedAt: 2, secret: 'x' }));
});
test('invite: admins may update their existing family label without changing its family', async () => {
  await assertSucceeds(updateDoc(doc(as('admin'), `invites/${CODE}`), { familyName: 'Renamed family', updatedAt: 2 }));
  await assertFails(updateDoc(doc(as('stranger'), `invites/${CODE}`), { familyName: 'Other family', updatedAt: 3 }));
});
test('invite: an existing code cannot be reassigned to another family', async () => {
  // A fixture with a duplicate code still must not allow its existing mapping to change families.
  await env.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'families/other'), { inviteCode: CODE });
  });
  await assertFails(setDoc(doc(as('stranger'), `invites/${CODE}`), {
    familyId: 'other', familyName: 'Other', createdByUid: 'stranger', updatedAt: 2,
  }));
});
test('invite: an admin can rotate their family to a new unused code', async () => {
  const db = as('owner');
  const b = writeBatch(db);
  b.update(doc(db, `families/${F}`), { inviteCode: 'FH-ROTATE1' });
  b.set(doc(db, 'invites/FH-ROTATE1'), { familyId: F, familyName: 'Test Family', createdByUid: 'owner', updatedAt: 2 });
  b.delete(doc(db, `invites/${CODE}`));
  await assertSucceeds(b.commit());
});
test('new family: creating the family, its owner and its invite in one batch works', async () => {
  const db = as('newbie');
  const b = writeBatch(db);
  b.set(doc(db, 'families/fam2'), { id: 'fam2', name: 'New', ownerUid: 'newbie', inviteCode: 'FH-NEW222' });
  b.set(doc(db, 'families/fam2/members/newbie'), { uid: 'newbie', status: 'ACTIVE', role: 'OWNER' });
  b.set(doc(db, 'invites/FH-NEW222'), { familyId: 'fam2', familyName: 'New', createdByUid: 'newbie', updatedAt: 3 });
  await assertSucceeds(b.commit());
});

// ---------- joining ----------
test('joining: a person can ask to join (pending)', async () => {
  await assertSucceeds(setDoc(doc(as('joiner'), `families/${F}/members/joiner`), { uid: 'joiner', status: 'PENDING_APPROVAL' }));
});
test('joining: the Android pending-member fields are accepted without admin privileges', async () => {
  await assertSucceeds(setDoc(doc(as('joiner'), `families/${F}/members/joiner`), {
    uid: 'joiner', familyId: F, name: 'New member', relation: 'Member',
    status: 'PENDING_APPROVAL', role: 'ADULT', isAdmin: false,
    canEditFinance: false, canViewPrivateDocs: false, child: false, guardians: [], perms: {},
  }));
});
test('joining: pending membership cannot request admin privileges', async () => {
  const pending = { uid: 'joiner', status: 'PENDING_APPROVAL', role: 'ADULT' };
  const member = doc(as('joiner'), `families/${F}/members/joiner`);
  await assertFails(setDoc(member, { ...pending, isAdmin: true }));
  await assertFails(setDoc(member, { ...pending, isAdmin: 'true' }));
});
test('joining: pending membership accepts only non-owner roles', async () => {
  const pending = { uid: 'joiner', status: 'PENDING_APPROVAL', isAdmin: false };
  const member = doc(as('joiner'), `families/${F}/members/joiner`);
  await assertFails(setDoc(member, { ...pending, role: 'OWNER' }));
  await assertFails(setDoc(member, { ...pending, role: 'ADMIN' }));
  await assertFails(setDoc(member, { ...pending, role: true }));
});
test('joining: existing pending members cannot add elevated privileges later', async () => {
  const member = doc(as('pending'), `families/${F}/members/pending`);
  await assertFails(updateDoc(member, { isAdmin: true }));
  await assertFails(updateDoc(member, { role: 'OWNER' }));
});
test('joining: a person cannot make themselves an active member', async () => {
  await assertFails(setDoc(doc(as('joiner'), `families/${F}/members/joiner`), { uid: 'joiner', status: 'ACTIVE' }));
});
test('pending: cannot approve themselves', async () => {
  await assertFails(updateDoc(doc(as('pending'), `families/${F}/members/pending`), { status: 'ACTIVE' }));
});
test('pending: cannot read shared entries before approval', async () => {
  await assertFails(getDoc(doc(as('pending'), `families/${F}/expenses/e1`)));
});

// ---------- roles ----------
test('family admin: can approve a member', async () => {
  await assertSucceeds(updateDoc(doc(as('admin'), `families/${F}/members/pending`), { status: 'ACTIVE' }));
});
test('family admin: cannot make someone an admin', async () => {
  await assertFails(updateDoc(doc(as('admin'), `families/${F}/members/member`), { isAdmin: true }));
});
test('member: cannot make themselves an admin', async () => {
  await assertFails(updateDoc(doc(as('member'), `families/${F}/members/member`), { isAdmin: true }));
});
test('super admin: can make a member a family admin', async () => {
  await assertSucceeds(updateDoc(doc(as('owner'), `families/${F}/members/member`), { isAdmin: true }));
});
test('family admin: cannot remove the super admin', async () => {
  await assertFails(deleteDoc(doc(as('admin'), `families/${F}/members/owner`)));
});

// ---------- shared entries ----------
test('member: can add and edit shared entries', async () => {
  await assertSucceeds(setDoc(doc(as('member'), `families/${F}/expenses/e2`), { title: 'Fuel', amountInr: 900 }));
  await assertSucceeds(updateDoc(doc(as('member'), `families/${F}/expenses/e1`), { isDeleted: true }));
});
test('member: cannot delete shared entries for good', async () => {
  await assertFails(deleteDoc(doc(as('member'), `families/${F}/expenses/e1`)));
});
test('admin: can delete shared entries for good', async () => {
  await assertSucceeds(deleteDoc(doc(as('admin'), `families/${F}/expenses/e1`)));
});
test('stranger: cannot read or write shared entries', async () => {
  await assertFails(getDoc(doc(as('stranger'), `families/${F}/expenses/e1`)));
  await assertFails(setDoc(doc(as('stranger'), `families/${F}/expenses/e9`), { title: 'x' }));
});

// The assistant's category change writes exactly these fields (Recategorize plan), and Undo writes them back.
const CATEGORY_CHANGE = { category: 'Shopping', subcategory: 'None', updatedAt: 2 };
test('assistant category change: an approved member can change an entry\'s category and change it back', async () => {
  await assertSucceeds(updateDoc(doc(as('member'), `families/${F}/expenses/e1`), CATEGORY_CHANGE));
  await assertSucceeds(updateDoc(doc(as('member'), `families/${F}/expenses/e1`), { category: 'Groceries', subcategory: 'None', updatedAt: 3 }));
});
test('assistant category change: a pending member, a stranger or someone signed out cannot', async () => {
  await assertFails(updateDoc(doc(as('pending'), `families/${F}/expenses/e1`), CATEGORY_CHANGE));
  await assertFails(updateDoc(doc(as('stranger'), `families/${F}/expenses/e1`), CATEGORY_CHANGE));
  await assertFails(updateDoc(doc(anon(), `families/${F}/expenses/e1`), CATEGORY_CHANGE));
});
test('assistant category change: an "Only me" entry can be changed by its owner only', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `users/member/expenses/p1`), { title: 'Gift', amountInr: 900, category: 'Other' });
  });
  await assertSucceeds(updateDoc(doc(as('member'), `users/member/expenses/p1`), CATEGORY_CHANGE));
  await assertFails(updateDoc(doc(as('owner'), `users/member/expenses/p1`), CATEGORY_CHANGE));
});

// ---------- private records ----------
test('Only me records: nobody else can read them, not even the super admin', async () => {
  await assertSucceeds(getDoc(doc(as('member'), 'users/member')));
  await assertFails(getDoc(doc(as('owner'), 'users/member')));
  await assertFails(getDoc(doc(as('owner'), 'users/member/records/r1')));
});

// ---------- family chat ----------
test('chat: family members can read the family group chat', async () => {
  await assertSucceeds(getDoc(doc(as('member'), `families/${F}/chats/family/messages/g1`)));
  await assertSucceeds(getDocs(query(collection(as('owner'), `families/${F}/chats/family/messages`), orderBy('clientAt', 'desc'), limit(60))));
});
test('chat: pending members and strangers cannot read the family group chat', async () => {
  await assertFails(getDoc(doc(as('pending'), `families/${F}/chats/family/messages/g1`)));
  await assertFails(getDoc(doc(as('stranger'), `families/${F}/chats/family/messages/g1`)));
});
test('chat: the two people in a direct chat can read it', async () => {
  await assertSucceeds(getDoc(doc(as('admin'), `families/${F}/chats/${DM}/messages/d1`)));
  await assertSucceeds(getDoc(doc(as('member'), `families/${F}/chats/${DM}`)));
});
test('chat: nobody else can read a direct chat, not even the super admin', async () => {
  await assertFails(getDoc(doc(as('owner'), `families/${F}/chats/${DM}`)));
  await assertFails(getDoc(doc(as('owner'), `families/${F}/chats/${DM}/messages/d1`)));
  await assertFails(getDocs(collection(as('owner'), `families/${F}/chats/${DM}/messages`)));
});
test('chat: a person can list only the direct chats they are in', async () => {
  await assertSucceeds(getDocs(query(collection(as('member'), `families/${F}/chats`), where('memberUids', 'array-contains', 'member'))));
  await assertFails(getDocs(query(collection(as('owner'), `families/${F}/chats`), where('memberUids', 'array-contains', 'member'))));
  await assertFails(getDocs(collection(as('owner'), `families/${F}/chats`)));
});
test('chat: sending a message as yourself works; as someone else does not', async () => {
  await assertSucceeds(setDoc(doc(as('member'), `families/${F}/chats/${DM}/messages/d2`), { senderUid: 'member', senderName: 'M', text: 'Hello', at: 2, clientAt: 2 }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/chats/${DM}/messages/d3`), { senderUid: 'admin', senderName: 'A', text: 'Fake', at: 2, clientAt: 2 }));
});
test('chat: the super admin cannot post into a direct chat they are not in', async () => {
  await assertFails(setDoc(doc(as('owner'), `families/${F}/chats/${DM}/messages/d4`), { senderUid: 'owner', senderName: 'O', text: 'Hi', at: 2, clientAt: 2 }));
});
test('chat: messages longer than 4000 characters or empty are refused', async () => {
  await assertFails(setDoc(doc(as('member'), `families/${F}/chats/family/messages/g2`), { senderUid: 'member', senderName: 'M', text: 'x'.repeat(4001), at: 2, clientAt: 2 }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/chats/family/messages/g3`), { senderUid: 'member', senderName: 'M', text: '', at: 2, clientAt: 2 }));
});
test('chat: the sender can edit or delete for everyone; others cannot', async () => {
  await assertSucceeds(updateDoc(doc(as('member'), `families/${F}/chats/family/messages/g1`), { text: 'Hi everyone', editedAt: 3 }));
  await assertSucceeds(updateDoc(doc(as('member'), `families/${F}/chats/family/messages/g1`), { text: '', deletedForAll: true, editedAt: 4 }));
  await assertFails(updateDoc(doc(as('owner'), `families/${F}/chats/family/messages/g1`), { text: 'Changed by someone else' }));
});
test('chat: nobody can remove a message for good', async () => {
  await assertFails(deleteDoc(doc(as('member'), `families/${F}/chats/family/messages/g1`)));
  await assertFails(deleteDoc(doc(as('owner'), `families/${F}/chats/family/messages/g1`)));
});
test('chat: anyone in the chat may set only their own reaction', async () => {
  await assertSucceeds(updateDoc(doc(as('owner'), `families/${F}/chats/family/messages/g1`), { 'reactions.owner': '👍' }));
  await assertFails(updateDoc(doc(as('owner'), `families/${F}/chats/family/messages/g1`), { 'reactions.member': '👍' }));
});
// ---------- section permissions (28 Nov) ----------
async function restrict(uid, perms) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `families/${F}/members/${uid}`), { uid, status: 'ACTIVE', perms });
    await setDoc(doc(db, `families/${F}/items/doc1`), { type: 'document', title: 'Passport' });
    await setDoc(doc(db, `families/${F}/items/h1`), { type: 'health', title: 'BP' });
    await setDoc(doc(db, `families/${F}/items/sub1`), { type: 'subscription', title: 'Netflix' });
  });
}
test('perms: nobody restricted → everything works as before (whole collections)', async () => {
  await restrict('member', {});
  await assertSucceeds(getDocs(collection(as('member'), `families/${F}/items`)));
  await assertSucceeds(getDocs(collection(as('member'), `families/${F}/expenses`)));
  await assertSucceeds(setDoc(doc(as('member'), `families/${F}/items/new1`), { type: 'health', title: 'x' }));
});
test('perms: "None" for Health hides health items, even by id', async () => {
  await restrict('member', { health: 'none' });
  await assertFails(getDoc(doc(as('member'), `families/${F}/items/h1`)));
  await assertSucceeds(getDoc(doc(as('member'), `families/${F}/items/doc1`)));
  await assertFails(setDoc(doc(as('member'), `families/${F}/items/h2`), { type: 'health', title: 'x' }));
});
test('perms: restricted editors can check a new ID and atomically create only an allowed item type', async () => {
  await restrict('member', { health: 'none', finance: 'edit' });
  const db = as('member'), target = doc(db, `families/${F}/items/web-new-subscription`);
  await assertSucceeds(runTransaction(db, async transaction => {
    const snapshot = await transaction.get(target);
    if (snapshot.exists()) throw new Error('The new ID must be absent');
    transaction.set(target, { type: 'subscription', title: 'Reviewed recurring payment', amountInr: 299 });
  }));
  await assertFails(getDoc(doc(db, `families/${F}/items/h1`)));
  await assertFails(getDocs(collection(db, `families/${F}/items`)));
  await assertFails(runTransaction(db, async transaction => {
    const forbidden = doc(db, `families/${F}/items/new-health`);
    await transaction.get(forbidden);
    transaction.set(forbidden, { type: 'health', title: 'Forbidden type' });
  }));
  // The absence check conveys no edit authority: View and None still cannot create.
  for (const level of ['view', 'none']) {
    await restrict('member', { health: 'none', finance: level });
    const missing = doc(db, `families/${F}/items/forbidden-finance-${level}`);
    await assertSucceeds(getDoc(missing));
    await assertFails(runTransaction(db, async transaction => {
      await transaction.get(missing);
      transaction.set(missing, { type: 'subscription', title: 'Forbidden creation' });
    }));
  }
});
test('perms: reviewed multi-record transactions keep rule lookups within the access-call limit', async () => {
  await restrict('member', { health: 'none', finance: 'edit' });
  await env.withSecurityRulesDisabled(async ctx => {
    const seedDb = ctx.firestore();
    await Promise.all(Array.from({ length: 25 }, (_, index) => setDoc(doc(seedDb, `families/${F}/items/history-${index}`), { type: 'subscription', title: `Source ${index}` })));
  });
  const db = as('member');
  await assertSucceeds(runTransaction(db, async transaction => {
    for (let index = 0; index < 25; index++) await transaction.get(doc(db, `families/${F}/items/history-${index}`));
    const target = doc(db, `families/${F}/items/reviewed-target`);
    if ((await transaction.get(target)).exists()) throw new Error('Target already exists');
    transaction.set(target, { type: 'subscription', title: 'Reviewed result' });
  }));
});
test('perms: missing-item checks require active membership in the exact family', async () => {
  for (const uid of ['pending', 'stranger']) await assertFails(getDoc(doc(as(uid), `families/${F}/items/not-created`)));
  await assertFails(getDoc(doc(anon(), `families/${F}/items/not-created`)));
  await assertFails(getDoc(doc(as('member'), 'families/other/items/not-created')));
});
test('perms: a restricted person cannot read the whole items list, but can load allowed kinds', async () => {
  await restrict('member', { health: 'none' });
  await assertFails(getDocs(collection(as('member'), `families/${F}/items`)));
  await assertSucceeds(getDocs(query(collection(as('member'), `families/${F}/items`), where('type', 'in', ['document', 'subscription', 'vault']))));
  await assertSucceeds(getDocs(query(collection(as('member'), `families/${F}/items`), where('type', '==', 'document'))));
  await assertFails(getDocs(query(collection(as('member'), `families/${F}/items`), where('type', 'in', ['document', 'health']))));
});
test('perms: "View" lets people read but not change', async () => {
  await restrict('member', { finance: 'view', documents: 'view' });
  await assertSucceeds(getDoc(doc(as('member'), `families/${F}/expenses/e1`)));
  await assertFails(updateDoc(doc(as('member'), `families/${F}/expenses/e1`), { title: 'changed' }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/expenses/e2`), { title: 'new', amountInr: 1 }));
  await assertSucceeds(getDoc(doc(as('member'), `families/${F}/items/doc1`)));
  await assertFails(updateDoc(doc(as('member'), `families/${F}/items/doc1`), { title: 'changed' }));
  await assertFails(updateDoc(doc(as('member'), `families/${F}/items/sub1`), { title: 'changed' }));
});
test('perms: an item cannot be moved into a section the person may not edit', async () => {
  await restrict('member', { health: 'view' });
  await assertSucceeds(updateDoc(doc(as('member'), `families/${F}/items/doc1`), { title: 'Passport 2' }));
  await assertFails(updateDoc(doc(as('member'), `families/${F}/items/doc1`), { type: 'health' }));
});
test('perms: whole sections (Calendar, Finance, Tasks, Travel) follow the same levels', async () => {
  await restrict('member', { calendar: 'none', travel: 'none' });
  await assertFails(getDocs(collection(as('member'), `families/${F}/events`)));
  await assertFails(getDocs(collection(as('member'), `families/${F}/trips`)));
  await assertSucceeds(getDocs(collection(as('member'), `families/${F}/expenses`)));
  await assertSucceeds(getDocs(collection(as('member'), `families/${F}/tasks`)));
});
test('perms: Chat "None" hides the family chat; "View" reads but cannot send', async () => {
  await restrict('member', { chat: 'none' });
  await assertFails(getDoc(doc(as('member'), `families/${F}/chats/family/messages/g1`)));
  await restrict('member', { chat: 'view' });
  await assertSucceeds(getDoc(doc(as('member'), `families/${F}/chats/family/messages/g1`)));
  await assertFails(setDoc(doc(as('member'), `families/${F}/chats/family/messages/n1`), { senderUid: 'member', senderName: 'M', text: 'hi', at: 1, clientAt: 1 }));
});
test('perms: Chat "None" also hides family and direct-chat metadata', async () => {
  await restrict('member', { chat: 'none' });
  await assertFails(getDoc(doc(as('member'), `families/${F}/chats/family`)));
  await assertFails(getDoc(doc(as('member'), `families/${F}/chats/${DM}`)));
  await assertFails(getDoc(doc(as('member'), `families/${F}/chats/dm_member_owner`)));
});
test('perms: Chat "View" permits metadata for the family and the member\'s direct chats', async () => {
  await restrict('member', { chat: 'view' });
  await assertSucceeds(getDoc(doc(as('member'), `families/${F}/chats/family`)));
  await assertSucceeds(getDoc(doc(as('member'), `families/${F}/chats/${DM}`)));
  await assertSucceeds(getDoc(doc(as('member'), `families/${F}/chats/dm_member_owner`)));
});
test('perms: Chat "None" and "View" cannot upload attachment parts', async () => {
  for (const level of ['none', 'view']) {
    await restrict('member', { chat: level });
    for (const chatId of ['family', DM]) {
      await assertFails(setDoc(doc(as('member'), `families/${F}/chats/${chatId}/parts/denied_0`), {
        senderUid: 'member', data: 'AAAA', at: 1,
      }));
    }
  }
});
test('perms: Chat "Edit" permits attachment parts in the member\'s chats', async () => {
  await restrict('member', { chat: 'edit' });
  for (const chatId of ['family', DM]) {
    await assertSucceeds(setDoc(doc(as('member'), `families/${F}/chats/${chatId}/parts/allowed_0`), {
      senderUid: 'member', data: 'AAAA', at: 1,
    }));
  }
});
test('perms: admins always have full access and set access for others; nobody changes their own', async () => {
  await restrict('admin', { health: 'none' });
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), `families/${F}/members/admin`), { uid: 'admin', status: 'ACTIVE', isAdmin: true, perms: { health: 'none' } }); });
  await assertSucceeds(getDoc(doc(as('admin'), `families/${F}/items/h1`)));
  await assertSucceeds(getDocs(collection(as('admin'), `families/${F}/items`)));
  await restrict('member', { health: 'none' });
  await assertSucceeds(updateDoc(doc(as('admin'), `families/${F}/members/member`), { perms: { health: 'view' }, canEditFinance: true }));
  await assertFails(updateDoc(doc(as('member'), `families/${F}/members/member`), { perms: {} }));
  await assertFails(updateDoc(doc(as('member'), `families/${F}/members/member`), { canEditFinance: false }));
});

// ---------- memory photos, comments and reactions (28 Nov) ----------
test('memories: photo parts — members with access add and read; nobody changes them; others cannot', async () => {
  const part = { ownerUid: 'member', memoryId: 'm1', data: 'QUJD', at: 1 };
  await assertSucceeds(setDoc(doc(as('member'), `families/${F}/memoryParts/p_0`), part));
  await assertSucceeds(getDoc(doc(as('admin'), `families/${F}/memoryParts/p_0`)));
  await assertFails(updateDoc(doc(as('member'), `families/${F}/memoryParts/p_0`), { data: 'WFla' }));
  await assertFails(setDoc(doc(as('admin'), `families/${F}/memoryParts/p_1`), { ...part }));
  await assertFails(getDoc(doc(as('stranger'), `families/${F}/memoryParts/p_0`)));
  await assertFails(setDoc(doc(as('member'), `families/${F}/memoryParts/p_2`), { ...part, extra: 1 }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/memoryParts/p_3`), { ...part, data: 'x'.repeat(850001) }));
  await assertSucceeds(deleteDoc(doc(as('admin'), `families/${F}/memoryParts/p_0`)));
});
test('memories: Memories "None" or "View" limits photos', async () => {
  await restrict('member', { memories: 'view' });
  await assertFails(setDoc(doc(as('member'), `families/${F}/memoryParts/v_0`), { ownerUid: 'member', memoryId: 'm1', data: 'QUJD', at: 1 }));
  await restrict('member', { memories: 'none' });
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), `families/${F}/memoryParts/q_0`), { ownerUid: 'admin', memoryId: 'm1', data: 'QUJD', at: 1 }); });
  await assertFails(getDoc(doc(as('member'), `families/${F}/memoryParts/q_0`)));
});
test('memories: comments and one reaction per person', async () => {
  const c = { memoryId: 'm1', uid: 'member', name: 'M', kind: 'comment', text: 'Lovely', clientAt: 1, at: 1 };
  await assertSucceeds(setDoc(doc(as('member'), `families/${F}/memoryNotes/c1`), c));
  await assertFails(setDoc(doc(as('member'), `families/${F}/memoryNotes/c2`), { ...c, uid: 'admin' }));
  await assertFails(updateDoc(doc(as('admin'), `families/${F}/memoryNotes/c1`), { text: 'changed' }));
  await assertSucceeds(setDoc(doc(as('member'), `families/${F}/memoryNotes/m1_member_r`), { ...c, kind: 'reaction', text: '❤️' }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/memoryNotes/m1_admin_r`), { ...c, kind: 'reaction', text: '❤️' }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/memoryNotes/c3`), { ...c, kind: 'other' }));
  await assertSucceeds(deleteDoc(doc(as('admin'), `families/${F}/memoryNotes/c1`)));
  await assertFails(getDoc(doc(as('stranger'), `families/${F}/memoryNotes/m1_member_r`)));
  await restrict('member', { memories: 'view' });
  await assertSucceeds(setDoc(doc(as('member'), `families/${F}/memoryNotes/c4`), c));
});

// ---------- chat attachments and typing (28 Nov) ----------
const att = { id: 'a1', kind: 'photo', name: 'photo.jpg', mime: 'image/jpeg', size: 1200, parts: 1, w: 10, h: 10 };
const amsg = { senderUid: 'member', senderName: 'M', text: '📷 Photo', at: 2, clientAt: 2, attachment: att };
test('chat attachment: a member can send a photo (description plus its part) in the family chat', async () => {
  const db = as('member');
  const b = writeBatch(db);
  b.set(doc(db, `families/${F}/chats/family/parts/a1_0`), { senderUid: 'member', data: 'AAAA', at: 2 });
  b.set(doc(db, `families/${F}/chats/family/messages/m-a1`), amsg);
  await assertSucceeds(b.commit());
  await assertSucceeds(getDoc(doc(as('owner'), `families/${F}/chats/family/parts/a1_0`)));
});
test('chat attachment: parts of a direct chat are private to its two people (admins included)', async () => {
  await assertSucceeds(setDoc(doc(as('admin'), `families/${F}/chats/${DM}/parts/x_0`), { senderUid: 'admin', data: 'AAAA', at: 1 }));
  await assertSucceeds(getDoc(doc(as('member'), `families/${F}/chats/${DM}/parts/x_0`)));
  await assertFails(getDoc(doc(as('owner'), `families/${F}/chats/${DM}/parts/x_0`)));
  await assertFails(getDoc(doc(as('stranger'), `families/${F}/chats/family/parts/x_0`)));
  await assertFails(setDoc(doc(as('owner'), `families/${F}/chats/${DM}/parts/y_0`), { senderUid: 'owner', data: 'AAAA', at: 1 }));
});
test('chat attachment: a part cannot pretend to be someone else, carry extra fields, be too big or change', async () => {
  const p = (id) => doc(as('member'), `families/${F}/chats/family/parts/${id}`);
  await assertFails(setDoc(p('b_0'), { senderUid: 'owner', data: 'AAAA', at: 1 }));
  await assertFails(setDoc(p('b_1'), { senderUid: 'member', data: 'AAAA', at: 1, extra: true }));
  await assertFails(setDoc(p('b_2'), { senderUid: 'member', data: 'A'.repeat(850001), at: 1 }));
  await assertFails(setDoc(p('b_3'), { senderUid: 'member', data: '', at: 1 }));
  await assertSucceeds(setDoc(p('b_4'), { senderUid: 'member', data: 'AAAA', at: 1 }));
  await assertFails(updateDoc(p('b_4'), { data: 'BBBB' }));
  await assertFails(deleteDoc(doc(as('owner'), `families/${F}/chats/family/parts/b_4`)));
  await assertSucceeds(deleteDoc(p('b_4')));
  await assertFails(setDoc(doc(as('pending'), `families/${F}/chats/family/parts/b_5`), { senderUid: 'pending', data: 'AAAA', at: 1 }));
});
test('chat attachment: the description is checked (kind, size, parts, fields)', async () => {
  const m = (id, a) => setDoc(doc(as('member'), `families/${F}/chats/family/messages/${id}`), { ...amsg, attachment: a });
  await assertSucceeds(m('ok1', { ...att, kind: 'voice', durationMs: 4000, wave: [1, 2, 3] }));
  await assertSucceeds(m('ok2', { ...att, kind: 'file', name: 'policy.pdf', mime: 'application/pdf', parts: 8, size: 4800000 }));
  await assertFails(m('bad1', { ...att, kind: 'video' }));
  await assertFails(m('bad2', { ...att, parts: 9 }));
  await assertFails(m('bad3', { ...att, size: 6000000 }));
  await assertFails(m('bad4', { ...att, url: 'https://example.com/x' }));
  await assertFails(m('bad5', 'not a map'));
  await assertFails(m('bad6', { ...att, wave: Array(65).fill(1) }));
});
test('chat typing: each person sets only their own "typing" time; only people in the chat see it', async () => {
  await assertSucceeds(setDoc(doc(as('member'), `families/${F}/chats/family/typing/member`), { at: serverTimestamp() }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/chats/family/typing/owner`), { at: serverTimestamp() }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/chats/family/typing/member`), { at: serverTimestamp(), text: 'secret draft' }));
  await assertSucceeds(getDoc(doc(as('owner'), `families/${F}/chats/family/typing/member`)));
  await assertFails(getDoc(doc(as('owner'), `families/${F}/chats/${DM}/typing/admin`)));
  await assertFails(getDoc(doc(as('stranger'), `families/${F}/chats/family/typing/member`)));
  await assertSucceeds(deleteDoc(doc(as('member'), `families/${F}/chats/family/typing/member`)));
});

// ---------- group calls (28 Nov) ----------
const gcBase = { hostUid: 'member', hostName: 'M', type: 'video', memberUids: ['member', 'admin', 'owner'], names: { member: 'M', admin: 'A', owner: 'O' }, joined: ['member'], state: 'open', clientAt: 1 };
const gcPath = `families/${F}/groupcalls/g1`;
const startGc = () => setDoc(doc(as('member'), gcPath), gcBase);
test('group call: a member can start one with up to 3 other active members', async () => {
  await assertSucceeds(startGc());
  await assertFails(setDoc(doc(as('member'), `families/${F}/groupcalls/g2`), { ...gcBase, memberUids: ['member', 'admin', 'owner', 'x', 'y'] }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/groupcalls/g3`), { ...gcBase, memberUids: ['member', 'pending'] }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/groupcalls/g4`), { ...gcBase, hostUid: 'owner' }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/groupcalls/g5`), { ...gcBase, joined: ['member', 'admin'] }));
  await assertFails(setDoc(doc(as('stranger'), `families/${F}/groupcalls/g6`), { ...gcBase, hostUid: 'stranger', memberUids: ['stranger', 'member'], joined: ['stranger'] }));
});
test('group call: only invited people can see it', async () => {
  await startGc();
  await assertSucceeds(getDoc(doc(as('admin'), gcPath)));
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), `families/${F}/members/other`), { uid: 'other', status: 'ACTIVE' }); });
  await assertFails(getDoc(doc(as('other'), gcPath)));
  await assertFails(getDoc(doc(as('stranger'), gcPath)));
});
test('group call: each person joins or leaves only themselves', async () => {
  await startGc();
  const g = (u) => doc(as(u), gcPath);
  await assertSucceeds(updateDoc(g('admin'), { joined: ['member', 'admin'] }));
  await assertFails(updateDoc(g('admin'), { joined: ['member', 'admin', 'owner'] }));
  await assertFails(updateDoc(g('admin'), { joined: ['admin'] }));
  await assertSucceeds(updateDoc(g('admin'), { joined: ['member'] }));
  await assertFails(updateDoc(g('admin'), { joined: ['member', 'admin'], state: 'open', type: 'audio' }));
});
test('group call: the host can end it; others only when nobody else is left', async () => {
  await startGc();
  await assertSucceeds(updateDoc(doc(as('admin'), gcPath), { joined: ['member', 'admin'] }));
  await assertFails(updateDoc(doc(as('admin'), gcPath), { state: 'ended', endedAt: 2 }));
  await assertSucceeds(updateDoc(doc(as('member'), gcPath), { joined: ['admin'] }));
  await assertSucceeds(updateDoc(doc(as('admin'), gcPath), { state: 'ended', endedAt: 3 }));
  await assertFails(updateDoc(doc(as('owner'), gcPath), { joined: ['admin', 'owner'] }));
});
test('group call: connection details are private to the pair', async () => {
  await startGc();
  const sig = { from: 'member', to: 'admin', type: 'offer', sdp: 'v=0', nonce: 'n1', at: 1 };
  await assertSucceeds(setDoc(doc(as('member'), `${gcPath}/signal/member__admin__offer`), sig));
  await assertSucceeds(getDoc(doc(as('admin'), `${gcPath}/signal/member__admin__offer`)));
  await assertFails(getDoc(doc(as('owner'), `${gcPath}/signal/member__admin__offer`)));
  await assertFails(setDoc(doc(as('member'), `${gcPath}/signal/admin__member__offer`), { ...sig, from: 'admin', to: 'member' }));
  await assertFails(setDoc(doc(as('member'), `${gcPath}/signal/member__owner__offer`), { ...sig, to: 'owner' , extra: 1 }));
  await assertFails(setDoc(doc(as('member'), `${gcPath}/signal/x`), sig));
  await assertFails(setDoc(doc(as('member'), `${gcPath}/signal/member__stranger__offer`), { ...sig, to: 'stranger' }));
});

test('chat: a poll needs 2 to 6 answers', async () => {
  const base = { senderUid: 'member', senderName: 'M', text: 'Dinner?', at: 2, clientAt: 2 };
  await assertSucceeds(setDoc(doc(as('member'), `families/${F}/chats/family/messages/p1`), { ...base, pollOptions: ['Pizza', 'Dosa'] }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/chats/family/messages/p2`), { ...base, pollOptions: ['Only one'] }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/chats/family/messages/p3`), { ...base, pollOptions: ['1', '2', '3', '4', '5', '6', '7'] }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/chats/family/messages/p4`), { ...base, pollOptions: 'Pizza' }));
});
test('chat: each person votes only for themselves, and only for a real answer', async () => {
  await assertSucceeds(setDoc(doc(as('member'), `families/${F}/chats/family/messages/p1`), { senderUid: 'member', senderName: 'M', text: 'Dinner?', at: 2, clientAt: 2, pollOptions: ['Pizza', 'Dosa'] }));
  const poll = doc(as('owner'), `families/${F}/chats/family/messages/p1`);
  await assertSucceeds(updateDoc(poll, { 'votes.owner': 1 }));
  await assertFails(updateDoc(poll, { 'votes.member': 0 }));
  await assertFails(updateDoc(poll, { 'votes.owner': 5 }));
  await assertFails(updateDoc(poll, { 'votes.owner': 'Pizza' }));
  await assertSucceeds(updateDoc(poll, { 'votes.owner': deleteField() }));
  await assertFails(updateDoc(poll, { pollOptions: ['Pizza', 'Dosa', 'Burger'] }));
  await assertFails(updateDoc(doc(as('owner'), `families/${F}/chats/family/messages/g1`), { 'votes.owner': 0 }));
});
test('chat: newly created group and direct conversations require editor rights and an authentic creator', async () => {
  const family = `families/${F}/chats/family`;
  await env.withSecurityRulesDisabled(async ctx => { await deleteDoc(doc(ctx.firestore(), family)); });
  await assertSucceeds(setDoc(doc(as('member'), family), {
    type: 'group', title: 'Family', createdByUid: 'member', lastAt: 5,
  }));
  await assertFails(setDoc(doc(as('owner'), `families/${F}/chats/dm_member_owner`), {
    type: 'direct', memberUids: ['member', 'owner'], createdByUid: 'member', lastAt: 5,
  }));
  await restrict('member', { chat: 'view' });
  await assertFails(setDoc(doc(as('member'), `families/${F}/chats/dm_member_owner`), {
    type: 'direct', memberUids: ['member', 'owner'], createdByUid: 'member', lastAt: 5,
  }));
  await assertSucceeds(getDoc(doc(as('member'), family)));
});
test('chat: private typing, read receipts and attachments cannot leak to nonparticipants', async () => {
  for (const type of ['typing', 'reads', 'parts']) {
    const path = `families/${F}/chats/${DM}/${type}/member`;
    await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), path), { at: 2, senderUid: 'member', data: 'AAAA' }); });
    await assertSucceeds(getDoc(doc(as('member'), path)));
    await assertFails(getDoc(doc(as('owner'), path)));
    await assertFails(getDocs(collection(as('owner'), `families/${F}/chats/${DM}/${type}`)));
  }
});
test('chat: a person outside a direct chat cannot vote in it', async () => {
  await assertSucceeds(setDoc(doc(as('member'), `families/${F}/chats/${DM}/messages/p5`), { senderUid: 'member', senderName: 'M', text: 'Movie?', at: 2, clientAt: 2, pollOptions: ['Yes', 'No'] }));
  await assertFails(updateDoc(doc(as('owner'), `families/${F}/chats/${DM}/messages/p5`), { 'votes.owner': 0 }));
  await assertSucceeds(updateDoc(doc(as('admin'), `families/${F}/chats/${DM}/messages/p5`), { 'votes.admin': 0 }));
});
test('chat: starting a direct chat with another active member works, and with yourself left out does not', async () => {
  await assertSucceeds(setDoc(doc(as('owner'), `families/${F}/chats/dm_member_owner`), { type: 'direct', memberUids: ['member', 'owner'], createdByUid: 'owner', lastAt: 5 }));
  await assertFails(setDoc(doc(as('owner'), `families/${F}/chats/dm_admin_member2`), { type: 'direct', memberUids: ['admin', 'member'], createdByUid: 'owner', lastAt: 5 }));
});
test('chat: a direct chat with someone still pending is refused', async () => {
  await assertFails(setDoc(doc(as('member'), `families/${F}/chats/dm_member_pending`), { type: 'direct', memberUids: ['member', 'pending'], createdByUid: 'member', lastAt: 5 }));
});
test('chat: looking up a direct chat that does not exist yet works only for its own people', async () => {
  await assertSucceeds(getDoc(doc(as('owner'), `families/${F}/chats/dm_admin_owner`)));
  await assertFails(getDoc(doc(as('member'), `families/${F}/chats/dm_admin_owner`)));
});
test('chat: read markers: each person sets only their own', async () => {
  await assertSucceeds(setDoc(doc(as('member'), `families/${F}/chats/${DM}/reads/member`), { at: 9 }));
  await assertFails(setDoc(doc(as('member'), `families/${F}/chats/${DM}/reads/admin`), { at: 9 }));
  await assertFails(getDoc(doc(as('owner'), `families/${F}/chats/${DM}/reads/member`)));
});
test('chat: sending updates the preview only as yourself', async () => {
  await assertSucceeds(updateDoc(doc(as('member'), `families/${F}/chats/family`), { lastText: 'Hello', lastSenderUid: 'member', lastAt: 6 }));
  await assertFails(updateDoc(doc(as('member'), `families/${F}/chats/family`), { lastText: 'Hello', lastSenderUid: 'owner', lastAt: 6 }));
  await assertFails(updateDoc(doc(as('member'), `families/${F}/chats/${DM}`), { memberUids: ['member', 'owner'] }));
});

// ---------- one-to-one calls (Beta) ----------
// "admin" calls "member"; the owner (Super Admin) is not in the call and must not see it.
const callData = (over = {}) => ({
  callerUid: 'admin', calleeUid: 'member', callerName: 'Asha', calleeName: 'Meera',
  memberUids: ['admin', 'member'], type: 'video', state: 'ringing', clientAt: 1000, ...over,
});
const OFFER = { from: 'admin', type: 'offer', sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n' };
const ANSWER = { from: 'member', type: 'answer', sdp: 'v=0\r\no=- 3 4 IN IP4 127.0.0.1\r\n' };
const callPath = (id) => `families/${F}/calls/${id}`;

async function startCall(id = 'c1', over = {}, offer = OFFER) {
  const db = as('admin');
  const b = writeBatch(db);
  b.set(doc(db, callPath(id)), callData(over));
  b.set(doc(db, `${callPath(id)}/signal/offer`), offer);
  await b.commit();
}
async function seedCall(id, state, extra = {}) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, callPath(id)), callData({ state, ...extra }));
    await setDoc(doc(db, `${callPath(id)}/signal/offer`), OFFER);
  });
}

test('call: a member can start a call to an active member, with the offer saved together', async () => {
  await assertSucceeds(startCall());
});
test('call: a call without its offer is refused', async () => {
  await assertFails(setDoc(doc(as('admin'), callPath('c1')), callData()));
});
test('call: nobody can start a call as someone else, to themselves, or to a pending member', async () => {
  await assertFails(startCall('c2', { callerUid: 'owner', memberUids: ['owner', 'member'] }));
  await assertFails(startCall('c3', { calleeUid: 'admin', memberUids: ['admin', 'admin'] }));
  await assertFails(startCall('c4', { calleeUid: 'pending', memberUids: ['admin', 'pending'] }));
  await assertFails(startCall('c5', { calleeUid: 'stranger', memberUids: ['admin', 'stranger'] }));
});
test('call: a call must start ringing, be video or audio, and carry only the known fields', async () => {
  await assertFails(startCall('c6', { state: 'accepted' }));
  await assertFails(startCall('c7', { type: 'screen' }));
  await assertFails(startCall('c8', { extra: 'x' }));
  await assertFails(startCall('c9', { memberUids: ['admin', 'member', 'owner'] }));
});
test('call: the offer must come from the caller and stay under the size limit', async () => {
  await assertFails(startCall('c10', {}, { ...OFFER, from: 'member' }));
  await assertFails(startCall('c11', {}, { ...OFFER, sdp: 'x'.repeat(60001) }));
  await assertFails(startCall('c12', {}, { ...OFFER, type: 'answer' }));
});
test('call: only the two people can read it, owner and admins outside the call included', async () => {
  await startCall();
  await assertSucceeds(getDoc(doc(as('admin'), callPath('c1'))));
  await assertSucceeds(getDoc(doc(as('member'), callPath('c1'))));
  await assertSucceeds(getDoc(doc(as('member'), `${callPath('c1')}/signal/offer`)));
  await assertFails(getDoc(doc(as('owner'), callPath('c1'))));
  await assertFails(getDoc(doc(as('owner'), `${callPath('c1')}/signal/offer`)));
  await assertFails(getDoc(doc(as('stranger'), callPath('c1'))));
  await assertFails(getDoc(doc(anon(), callPath('c1'))));
});
test('call: each person lists only their own calls', async () => {
  await startCall();
  await assertSucceeds(getDocs(query(collection(as('member'), `families/${F}/calls`), where('memberUids', 'array-contains', 'member'))));
  await assertFails(getDocs(query(collection(as('owner'), `families/${F}/calls`), where('memberUids', 'array-contains', 'member'))));
  await assertFails(getDocs(collection(as('owner'), `families/${F}/calls`)));
});
test('call: the person called can accept, saving the answer together', async () => {
  await seedCall('c1', 'ringing');
  const db = as('member');
  const b = writeBatch(db);
  b.update(doc(db, callPath('c1')), { state: 'accepted', answeredAt: 2000 });
  b.set(doc(db, `${callPath('c1')}/signal/answer`), ANSWER);
  await assertSucceeds(b.commit());
});
test('call: the caller cannot accept their own call, and a third person cannot touch it', async () => {
  await seedCall('c1', 'ringing');
  await assertFails(updateDoc(doc(as('admin'), callPath('c1')), { state: 'accepted' }));
  await assertFails(updateDoc(doc(as('owner'), callPath('c1')), { state: 'declined' }));
  await assertFails(updateDoc(doc(as('owner'), callPath('c1')), { state: 'ended' }));
});
test('call: an answer needs an accepted call, and only the person called can send it', async () => {
  await seedCall('c1', 'ringing');
  await assertFails(setDoc(doc(as('member'), `${callPath('c1')}/signal/answer`), ANSWER));
  const db = as('admin');
  const b = writeBatch(db);
  b.update(doc(db, callPath('c1')), { state: 'cancelled' });
  b.set(doc(db, `${callPath('c1')}/signal/answer`), { ...ANSWER, from: 'admin' });
  await assertFails(b.commit());
});
test('call: the person called can decline or say busy; the caller can cancel or let it go unanswered', async () => {
  await seedCall('c1', 'ringing');
  await seedCall('c2', 'ringing');
  await seedCall('c3', 'ringing');
  await seedCall('c4', 'ringing');
  await assertSucceeds(updateDoc(doc(as('member'), callPath('c1')), { state: 'declined', endedAt: 5, endReason: 'declined' }));
  await assertSucceeds(updateDoc(doc(as('member'), callPath('c2')), { state: 'busy', endedAt: 5 }));
  await assertSucceeds(updateDoc(doc(as('admin'), callPath('c3')), { state: 'cancelled', endedAt: 5 }));
  await assertSucceeds(updateDoc(doc(as('admin'), callPath('c4')), { state: 'missed', endedAt: 5 }));
});
test('call: either person can end an accepted call', async () => {
  await seedCall('c1', 'accepted');
  await seedCall('c2', 'accepted');
  await assertSucceeds(updateDoc(doc(as('admin'), callPath('c1')), { state: 'ended', endedAt: 9, endReason: 'hangup' }));
  await assertSucceeds(updateDoc(doc(as('member'), callPath('c2')), { state: 'ended', endedAt: 9 }));
});
test('call: a call that is over cannot be brought back, and a ringing call cannot jump to ended', async () => {
  await seedCall('c1', 'declined');
  await seedCall('c2', 'ended');
  await seedCall('c3', 'ringing');
  await assertFails(updateDoc(doc(as('member'), callPath('c1')), { state: 'accepted' }));
  await assertFails(updateDoc(doc(as('admin'), callPath('c2')), { state: 'ringing' }));
  await assertFails(updateDoc(doc(as('admin'), callPath('c3')), { state: 'ended' }));
  await assertFails(updateDoc(doc(as('member'), callPath('c3')), { state: 'ended' }));
});
test('call: nobody can change who is calling, the type or the names after the call starts', async () => {
  await seedCall('c1', 'ringing');
  await assertFails(updateDoc(doc(as('admin'), callPath('c1')), { state: 'cancelled', callerUid: 'owner' }));
  await assertFails(updateDoc(doc(as('member'), callPath('c1')), { state: 'declined', memberUids: ['member', 'owner'] }));
  await assertFails(updateDoc(doc(as('member'), callPath('c1')), { type: 'audio' }));
});
test('call: the offer and answer cannot be rewritten', async () => {
  await seedCall('c1', 'ringing');
  await assertFails(updateDoc(doc(as('admin'), `${callPath('c1')}/signal/offer`), { sdp: 'changed' }));
  await assertFails(setDoc(doc(as('admin'), `${callPath('c1')}/signal/offer`), OFFER));
});
test('call: the offer and answer can be cleaned up only by the two people, and only once the call is over', async () => {
  await seedCall('c1', 'ringing');
  await seedCall('c2', 'ended');
  await assertFails(deleteDoc(doc(as('admin'), `${callPath('c1')}/signal/offer`)));
  await assertSucceeds(deleteDoc(doc(as('admin'), `${callPath('c2')}/signal/offer`)));
  await seedCall('c3', 'ended');
  await assertFails(deleteDoc(doc(as('owner'), `${callPath('c3')}/signal/offer`)));
});
test('call: a call record can never be deleted by anyone', async () => {
  await seedCall('c1', 'ended');
  await assertFails(deleteDoc(doc(as('admin'), callPath('c1'))));
  await assertFails(deleteDoc(doc(as('owner'), callPath('c1'))));
});


// ---------- live location (Family safety) ----------
// "member" shares with "admin" for another hour; "admin" shared with "member" but it has expired.
const locPath = (uid) => `families/${F}/locations/${uid}`;
const inMs = (ms) => Timestamp.fromMillis(Date.now() + ms);
const H = 60 * 60 * 1000;
async function seedLocations() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, locPath('member')), { uid: 'member', name: 'M', lat: 12.97, lng: 77.59, accuracy: 12, battery: 64,
      updatedAt: Timestamp.now(), fixAt: Timestamp.now(), expiresAt: inMs(H), endAt: 0, viewerUids: ['admin'] });
    await setDoc(doc(db, locPath('admin')), { uid: 'admin', name: 'A', lat: 12.9, lng: 77.5, accuracy: 30, battery: 20,
      updatedAt: Timestamp.now(), fixAt: Timestamp.now(), expiresAt: inMs(-60 * 1000), endAt: 0, viewerUids: ['member'] });
  });
}
const myLoc = (uid, extra = {}) => ({ uid, name: 'Me', lat: 12.97, lng: 77.59, accuracy: 15, battery: 50,
  updatedAt: serverTimestamp(), fixAt: Timestamp.now(), expiresAt: inMs(H), endAt: Date.now() + H, viewerUids: ['owner'], ...extra });

test('location: a chosen family member can see a live share', async () => {
  await seedLocations();
  await assertSucceeds(getDoc(doc(as('admin'), locPath('member'))));
});
test('location: the Super Admin cannot see a share they were not chosen for (no admin override)', async () => {
  await seedLocations();
  await assertFails(getDoc(doc(as('owner'), locPath('member'))));
});
test('location: the person sharing can see their own; strangers and pending members cannot', async () => {
  await seedLocations();
  await assertSucceeds(getDoc(doc(as('member'), locPath('member'))));
  await assertFails(getDoc(doc(as('stranger'), locPath('member'))));
  await assertFails(getDoc(doc(as('pending'), locPath('member'))));
});
test('location: an expired share cannot be read, even by someone who was chosen', async () => {
  await seedLocations();
  await assertFails(getDoc(doc(as('member'), locPath('admin'))));
});
test('location: nobody can list who is sharing', async () => {
  await seedLocations();
  await assertFails(getDocs(collection(as('admin'), `families/${F}/locations`)));
  await assertFails(getDocs(query(collection(as('admin'), `families/${F}/locations`), where('viewerUids', 'array-contains', 'admin'))));
});
test('location: a family member may check someone who is not sharing (nothing there)', async () => {
  await assertSucceeds(getDoc(doc(as('member'), locPath('owner'))));
  await assertFails(getDoc(doc(as('stranger'), locPath('owner'))));
});
test('location: a member can share their own location', async () => {
  await assertSucceeds(setDoc(doc(as('member'), locPath('member')), myLoc('member')));
  await assertSucceeds(setDoc(doc(as('member'), locPath('member')), myLoc('member', { lat: 13.0, endAt: 0, expiresAt: inMs(30 * 60 * 1000) })));
});
test('location: nobody can write someone else\'s location, admins included; pending members cannot share', async () => {
  await assertFails(setDoc(doc(as('owner'), locPath('member')), myLoc('member')));
  await assertFails(setDoc(doc(as('admin'), locPath('member')), myLoc('member')));
  await assertFails(setDoc(doc(as('member'), locPath('admin')), myLoc('admin')));
  await assertFails(setDoc(doc(as('pending'), locPath('pending')), myLoc('pending')));
  await assertFails(setDoc(doc(as('stranger'), locPath('stranger')), myLoc('stranger')));
});
test('location: a share must end within 9 hours and not already be over', async () => {
  await assertFails(setDoc(doc(as('member'), locPath('member')), myLoc('member', { expiresAt: inMs(10 * H) })));
  await assertFails(setDoc(doc(as('member'), locPath('member')), myLoc('member', { expiresAt: inMs(-1000) })));
  await assertFails(setDoc(doc(as('member'), locPath('member')), myLoc('member', { expiresAt: Date.now() + H })));
});
test('location: bad places, viewers and extra fields are refused', async () => {
  await assertFails(setDoc(doc(as('member'), locPath('member')), myLoc('member', { lat: 91 })));
  await assertFails(setDoc(doc(as('member'), locPath('member')), myLoc('member', { lng: -181 })));
  await assertFails(setDoc(doc(as('member'), locPath('member')), myLoc('member', { viewerUids: [] })));
  await assertFails(setDoc(doc(as('member'), locPath('member')), myLoc('member', { viewerUids: ['member', 'owner'] })));
  await assertFails(setDoc(doc(as('member'), locPath('member')), myLoc('member', { viewerUids: Array.from({ length: 21 }, (_, i) => `u${i}`) })));
  await assertFails(setDoc(doc(as('member'), locPath('member')), myLoc('member', { history: [1, 2] })));
  await assertFails(setDoc(doc(as('member'), locPath('member')), myLoc('member', { uid: 'admin' })));
});
test('location: the update time must be the server\'s, not the phone\'s', async () => {
  await assertFails(setDoc(doc(as('member'), locPath('member')), myLoc('member', { updatedAt: Timestamp.now() })));
});
test('location: only the person sharing can stop it (delete)', async () => {
  await seedLocations();
  await assertFails(deleteDoc(doc(as('owner'), locPath('member'))));
  await assertFails(deleteDoc(doc(as('admin'), locPath('member'))));
  await assertSucceeds(deleteDoc(doc(as('member'), locPath('member'))));
});
test('safety settings: private to their owner, admins included', async () => {
  await assertSucceeds(setDoc(doc(as('member'), 'users/member/safety/settings'), { contacts: [], lowBatteryOn: false }));
  await assertFails(getDoc(doc(as('owner'), 'users/member/safety/settings')));
  await assertFails(getDoc(doc(as('admin'), 'users/member/safety/settings')));
});

// ---------- ALZÉRA: Personal-to-Family sharing (family copies) ----------
const sharedPath = (sid) => `families/${F}/shared/${sid}`;
const shareCopy = (owner, extra = {}) => ({ ownerUid: owner, ownerName: owner, srcCollection: 'items', srcId: 'r1', type: 'note', title: 'Shared note', ...extra });
test('sharing: a member shares a copy of their own record with the family', async () => {
  await assertSucceeds(setDoc(doc(as('member'), sharedPath('member_r1')), shareCopy('member')));
  await assertSucceeds(getDoc(doc(as('admin'), sharedPath('member_r1'))));
  await assertSucceeds(getDocs(collection(as('owner'), `families/${F}/shared`)));
});
test('sharing: nobody shares in someone else\'s name', async () => {
  await assertFails(setDoc(doc(as('member'), sharedPath('admin_r1')), shareCopy('member')));
  await assertFails(setDoc(doc(as('member'), sharedPath('member_r2')), shareCopy('admin')));
});
test('sharing: strangers and people waiting to join cannot read or share', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), sharedPath('member_r1')), shareCopy('member')); });
  await assertFails(getDoc(doc(as('stranger'), sharedPath('member_r1'))));
  await assertFails(getDoc(doc(as('pending'), sharedPath('member_r1'))));
  await assertFails(setDoc(doc(as('stranger'), sharedPath('stranger_r1')), shareCopy('stranger')));
});
test('sharing: only the owner changes a copy; the owner or an admin removes it', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), sharedPath('member_r1')), shareCopy('member')); });
  await assertFails(updateDoc(doc(as('admin'), sharedPath('member_r1')), { title: 'Changed' }));
  await assertFails(updateDoc(doc(as('member'), sharedPath('member_r1')), { ownerUid: 'admin' }));
  await assertSucceeds(updateDoc(doc(as('member'), sharedPath('member_r1')), { title: 'Edited by owner' }));
  await assertSucceeds(deleteDoc(doc(as('member'), sharedPath('member_r1'))));
});
test('sharing: an admin may remove a shared copy', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), sharedPath('member_r1')), shareCopy('member')); });
  await assertSucceeds(deleteDoc(doc(as('admin'), sharedPath('member_r1'))));
});
test('sharing: section access still applies to shared copies', async () => {
  await restrict('limited', { finance: 'none' });
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), sharedPath('member_r9')), shareCopy('member', { type: 'subscription' })); });
  await assertFails(getDoc(doc(as('limited'), sharedPath('member_r9'))));
});

// ---------- ALZÉRA: children and approvals ----------
async function seedKid() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `families/${F}/members/kid`), { uid: 'kid', status: 'ACTIVE', child: true, guardians: ['member'] });
    await setDoc(doc(db, `families/${F}/members/kid2`), { uid: 'kid2', status: 'ACTIVE', child: true, isAdmin: false });
    await setDoc(doc(db, `families/${F}/members/aunt`), { uid: 'aunt', status: 'ACTIVE' });
  });
}
const req = (extra = {}) => ({ requesterUid: 'kid', requesterName: 'Kid', title: 'Buy a game', detail: '₹499', kind: 'purchase', payload: {}, status: 'pending', createdAt: 1, guardians: ['member'], ...extra });
test('child: cannot remove their own child flag or change guardians', async () => {
  await seedKid();
  await assertFails(updateDoc(doc(as('kid'), `families/${F}/members/kid`), { child: false }));
  await assertFails(updateDoc(doc(as('kid'), `families/${F}/members/kid`), { guardians: ['kid'] }));
  await assertSucceeds(updateDoc(doc(as('kid'), `families/${F}/members/kid`), { name: 'Kiddo' }));
});
test('child: an admin can mark a member as a child and set guardians', async () => {
  await assertSucceeds(updateDoc(doc(as('admin'), `families/${F}/members/member`), { child: true, guardians: ['owner'] }));
});
test('approvals: a child asks; guardians come only from their member card', async () => {
  await seedKid();
  await assertSucceeds(setDoc(doc(as('kid'), `families/${F}/approvals/a1`), req()));
  await assertFails(setDoc(doc(as('kid'), `families/${F}/approvals/a2`), req({ guardians: ['aunt'] })));
  await assertFails(setDoc(doc(as('kid'), `families/${F}/approvals/a3`), req({ requesterUid: 'member' })));
  await assertFails(setDoc(doc(as('kid'), `families/${F}/approvals/a4`), req({ status: 'approved' })));
});
test('approvals: nobody approves their own request, and a child never approves', async () => {
  await seedKid();
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), `families/${F}/approvals/a1`), req()); });
  const decide = (uid) => ({ status: 'approved', decidedByUid: uid, decidedByName: uid, decidedAt: 2 });
  await assertFails(updateDoc(doc(as('kid'), `families/${F}/approvals/a1`), decide('kid')));
  await assertFails(updateDoc(doc(as('kid2'), `families/${F}/approvals/a1`), decide('kid2')));
  await assertFails(updateDoc(doc(as('aunt'), `families/${F}/approvals/a1`), decide('aunt')));
  await assertFails(updateDoc(doc(as('member'), `families/${F}/approvals/a1`), decide('admin')));
  await assertFails(updateDoc(doc(as('member'), `families/${F}/approvals/a1`), { ...decide('member'), title: 'Buy two games' }));
  await assertSucceeds(updateDoc(doc(as('member'), `families/${F}/approvals/a1`), decide('member')));
});
test('approvals: an admin may decide; the requester may only cancel', async () => {
  await seedKid();
  await env.withSecurityRulesDisabled(async (ctx) => { const db = ctx.firestore(); await setDoc(doc(db, `families/${F}/approvals/a1`), req()); await setDoc(doc(db, `families/${F}/approvals/a2`), req()); });
  await assertSucceeds(updateDoc(doc(as('admin'), `families/${F}/approvals/a1`), { status: 'declined', decidedByUid: 'admin', decidedByName: 'A', decidedAt: 2 }));
  await assertFails(updateDoc(doc(as('kid'), `families/${F}/approvals/a2`), { status: 'approved' }));
  await assertSucceeds(updateDoc(doc(as('kid'), `families/${F}/approvals/a2`), { status: 'cancelled' }));
});
test('approvals: strangers cannot see family requests', async () => {
  await seedKid();
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), `families/${F}/approvals/a1`), req()); });
  await assertFails(getDoc(doc(as('stranger'), `families/${F}/approvals/a1`)));
  await assertSucceeds(getDoc(doc(as('aunt'), `families/${F}/approvals/a1`)));
});

test('sharing: restricted queries use source collection and section instead of treating every copy as an item', async () => {
  await restrict('limited', { finance: 'view', health: 'none', calendar: 'none', tasks: 'none' });
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, sharedPath('member_expenses_e1')), shareCopy('member', { srcCollection: 'expenses', srcId: 'e1', section: 'finance', type: 'EXPENSE' }));
    await setDoc(doc(db, sharedPath('member_events_e1')), shareCopy('member', { srcCollection: 'events', srcId: 'e1', section: 'calendar' }));
    await setDoc(doc(db, sharedPath('member_tasks_t1')), shareCopy('member', { srcCollection: 'tasks', srcId: 't1', section: 'tasks', type: 'TASK' }));
    await setDoc(doc(db, sharedPath('member_items_h1')), shareCopy('member', { srcId: 'h1', section: 'health', type: 'vital' }));
    await setDoc(doc(db, sharedPath('member_items_a1')), shareCopy('member', { srcId: 'a1', section: 'finance', type: 'account' }));
  });
  const db = as('limited'), copies = collection(db, `families/${F}/shared`);
  await assertSucceeds(getDocs(query(copies, where('srcCollection', '==', 'expenses'), where('section', '==', 'finance'))));
  await assertSucceeds(getDocs(query(copies, where('srcCollection', '==', 'items'), where('type', 'in', ['account', 'card']))));
  await assertFails(getDocs(copies));
  for (const id of ['member_events_e1', 'member_tasks_t1', 'member_items_h1']) await assertFails(getDoc(doc(db, sharedPath(id))));
});

test('sharing: an owner can review and revoke their own copy after losing section visibility', async () => {
  await restrict('limited', { health: 'none' });
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), sharedPath('limited_items_h1')), shareCopy('limited', { srcId: 'h1', type: 'vital', section: 'health' })); });
  const db = as('limited');
  await assertSucceeds(getDocs(query(collection(db, `families/${F}/shared`), where('ownerUid', '==', 'limited'))));
  await assertSucceeds(deleteDoc(doc(db, sharedPath('limited_items_h1'))));
  await assertSucceeds(getDoc(doc(db, sharedPath('limited_items_missing'))));
  await assertFails(getDoc(doc(as('stranger'), sharedPath('limited_items_missing'))));
});

test('sharing: mismatched task and finance classifications do not expose a copy', async () => {
  await restrict('limited', { tasks: 'none', health: 'none' });
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), sharedPath('member_tasks_wrong')), shareCopy('member', { srcCollection: 'tasks', srcId: 'wrong', section: 'finance', type: 'EXPENSE' })); });
  await assertFails(getDoc(doc(as('limited'), sharedPath('member_tasks_wrong'))));
});

test('approvals: a CHILD role cannot approve even when its child flag is missing', async () => {
  await seedKid();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await updateDoc(doc(db, `families/${F}/members/member`), { role: 'CHILD', isAdmin: true });
    await setDoc(doc(db, `families/${F}/approvals/role-child`), req());
  });
  await assertFails(updateDoc(doc(as('member'), `families/${F}/approvals/role-child`), { status: 'approved', decidedByUid: 'member', decidedByName: 'M', decidedAt: 2 }));
});

test('approvals: removing a guardian revokes decisions for requests that still contain their old UID', async () => {
  await seedKid();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore(); await setDoc(doc(db, `families/${F}/approvals/revoked-guardian`), req());
    await updateDoc(doc(db, `families/${F}/members/kid`), { guardians: [] });
  });
  await assertFails(updateDoc(doc(as('member'), `families/${F}/approvals/revoked-guardian`), { status: 'approved', decidedByUid: 'member', decidedByName: 'M', decidedAt: 2 }));
  await assertSucceeds(updateDoc(doc(as('admin'), `families/${F}/approvals/revoked-guardian`), { status: 'approved', decidedByUid: 'admin', decidedByName: 'A', decidedAt: 2 }));
});

test('approvals: only pending requests cancel and only approved requests with current authority complete', async () => {
  await seedKid();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    for (const status of ['pending', 'approved', 'declined', 'cancelled', 'done']) await setDoc(doc(db, `families/${F}/approvals/state-${status}`), req({ status, decidedByUid: 'member', decidedByName: 'M', decidedAt: 2 }));
  });
  const db = as('kid');
  await assertFails(updateDoc(doc(db, `families/${F}/approvals/state-pending`), { status: 'done' }));
  for (const status of ['declined', 'cancelled', 'done']) await assertFails(updateDoc(doc(db, `families/${F}/approvals/state-${status}`), { status: 'done' }));
  await assertFails(updateDoc(doc(db, `families/${F}/approvals/state-approved`), { status: 'cancelled' }));
  await assertSucceeds(updateDoc(doc(db, `families/${F}/approvals/state-approved`), { status: 'done' }));
  await assertSucceeds(updateDoc(doc(db, `families/${F}/approvals/state-pending`), { status: 'cancelled' }));
});

test('approvals: an approved request cannot complete after its deciding guardian is removed', async () => {
  await seedKid();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, `families/${F}/approvals/stale-decision`), req({ status: 'approved', decidedByUid: 'member', decidedByName: 'M', decidedAt: 2 }));
    await updateDoc(doc(db, `families/${F}/members/member`), { status: 'REMOVED' });
  });
  await assertFails(updateDoc(doc(as('kid'), `families/${F}/approvals/stale-decision`), { status: 'done' }));
});

test('approvals: revoked authority aborts both completion and a private output in one atomic commit', async () => {
  await seedKid();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, `families/${F}/approvals/atomic-revoked`), req({ status: 'approved', decidedByUid: 'member', decidedByName: 'M', decidedAt: 2 }));
    await updateDoc(doc(db, `families/${F}/members/kid`), { guardians: [] });
  });
  const db = as('kid'), output = doc(db, 'users/kid/items/native-approval-output');
  const batch = writeBatch(db);
  batch.set(output, { type: 'reminder', title: 'Previously approved request' });
  batch.update(doc(db, `families/${F}/approvals/atomic-revoked`), { status: 'done' });
  await assertFails(batch.commit());
  const saved = await assertSucceeds(getDoc(output));
  if (saved.exists()) throw new Error('A revoked approval left a partial private output');
});

test('approvals: a different account cannot commit the requester output or completion', async () => {
  await seedKid();
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), `families/${F}/approvals/account-bound`), req({ status: 'approved', decidedByUid: 'member', decidedByName: 'M', decidedAt: 2 }));
  });
  const db = as('aunt'), batch = writeBatch(db);
  batch.set(doc(db, 'users/kid/items/native-approval-output'), { type: 'reminder', title: 'Request from another account' });
  batch.update(doc(db, `families/${F}/approvals/account-bound`), { status: 'done' });
  await assertFails(batch.commit());
  const request = await assertSucceeds(getDoc(doc(as('kid'), `families/${F}/approvals/account-bound`)));
  if (request.data().status !== 'approved') throw new Error('Another account completed the request');
});

test('approvals: active guardians cannot decide for a removed requester', async () => {
  await seedKid();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, `families/${F}/approvals/removed-requester`), req());
    await updateDoc(doc(db, `families/${F}/members/kid`), { status: 'REMOVED' });
  });
  await assertFails(updateDoc(doc(as('member'), `families/${F}/approvals/removed-requester`), { status: 'approved', decidedByUid: 'member', decidedByName: 'M', decidedAt: 2 }));
});

for (const [label, path, actor] of [
  ["family", `families/${F}/expenses/race`, "admin"],
  ["private", "users/member/expenses/race", "member"]
]) {
  test(`${label}: a queued delete cannot erase a payment linked on a second device`, async () => {
    const clientA = doc(as(actor), path), clientB = doc(as(actor), path);
    const ordinary = { type: "EXPENSE", amountInr: 110, isDeleted: false };
    for (const allocation of [
      { type: "EMI", principalPaise: 10000, interestPaise: 1000 },
      { mergedInto: "debit", loanLinkMergedUndo: {} },
      { loanLinkUndo: {} }, { emiLinkUndo: {} }, { loanEvent: "PREPAY" },
      { refundAmount: 10 }, { refundOf: "purchase" }, { pendingLoanCredit: true },
      { importedRenewal: true }
    ]) {
      await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), path), ordinary));
      const opened = (await getDoc(clientA)).data();
      // Legacy records can predate these rules. Never grant an unpaired link
      // or introduce unsupported pending credit just to prepare a fixture.
      await assertFails(updateDoc(clientB, allocation));
      await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), path), allocation));
      for (const patch of [
        { accountId: "other" }, { cardId: "other" }, { isPaid: false }, { notExpense: true },
        { status: "VOID" }, { refundOf: "other" }, { refundAmount: 8 }, { mergedInto: "other" },
        Object.fromEntries(Object.keys(allocation).map(key => [key, deleteField()]))
      ]) await assertFails(updateDoc(clientA, patch));
      await assertFails(updateDoc(clientA, { isDeleted: true }));
      await assertFails(setDoc(clientA, { ...opened, isDeleted: true }));
      await assertFails(deleteDoc(clientA));
      await assertSucceeds(updateDoc(clientA, { category: "Bank" }));
    }
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), path), ordinary));
    await assertSucceeds(updateDoc(clientA, { isDeleted: true }));
    await assertSucceeds(updateDoc(clientA, { isDeleted: false }));
    await assertSucceeds(deleteDoc(clientA));
  });
}

test("mixed versions: protected fields and unsupported lender allocations fail closed", async () => {
  const db = as("member");
  for (const path of [`families/${F}/expenses/legacy`, "users/member/expenses/private-legacy"]) {
    const ref = doc(db, path);
    const payment = { type: "EMI", loanEvent: "PREPAY", status: "POSTED", amountInr: 110, principalPaise: 10000 };
    await assertFails(setDoc(ref, { ...payment, excessPaise: 500 }));
    await assertFails(setDoc(ref, { type: "INCOME", pendingLoanCredit: true }));
    await assertSucceeds(setDoc(ref, payment));
    for (const patch of [{ amountInr: 50 }, { type: "EXPENSE" }, { principalPaise: 1 }, { excessPaise: 1 }, { reversed: true }]) {
      await assertFails(updateDoc(ref, patch));
    }
    await assertSucceeds(updateDoc(ref, { reversed: true, status: "VOID", statusBeforeReversal: "POSTED" }));
    await assertFails(updateDoc(ref, { status: "POSTED" }));
    await assertSucceeds(updateDoc(ref, { reversed: false, status: "POSTED", statusBeforeReversal: null }));
    await assertSucceeds(updateDoc(ref, { category: "Loan" }));
  }
});

for (const personal of [true, false]) {
  const mine = "users/member/expenses", shared = `families/${F}/expenses`;
  const space = personal ? mine : shared;
  test(`${space}: 368 destination-first move fails before exposing stale data`, async () => {
    const db = as("member"), source = doc(db, space, "move"), dest = doc(db, personal ? shared : mine, "move");
    const opened = { type: "EXPENSE", amountInr: 110, isDeleted: false };
    await assertSucceeds(setDoc(source, opened));
    await assertFails(setDoc(dest, opened));
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), source.path), { loanLinkUndo: {} }));
    await assertFails(setDoc(dest, opened));
    const bad = writeBatch(db);
    bad.set(dest, opened);
    bad.update(source, { isDeleted: true });
    await assertFails(bad.commit());
    if ((await getDoc(dest)).exists()) throw Error("stale destination leaked");
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), source.path), opened));
    const move = writeBatch(db);
    move.set(dest, opened);
    if (personal) move.delete(source);
    else move.update(source, { isDeleted: true, movedToPrivate: true });
    await assertSucceeds(move.commit());
  });

  test(`${space}: legacy excess may be detached only with its exact existing credit`, async () => {
    const db = as("member"), purchase = doc(db, space, "loan"), credit = doc(db, space, "credit");
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), purchase.path), {
        type: "EMI", amountInr: 100, principalPaise: 8000, excessPaise: 1000, refundAmount: 10
      });
      await setDoc(doc(ctx.firestore(), credit.path), {
        type: "INCOME", amountInr: 10, refundOf: "loan", isRefund: true, refundAppliedPaise: 1000
      });
    });
    const detach = { refundOf: "", refundAppliedPaise: null, pendingLoanCredit: true, isRefund: false, notExpense: true };
    await assertFails(updateDoc(credit, detach));
    for (const amount of [1, 0]) {
      const batch = writeBatch(db);
      batch.update(purchase, { refundAmount: amount, refundCreditId: credit.id });
      batch.update(credit, detach);
      if (amount) await assertFails(batch.commit());
      else await assertSucceeds(batch.commit());
    }
    await assertFails(deleteDoc(credit));
  });

  test(`${space}: ordinary refund requires a matching purchase delta in the same space`, async () => {
    const db = as("member"), purchase = doc(db, space, "food"), credit = doc(db, space, "return");
    await assertSucceeds(setDoc(purchase, { type: "EXPENSE", amountInr: 20 }));
    await assertSucceeds(setDoc(credit, { type: "INCOME", amountInr: 4.25 }));
    const link = { refundOf: purchase.id, refundAppliedPaise: 425, pendingLoanCredit: false, isRefund: true, notExpense: true };
    await assertFails(updateDoc(credit, link));
    const batch = writeBatch(db);
    batch.update(purchase, { refundAmount: 4.25, refundCreditId: credit.id });
    batch.update(credit, link);
    await assertSucceeds(batch.commit());
    await assertFails(updateDoc(purchase, { refundAmount: 0 }));
    await assertFails(updateDoc(credit, { refundOf: "" }));
  });
}

test("a missing profile cannot authorize a private expense", async () => {
  await assertFails(setDoc(doc(as("admin"), "users/admin/expenses/e1"), { type: "EXPENSE", amountInr: 500 }));
});

test("a solo account can create, read, edit and restore owner-only Money", async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), "users/solo"), { uid: "solo", activeFamilyId: "", familyIds: [] });
  });
  const mine = doc(as("solo"), "users/solo/expenses/solo-money");
  await assertSucceeds(setDoc(mine, { type: "EXPENSE", amountInr: 20, isDeleted: false }));
  await assertSucceeds(getDoc(mine));
  await assertSucceeds(updateDoc(mine, { category: "Food" }));
  await assertSucceeds(updateDoc(mine, { isDeleted: true }));
  await assertSucceeds(updateDoc(mine, { isDeleted: false }));
  await assertFails(getDoc(doc(as("stranger"), mine.path)));
  await assertFails(setDoc(doc(as("stranger"), "users/solo/expenses/planted"), { type: "EXPENSE", amountInr: 1 }));
  await assertFails(getDoc(doc(anon(), mine.path)));
});

test("personal Money does not inherit the active family's Finance=None permission", async () => {
  await restrict("member", { finance: "none" });
  const db = as("member");
  const mine = doc(db, "users/member/expenses/private-without-finance");
  await assertSucceeds(setDoc(mine, { type: "EXPENSE", amountInr: 20, isDeleted: false }));
  await assertSucceeds(updateDoc(mine, { category: "Food" }));
  await assertFails(setDoc(doc(db, `families/${F}/expenses/hidden-family`), { type: "EXPENSE", amountInr: 20 }));
});

test("a live same-ID expense in the active family still blocks a personal destination and restore", async () => {
  await restrict("member", { finance: "none" });
  const db = as("member");
  const mine = doc(db, "users/member/expenses/same-id");
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), `families/${F}/expenses/same-id`), { type: "EXPENSE", amountInr: 20, isDeleted: false });
  });
  await assertFails(setDoc(mine, { type: "EXPENSE", amountInr: 20, isDeleted: false }));
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), mine.path), { type: "EXPENSE", amountInr: 20, isDeleted: true });
  });
  await assertFails(updateDoc(mine, { isDeleted: false }));
});

test("blank active family fails closed when memberships or familyIds shape are ambiguous", async () => {
  for (const [uid, familyIds] of [
    ["between-families", [F]],
    ["bad-family-string", F],
    ["bad-family-map", { [F]: true }]
  ]) {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), `users/${uid}`), { uid, activeFamilyId: "", familyIds });
    });
    await assertFails(setDoc(doc(as(uid), `users/${uid}/expenses/new`), { type: "EXPENSE", amountInr: 1 }));
  }
});

for (const scope of ["users/member/expenses", `families/${F}/expenses`]) {
  test(`${scope}: bank match and undo require reciprocal IDs, exact amounts and original fields`, async () => {
    const db = as("member");
    const event = doc(db, scope, "event"), debit = doc(db, scope, "debit");
    const parts = { type: "EMI", loanId: "loan", loan: "Home", loanEvent: "PREPAY", prepayMode: "TERM",
      principalPaise: 9500, interestPaise: 500, feePaise: 0, penaltyPaise: 0, foreclosureChargePaise: 0,
      excessPaise: 0, unallocatedPaise: 0 };
    const original = { type: "EXPENSE", amountInr: 100, accountId: "bank", isPaid: true };
    await assertSucceeds(setDoc(event, { ...parts, amountInr: 100, accountId: "loan-account", isPaid: true }));
    await assertSucceeds(setDoc(debit, original));
    const debitUndo = { ...Object.fromEntries(Object.keys(parts).map(k => [k, original[k] ?? null])),
      isPaid: true, notExpense: null };
    const eventUndo = { mergedInto: null, notExpense: null, accountId: "loan-account", account: null };
    const linked = { ...parts, isPaid: true, notExpense: false, loanLinkSourceId: event.id, loanLinkUndo: debitUndo };
    const hidden = { mergedInto: debit.id, notExpense: true, accountId: "", account: "", loanLinkMergedUndo: eventUndo };
    function pair(left, right) {
      const batch = writeBatch(db);
      batch.update(event, left);
      batch.update(debit, right);
      return batch.commit();
    }
    await assertFails(updateDoc(event, hidden));
    await assertFails(updateDoc(debit, linked));
    await assertFails(pair(hidden, { ...linked, loanLinkSourceId: "other" }));
    await assertFails(pair(hidden, { ...linked, amountInr: 99 }));
    await assertFails(pair(hidden, { ...linked, principalPaise: 9999 }));
    await assertFails(pair(hidden, { ...linked, loanLinkUndo: { ...debitUndo, type: "INCOME" } }));
    await assertFails(pair({ ...hidden, loanLinkMergedUndo: { ...eventUndo, accountId: "other" } }, linked));
    await assertSucceeds(pair(hidden, linked));
    const restoreEvent = { ...eventUndo, loanLinkMergedUndo: null };
    const restoreDebit = { ...debitUndo, loanLinkSourceId: null, loanLinkUndo: null };
    await assertFails(updateDoc(debit, restoreDebit));
    await assertFails(updateDoc(event, restoreEvent));
    await assertFails(pair(restoreEvent, { ...restoreDebit, isPaid: false }));
    await assertFails(pair({ ...restoreEvent, accountId: "other" }, restoreDebit));
    await assertSucceeds(pair(restoreEvent, restoreDebit));
    await assertSucceeds(pair(hidden, linked));
  });
}

for (const scope of ["users/member", `families/${F}`]) {
  test(`${scope}: regular instalment requires a real loan, complete payment and exact companion on undo`, async () => {
    const db = as("member"), debit = doc(db, scope, "expenses", "bank");
    const other = doc(db, scope, "expenses", "manual");
    const loan = doc(db, scope, "items", "home");
    const terms = { loanId: "home", loan: "Home", installmentNo: 1, dueDateMillis: 5000,
      dueKind: "emi", dueKey: "loan:home:1" };
    const split = { principalPaise: 6000, interestPaise: 4000, feePaise: 0, penaltyPaise: 0,
      foreclosureChargePaise: 0, excessPaise: 0, unallocatedPaise: 0 };
    const before = { type: "EXPENSE", amountInr: 100, accountId: "cash", isPaid: true };
    await assertSucceeds(setDoc(debit, before));
    await assertSucceeds(setDoc(other, { ...terms, type: "EMI", amountInr: 100, notExpense: true }));
    const undo = { ...Object.fromEntries(Object.keys({ ...terms, ...split }).map(k => [k, null])),
      type: before.type, isPaid: true };
    const payment = { ...terms, ...split, type: "EMI", isPaid: true, emiLinkUndo: undo,
      emiLinkedAt: 9000, emiMergedOriginals: { manual: true } };
    const hide = { mergedInto: debit.id, notExpense: true };
    const reset = { ...undo, emiLinkUndo: null, emiLinkedAt: null, emiLinkedBy: null, emiMergedOriginals: null };
    const show = { mergedInto: null, notExpense: true };
    function pair(bank, manual) {
      const batch = writeBatch(db);
      batch.update(debit, bank);
      batch.update(other, manual);
      return batch.commit();
    }
    await assertFails(pair(payment, hide));
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), loan.path),
      { type: "loan", title: "Home", tenureMonths: 12 }));
    await assertFails(updateDoc(debit, payment));
    await assertFails(updateDoc(other, hide));
    await assertFails(pair({ ...payment, principalPaise: 6001 }, hide));
    await assertFails(pair({ ...payment, accountId: "other" }, hide));
    await assertFails(pair({ ...payment, emiMergedOriginals: { manual: false } }, hide));
    await assertFails(pair({ ...payment, emiLinkUndo: { ...undo, amountInr: 1 } }, hide));
    await assertSucceeds(pair(payment, hide));
    await assertFails(updateDoc(debit, reset));
    await assertFails(updateDoc(other, show));
    await assertFails(pair(reset, { ...show, notExpense: false }));
    await assertFails(pair({ ...reset, type: "INCOME" }, show));
    await assertSucceeds(pair(reset, show));
    await assertSucceeds(updateDoc(debit, { ...payment, installmentNo: 2, dueKey: "loan:home:2",
      principalPaise: 0, interestPaise: 0, unallocatedPaise: 10000, emiMergedOriginals: {} }));
    await assertSucceeds(updateDoc(debit, reset));
  });
}


// The active-family reference is used only for collision detection, never to
// inherit Finance permissions. A malformed or unauthorized selection must not
// turn an arbitrary family into a private-destination collision oracle.
test("private destination: existing legacy profile remains supported with active membership", async () => {
  await assertSucceeds(setDoc(doc(as("member"), "users/member/expenses/legacy-active"), { type: "EXPENSE", amountInr: 1 }));
});
test("private destination: active reference requires coherent list and ACTIVE membership", async () => {
  for (const [activeFamilyId, familyIds] of [
    [F, F], [F, { [F]: true }], [F, ["other"]],
    ["other", ["other"]], ["other", [F, "other"]]
  ]) {
    await env.withSecurityRulesDisabled(async ctx => {
      await updateDoc(doc(ctx.firestore(), "users/member"), { activeFamilyId, familyIds });
    });
    await assertFails(setDoc(doc(as("member"), "users/member/expenses/invalid-reference"), { type: "EXPENSE", amountInr: 1 }));
  }
  await env.withSecurityRulesDisabled(async ctx => {
    await updateDoc(doc(ctx.firestore(), "users/member"), { activeFamilyId: F, familyIds: [F] });
    await updateDoc(doc(ctx.firestore(), `families/${F}/members/member`), { status: "PENDING_APPROVAL" });
  });
  await assertFails(setDoc(doc(as("member"), "users/member/expenses/pending-reference"), { type: "EXPENSE", amountInr: 1 }));
  await env.withSecurityRulesDisabled(async ctx => {
    await updateDoc(doc(ctx.firestore(), `families/${F}/members/member`), { status: "ACTIVE", perms: { finance: "none" } });
  });
  await assertSucceeds(setDoc(doc(as("member"), "users/member/expenses/valid-reference"), { type: "EXPENSE", amountInr: 1 }));
});
