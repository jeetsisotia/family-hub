import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  REVIEW_INTERVAL_DAYS, parseDecisionOptions, decisionTally, decisionLeader, decisionsOverview,
  flashcardStamp, reviewFlashcard, dueFlashcards, studyOverview, lifePlan, withLifeDocuments
} from "../../web/life-tools.mjs";

const DAY = 86400000, now = 1700000000000;
const state = (items = [], extra = {}) => ({ items, user: { uid: "alice", name: "Alice" }, familyId: "family", space: "all", admin: false, now, ...extra });
const decision = (extra = {}) => ({ id: "decision", type: "decision", _private: false, title: "Weekend", options: ["Goa", "Manali"],
  votes: { bob: "Goa" }, status: "Open", createdByUid: "alice", createdByName: "Alice", createdAt: now - DAY, ...extra });
const card = (extra = {}) => ({ id: "card", type: "flashcard", _private: true, deck: "Science", front: "Question", back: "Answer", box: 1, nextReview: 0, ...extra });
const selected = { id: "decision", private: false };
const grade = (extra = {}) => ({ kind: "flashcard-review", operationId: "review_001", record: { id: "card", private: true }, expected: { box: 1, nextReview: 0 }, knew: true, ...extra });

test("decision choices match Android's parsing, stable tally, tie and no-vote rules", () => {
  assert.deepEqual(parseDecisionOptions("Goa, Manali\nGoa ,  "), ["Goa", "Manali"]);
  assert.deepEqual(parseDecisionOptions("a,b,c,d,e,f,g,h,i,j"), ["a", "b", "c", "d", "e", "f", "g", "h"]);
  assert.deepEqual(decisionTally(["Goa", "Manali"], { a: "Goa", b: "Manali", ignored: "Elsewhere" }), [{ option: "Goa", votes: 1 }, { option: "Manali", votes: 1 }]);
  assert.equal(decisionLeader(["Goa", "Manali"], { a: "Goa", b: "Goa", c: "Manali" }), "Goa");
  assert.equal(decisionLeader(["Goa", "Manali"], { a: "Goa", b: "Manali" }), null);
  assert.equal(decisionLeader(["Goa"], {}), null);
});

test("proposal creation uses native fields and stable create-only IDs for safe retries", () => {
  const intent = { kind: "decision-create", operationId: "proposal_001", title: " Weekend ", options: "Goa, Manali, Goa", details: " Three days " };
  const plan = lifePlan(intent, state());
  assert.equal(plan.mutations.length, 1);
  assert.equal(plan.mutations[0].private, false);
  assert.equal(plan.mutations[0].createOnly, true);
  assert.equal(plan.mutations[0].id, "web_decision_proposal_001");
  assert.deepEqual(plan.mutations[0].data.options, ["Goa", "Manali"]);
  assert.equal(plan.mutations[0].data.status, "Open");
  assert.equal(plan.mutations[0].data.createdByUid, "alice");
  assert.equal(plan.mutations[0].data.details, "Three days");
  const saved = { ...plan.mutations[0].data, id: plan.mutations[0].id, _private: false };
  assert.equal(lifePlan(intent, state([saved])).alreadyRecorded, true);
  assert.throws(() => lifePlan(intent, state([], { space: "personal" })), /Family space/);
  assert.throws(() => lifePlan({ ...intent, options: "One, One" }, state()), /two different options/);
});

test("transaction overlay preserves concurrent votes and writes only the current actor's choice", () => {
  const initial = state([decision()]);
  const intent = { kind: "decision-vote", record: selected, option: "Manali", uid: "bob" };
  const fresh = withLifeDocuments(initial, [{ collection: "items", ...selected, data: decision({ votes: { bob: "Goa", carol: "Manali" } }) }]);
  const plan = lifePlan(intent, fresh);
  assert.deepEqual(plan.mutations[0].data.votes, { bob: "Goa", carol: "Manali", alice: "Manali" });
  assert.deepEqual(initial.items[0].votes, { bob: "Goa" });
  assert.throws(() => lifePlan({ ...intent, option: "Unknown" }, initial), /one of/);
  assert.throws(() => lifePlan(intent, state([decision({ status: "Decided" })])), /voting is closed/);
  assert.equal(lifePlan(intent, state([decision({ votes: { alice: "Manali" } })])).mutations.length, 0);
});

