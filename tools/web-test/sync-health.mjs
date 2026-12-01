import assert from "node:assert/strict";
import { describeSyncSources } from "../../web/sync-health.mjs";

function src(tag, extra = {}) {
  return { tag, ready: true, fromCache: false, pending: false, error: null, lastVerifiedAt: 10000, ...extra };
}
const live = describeSyncSources([src("my expenses"), src("shared tasks")]);
assert.equal(live.code, "live");
assert.equal(live.label, "Up to date");
assert.equal(live.sourceCount, 2);
assert.equal(live.verified, 2);
assert.equal(live.latestConfirmedAt, 10000);
assert.equal(live.rows[0].label, "Server confirmed");

const pending = describeSyncSources([src("my expenses", {pending:true}), src("my tasks")]);
assert.equal(pending.code, "saving");
assert.equal(pending.pending, 1);
assert.equal(pending.verified, 1);
assert.equal(pending.rows[0].label, "Pending write");
assert.ok(!pending.description.includes("All changes saved"));

const disconnected = describeSyncSources([src("my expenses", {pending:true})], {online:false});
assert.equal(disconnected.code, "offline-pending");
assert.ok(disconnected.description.toLowerCase().includes("reconnect"));
assert.equal(describeSyncSources([src("my expenses")], {online:false}).code, "offline");

const cache = describeSyncSources([src("my items", {fromCache:true,ready:true,lastVerifiedAt:null})]);
assert.equal(cache.code, "cached");
assert.equal(cache.verified, 0);
assert.equal(cache.latestConfirmedAt, null);
assert.equal(cache.rows[0].label, "Cached");

const connecting = describeSyncSources([src("my items",{ready:false,fromCache:true})]);
assert.equal(connecting.code, "connecting");
assert.equal(describeSyncSources([]).code, "connecting");

const denied = describeSyncSources([src("shared family",{error:"permission-denied"}),src("my tasks")]);
assert.equal(denied.code, "error");
assert.equal(denied.errors, 1);
assert.equal(denied.rows[0].code, "error");

const example = describeSyncSources([src("Sensitive family name")], {demo:true});
assert.equal(example.code, "preview");
assert.equal(example.sourceCount,0);
assert.deepEqual(example.rows,[]);
assert.equal(example.latestConfirmedAt,null);

const previous = describeSyncSources([src("Old account expenses",{lastVerifiedAt:9000})]);
const switched = describeSyncSources([]); // caller clears syncSources during account transition
assert.equal(previous.sourceCount,1);
assert.equal(switched.sourceCount,0);
assert.equal(switched.latestConfirmedAt,null);
assert.ok(!JSON.stringify(switched).includes("Old account"));

const hostile = describeSyncSources([src("<img onerror=alert(1)>")]);
assert.equal(hostile.rows[0].tag, "<img onerror=alert(1)>");
assert.ok(hostile.rows.every(row => typeof row.tag === "string")); // UI uses textContent only

console.log("ALL PASSED (sync states, cache/pending/permissions, demo, and account switching)");
