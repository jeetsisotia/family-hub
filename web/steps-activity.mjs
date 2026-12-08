// Personal step totals from the existing Android -> Firestore activity contract.
// Read-only. No Health Connect permissions, inferred readings or new database writes.
function normalizeDay(raw) {
  if (typeof raw !== "string") return null;
  const iso = raw.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [year, month, day] = iso.split("-").map(Number);
  return key(new Date(year, month - 1, day)) === iso ? iso : null;
}
function key(date){
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
function safeSteps(value){
  return typeof value==="number"&&Number.isSafeInteger(value)&&value>=0&&value<=2000000?value:null;
}
function safeGoal(value){
  return typeof value==="number"&&Number.isSafeInteger(value)&&value>=100&&value<=1000000?value:null;
}
function safeTimestamp(value){
  return typeof value==="number"&&Number.isFinite(value)&&value>946684800000&&value<4102444800000?value:null;
}
export function summarizePrivateSteps(activity, now=Date.now(), windowDays=7){
  const when=Number.isFinite(now)?new Date(now):new Date();
  const countDays=Number.isInteger(windowDays)?Math.min(60,Math.max(1,windowDays)):7;
  const byDay=new Map();
  const todayKey=key(when);
  for(const row of (Array.isArray(activity)?activity:[])){
    if(!row||typeof row!=="object"||row.isDeleted===true)continue;
    const day=normalizeDay(row.day ?? row.id);
    if(!day || day > todayKey)continue;
    const value=safeSteps(row.dailyStepCount);
    if(value===null)continue; // Water-only entries are not zero-step readings.
    const goal=safeGoal(row.dailyStepGoal),updatedAt=safeTimestamp(row.stepsUpdatedAt);
    const candidate={day,steps:value,goal,updatedAt};
    const previous=byDay.get(day);
    if(!previous||(candidate.updatedAt||0)>=(previous.updatedAt||0))byDay.set(day,candidate);
  }
  const days=[];
  for(let offset=countDays-1;offset>=0;offset--){
    const date=new Date(when.getFullYear(),when.getMonth(),when.getDate());
    date.setDate(date.getDate()-offset);
    const day=key(date),record=byDay.get(day)||null;
    days.push({day,recorded:!!record,steps:record?.steps??null,goal:record?.goal??null,updatedAt:record?.updatedAt??null});
  }
  const today=days[days.length-1];
  const recorded=days.filter(row=>row.recorded);
  const latest=[...byDay.values()].sort((a,b)=>b.day.localeCompare(a.day))[0]||null;
  return {
    today,days,latest,recordedDays:recorded.length,
    totalSteps:recorded.length?recorded.reduce((sum,row)=>sum+row.steps,0):null,
    missingDays:days.length-recorded.length
  };
}