test("finalization requires the proposer/admin and the same clear leader the user reviewed", () => {
  const intent = { kind: "decision-finalize", record: selected, option: "Goa" };
  const plan = lifePlan(intent, state([decision()]));
  assert.equal(plan.mutations[0].data.status, "Decided");
  assert.equal(plan.mutations[0].data.decidedOption, "Goa");
  assert.equal(plan.mutations[0].data.decidedAt, now);
  assert.throws(() => lifePlan(intent, state([decision({ createdByUid: "someone-else" })])), /Only the person/);
  assert.equal(lifePlan(intent, state([decision({ createdByUid: "someone-else" })], { admin: true })).mutations.length, 1);
  assert.throws(() => lifePlan(intent, state([decision({ votes: { bob: "Goa", carol: "Manali" } })])), /tie/);
  const latest = withLifeDocuments(state([decision()]), [{ collection: "items", ...selected, data: decision({ votes: { bob: "Manali" } }) }]);
  assert.throws(() => lifePlan(intent, latest), /votes changed/);
});

test("study intervals match the native Leitner definition and Kotlin examples", () => {
  const native = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/core/platform/PlatformLogic.kt", import.meta.url), "utf8");
  const intervals = native.match(/val INTERVAL_DAYS = listOf\(([^)]+)\)/)[1].split(",").map(Number);
  assert.deepEqual(REVIEW_INTERVAL_DAYS, intervals);
  assert.deepEqual(reviewFlashcard(card(), true, 10 * DAY), { box: 2, nextReview: 13 * DAY });
  assert.deepEqual(reviewFlashcard(card({ box: 4 }), false, 10 * DAY), { box: 1, nextReview: 11 * DAY });
  assert.deepEqual(reviewFlashcard(card({ box: 5 }), true, 0), { box: 5, nextReview: 30 * DAY });
  for (let box = 1; box <= 5; box++) {
    const review = reviewFlashcard(card({ box }), true, now);
    assert.equal(review.nextReview - now, REVIEW_INTERVAL_DAYS[Math.min(box + 1, 5)] * DAY);
  }
});

test("due queues preserve box/date ordering, decks and private/shared equal-ID identity", () => {
  const cards = [card({ id: "later", box: 2, nextReview: 1 }), card({ id: "first", box: 1, nextReview: 5 }),
    card({ id: "oldest", box: 1, nextReview: 0 }), card({ id: "future", nextReview: now + DAY }),
    card({ id: "gone", isDeleted: true }), card({ id: "family", _private: false, deck: "Travel" })];
  assert.deepEqual(dueFlashcards(cards, now).map((row) => row.id), ["oldest", "family", "first", "later"]);
  const personal = studyOverview(state(cards, { space: "personal" }));
  assert.deepEqual(personal.decks, ["Science"]);
  assert.equal(personal.nextReview, now + DAY);
  assert.equal(studyOverview(state(cards), "Travel").due.length, 1);
  const sameIds = state([card(), card({ _private: false })]);
  const overlaid = withLifeDocuments(sameIds, [{ collection: "items", id: "card", private: true, data: { type: "flashcard", front: "Updated private" } }]);
  assert.equal(overlaid.items.find((row) => !row._private).front, "Question");
  assert.equal(overlaid.items.find((row) => row._private).front, "Updated private");
});

test("card grading is idempotent and rejects a stale answer after another device reviewed it", () => {
  const initial = state([card()]), first = lifePlan(grade(), initial);
  assert.equal(first.mutations[0].data.box, 2);
  assert.equal(first.mutations[0].data.nextReview, now + 3 * DAY);
  const saved = { ...card(), ...first.mutations[0].data };
  assert.equal(lifePlan(grade(), state([saved])).alreadyRecorded, true);
  assert.throws(() => lifePlan(grade({ operationId: "review_002" }), state([saved])), /another device/);
  const fresh = withLifeDocuments(initial, [{ collection: "items", id: "card", private: true, data: { ...card(), box: 3, nextReview: now + 7 * DAY } }]);
  assert.throws(() => lifePlan(grade(), fresh), /another device/);
  assert.deepEqual(flashcardStamp(initial.items[0]), { box: 1, nextReview: 0 });
});

test("deleted/missing records, invalid scopes and future card reviews cannot be recreated by actions", () => {
  assert.throws(() => lifePlan(grade(), state([card({ isDeleted: true })])), /removed/);
  assert.throws(() => lifePlan(grade(), withLifeDocuments(state([card()]), [{ collection: "items", id: "card", private: true, data: null }])), /removed/);
  assert.throws(() => lifePlan(grade({ record: { id: "../card", private: true } }), state([card()])), /unavailable/);
  assert.throws(() => lifePlan(grade({ expected: { box: 1, nextReview: now + DAY } }), state([card({ nextReview: now + DAY })])), /not due/);
  const rows = decisionsOverview(state([decision(), decision({ id: "mine", _private: true }), decision({ id: "deleted", isDeleted: true })], { space: "family" }));
  assert.deepEqual(rows.map((row) => row.id), ["decision"]);
});
