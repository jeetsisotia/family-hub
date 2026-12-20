// Register in the main rules suite so database resets cannot race another test process.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteField, doc, getDoc, runTransaction, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

export function profileCardCases(environment, as, family) {
  const uid = 'member';
  const groups = [family, 'second', 'pending-group'];
  const card = (db, group) => doc(db, 'families', group, 'members', uid);
  const person = db => doc(db, 'users', uid);
  async function seed() {
    await environment().withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      await updateDoc(person(db), { familyIds: groups, activeFamilyId: family, shareContact: true, emergency1Phone: 'old' });
      for (const group of groups) {
        if (group !== family) await setDoc(doc(db, 'families', group), { ownerUid: 'owner' });
        await setDoc(card(db, group), { uid, status: group === 'pending-group' ? 'PENDING_APPROVAL' : 'ACTIVE',
          role: 'ADULT', perms: { finance: 'view' }, emergencyName: 'old', emergencyPhone: 'old', phone: 'old', photoData: 'old',
          dobMillis: 10, anniversaryMillis: 11, bloodGroup: 'O+', heightCm: 170, weightKg: 70 });
      }
    });
    return as(uid);
  }

  test('profile: atomic revocation across two active cards preserves access and removes stale pending contact', async () => {
    const db = await seed();
    await assertSucceeds(runTransaction(db, async tx => {
      const user = (await tx.get(person(db))).data();
      const active = [], pending = [];
      for (const group of user.familyIds) {
        const ref = card(db, group);
        const data = (await tx.get(ref)).data();
        if (data?.status === 'ACTIVE') active.push(ref);
        else if (data?.emergencyPhone) pending.push(ref);
      }
      tx.update(person(db), { shareContact: false, emergency1Phone: 'private' });
      for (const ref of active) tx.update(ref, { name: 'updated', emergencyPhone: deleteField() });
      for (const ref of pending) tx.update(ref, { emergencyName: deleteField(), emergencyPhone: deleteField(), phone: deleteField(), photoData: deleteField(),
        dobMillis: deleteField(), anniversaryMillis: deleteField(), bloodGroup: deleteField(), heightCm: deleteField(), weightKg: deleteField() });
    }));
    const saved = (await getDoc(person(db))).data();
    assert.equal(saved.shareContact, false);
    assert.equal(saved.emergency1Phone, 'private');
    for (const group of groups) {
      const member = (await getDoc(card(db, group))).data();
      assert.equal(member.emergencyPhone, undefined);
      if (group === 'pending-group') {
        for (const key of ['emergencyName', 'phone', 'photoData', 'dobMillis', 'anniversaryMillis', 'bloodGroup', 'heightCm', 'weightKg']) {
          assert.equal(member[key], undefined, key);
        }
      }
      assert.equal(member.name, group === 'pending-group' ? undefined : 'updated');
      assert.equal(member.role, 'ADULT');
      assert.deepEqual(member.perms, { finance: 'view' });
    }
  });

  test('profile: non-active cards cannot retain or regain shared private details', async () => {
    await seed();
    const memberDb = as(uid);
    await assertFails(updateDoc(card(memberDb, 'pending-group'), { phone: 'leak' }));

    const ownerDb = as('owner');
    await assertFails(updateDoc(card(ownerDb, family), { status: 'PENDING_APPROVAL' }));
    await assertSucceeds(updateDoc(card(ownerDb, family), {
      status: 'PENDING_APPROVAL', emergencyName: deleteField(), emergencyPhone: deleteField(), phone: deleteField(), photoData: deleteField(),
      dobMillis: deleteField(), anniversaryMillis: deleteField(), bloodGroup: deleteField(),
      heightCm: deleteField(), weightKg: deleteField()
    }));
    const inactive = (await getDoc(card(ownerDb, family))).data();
    assert.equal(inactive.status, 'PENDING_APPROVAL');
    for (const key of ['emergencyName', 'phone', 'emergencyPhone', 'photoData', 'dobMillis', 'anniversaryMillis', 'bloodGroup', 'heightCm', 'weightKg']) {
      assert.equal(inactive[key], undefined, key);
    }
    assert.equal(inactive.role, 'ADULT');
    assert.deepEqual(inactive.perms, { finance: 'view' });
  });

  test('profile: a denied role or access edit rolls back the private record and the first family card', async () => {
    const db = await seed();
    for (const forbidden of [{ isAdmin: true }, { role: 'OWNER' }, { perms: { finance: 'edit' } }]) {
      const batch = writeBatch(db);
      batch.update(person(db), { emergency1Phone: 'change' });
      batch.update(card(db, family), { emergencyPhone: 'change' });
      batch.update(card(db, 'second'), { emergencyPhone: 'change', ...forbidden });
      await assertFails(batch.commit());
      assert.equal((await getDoc(person(db))).data().emergency1Phone, 'old');
      assert.equal((await getDoc(card(db, family))).data().emergencyPhone, 'old');
      assert.equal((await getDoc(card(db, 'second'))).data().emergencyPhone, 'old');
    }
  });

  async function leave(db, group, remaining, newActive) {
    return runTransaction(db, async tx => {
      const current = (await tx.get(person(db))).data();
      const member = await tx.get(card(db, group));
      const storedFamilies = Array.isArray(current?.familyIds) ? current.familyIds : [];
      const storedActive = current?.activeFamilyId ?? '';
      assert.ok(!newActive || remaining.includes(newActive));
      if (storedFamilies.includes(group)) {
        assert.deepEqual(new Set(remaining), new Set(storedFamilies.filter(id => id !== group)));
        tx.delete(card(db, group));
        tx.update(person(db), { familyIds: remaining, activeFamilyId: newActive });
      } else {
        assert.deepEqual(new Set(remaining), new Set(storedFamilies));
        assert.equal(storedActive, newActive);
        assert.equal(member.exists(), false);
      }
    });
  }

  test('profile: family leave is atomic, retry-safe and isolated from the retained family', async () => {
    const db = await seed();
    const remaining = groups.filter(group => group !== family);
    const retainedBefore = (await getDoc(card(db, 'second'))).data();

    await assertSucceeds(leave(db, family, remaining, 'second'));
    assert.equal((await getDoc(card(db, family))).exists(), false);
    const saved = (await getDoc(person(db))).data();
    assert.deepEqual(saved.familyIds, remaining);
    assert.equal(saved.activeFamilyId, 'second');
    assert.deepEqual((await getDoc(card(db, 'second'))).data(), retainedBefore);

    // A replay after the first transaction committed performs no writes.
    await assertSucceeds(leave(db, family, remaining, 'second'));
    assert.deepEqual((await getDoc(person(db))).data().familyIds, remaining);
    assert.deepEqual((await getDoc(card(db, 'second'))).data(), retainedBefore);
  });

  test('profile: failed leave rolls back both documents and a later invitation is never deleted by retry', async () => {
    const db = await seed();
    const remaining = groups.filter(group => group !== family);
    const batch = writeBatch(db);
    batch.delete(card(db, family));
    batch.update(person(db), { familyIds: remaining, activeFamilyId: 'second' });
    batch.update(card(db, 'second'), { role: 'OWNER' });
    await assertFails(batch.commit());
    assert.equal((await getDoc(card(db, family))).exists(), true);
    assert.deepEqual((await getDoc(person(db))).data().familyIds, groups);
    assert.equal((await getDoc(person(db))).data().activeFamilyId, family);

    await assertSucceeds(leave(db, family, remaining, 'second'));
    await environment().withSecurityRulesDisabled(async context => {
      await setDoc(card(context.firestore(), family), { uid, status: 'PENDING_APPROVAL', role: 'ADULT' });
    });
    await assert.rejects(leave(db, family, remaining, 'second'));
    assert.equal((await getDoc(card(db, family))).exists(), true);
  });

  test('profile: a family administrator cannot read or change the member private record', async () => {
    await seed();
    const db = as('admin');
    await assertSucceeds(getDoc(card(db, family)));
    await assertFails(getDoc(person(db)));
    await assertFails(updateDoc(person(db), { shareContact: true }));
  });
}
