import assert from "node:assert/strict";
import { summarizePrivateSteps } from "../../web/steps-activity.mjs";

const time=new Date(2026,11,2,12).getTime();
const empty=summarizePrivateSteps([],time);
assert.equal(empty.recordedDays,0);
assert.equal(empty.totalSteps,null,"No sensor reading must never look like a zero-step day");
assert.equal(empty.today.steps,null);
assert.equal(empty.days.length,7);
const rows=[
  {id:"2026-12-02",day:"2026-12-02",steps:0,goal:8000,updatedAt:time-10000},
  {id:"2026-12-01",steps:9300,goal:7000,updatedAt:time-86400000},
  {id:"2026-12-01",steps:9200,goal:7000,updatedAt:time-90000000},
  {id:"2026-11-30",water:8,updatedAt:time-2*86400000},
  {id:"2026-11-29",steps:-10},
  {id:"2026-11-28",steps:2000001},
  {id:"2026-11-27",steps:"1234"},
  {id:"2026-11-26",steps:4000,goal:4500,updatedAt:time-6*86400000},
  {id:"2026-12-22",steps:9999},
  {id:"bogus",steps:55}
];
const result=summarizePrivateSteps(rows,time);
assert.equal(result.today.recorded,true);
assert.equal(result.today.steps,0,"An explicit zero reading is still recorded");
assert.equal(result.today.goal,8000);
assert.equal(result.recordedDays,3);
assert.equal(result.totalSteps,13300);
assert.equal(result.days[4].recorded,false,"Water-only document is NOT a steps sample");
assert.equal(result.days[5].steps,9300,"Newest timestamp wins for same day");
assert.equal(result.days[0].steps,4000);
assert.equal(result.missingDays,4);
assert.equal(result.latest.day,"2026-12-02");
assert.equal(summarizePrivateSteps(rows,time,30).days.length,30);
assert.equal(summarizePrivateSteps(rows,time,999).days.length,60);
assert.equal(summarizePrivateSteps(rows,time,0).days.length,1);
console.log("PASS: private sensor steps preserve honest missing days, recorded zeros, goals and history.");
