import assert from "node:assert/strict";
import { stepTrend, summarizePrivateSteps } from "../../web/steps-activity.mjs";

const time=new Date(2026,11,2,12).getTime();
const empty=summarizePrivateSteps([],time);
assert.equal(empty.recordedDays,0);
assert.equal(empty.totalSteps,null,"No sensor reading must never look like a zero-step day");
assert.equal(empty.today.steps,null);
assert.equal(empty.days.length,7);
const rows=[
  {id:"20261202",day:"20261202",dailyStepCount:0,dailyStepGoal:8000,stepsUpdatedAt:time-10000},
  {id:"20261201",dailyStepCount:9300,dailyStepGoal:7000,stepsUpdatedAt:time-86400000},
  {id:"2026-12-01",dailyStepCount:9200,dailyStepGoal:7000,stepsUpdatedAt:time-90000000},
  {id:"2026-11-30",water:8,stepsUpdatedAt:time-2*86400000},
  {id:"2026-11-29",dailyStepCount:-10},
  {id:"2026-11-28",dailyStepCount:2000001},
  {id:"2026-11-27",dailyStepCount:"1234"},
  {id:"2026-11-26",dailyStepCount:4000,dailyStepGoal:4500,stepsUpdatedAt:time-6*86400000},
  {id:"2026-12-22",dailyStepCount:9999},
  {id:"bogus",dailyStepCount:55}
];
rows.push(
  {id:"2026-12-02", steps:395128, updatedAt:time},
  {id:"2026-11-29", steps:150346, updatedAt:time}
);
assert.equal(summarizePrivateSteps([{id:"2026-12-02", steps:395128}],time).today.recorded,false);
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

assert.equal(stepTrend(rows,time,"day").at(-1).steps,0);
assert.equal(stepTrend(rows,time,"week").length,7);
assert.equal(stepTrend(rows,time,"month").length,30);
const year=stepTrend(rows,time,"year");
assert.equal(year.length,12);
assert.equal(year.at(-1).day,"2026-12");
assert.equal(year.at(-1).steps,9300);
assert.equal(year.at(-2).steps,4000);
assert.equal(year.at(-3).steps,null);
