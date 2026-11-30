/** Pure offline fitness plan builder shared by the web/PWA coach. */
const MOVES = [
  {n:"Chair squat",e:["bodyweight"],f:"Legs",a:["knee"],alt:"Glute bridge or supported sit-to-stand"},
  {n:"Glute bridge",e:["bodyweight"],f:"Glutes",a:["back"],alt:"Standing hip extension with support"},
  {n:"Wall push-up",e:["bodyweight"],f:"Chest",a:["shoulder","wrist"],alt:"Skip pressing if it causes discomfort"},
  {n:"Bird dog",e:["bodyweight"],f:"Core",a:["back","wrist"],alt:"Seated abdominal brace"},
  {n:"Dead bug",e:["bodyweight"],f:"Core",a:["back"],alt:"Seated abdominal brace"},
  {n:"Standing calf raise",e:["bodyweight"],f:"Calves",a:["ankle"],alt:"Seated calf raise if comfortable"},
  {n:"Supported hip hinge",e:["bodyweight"],f:"Posterior chain",a:["back"],alt:"Glute bridge if comfortable"},
  {n:"March in place",e:["bodyweight"],f:"Cardio",a:["knee","ankle"],alt:"Seated marching"},
  {n:"Brisk walk",e:["bodyweight","outdoor","treadmill"],f:"Cardio",a:["knee","ankle"],alt:"Easy flat walk only if pain-free"},
  {n:"Resistance-band row",e:["resistance bands"],f:"Back",a:["shoulder"],alt:"Very light band movement only if cleared"},
  {n:"Dumbbell row",e:["dumbbells"],f:"Back",a:["back","shoulder"],alt:"Light resistance-band row"},
  {n:"Dumbbell floor press",e:["dumbbells"],f:"Chest",a:["shoulder","wrist"],alt:"Skip pressing if it causes discomfort"},
  {n:"Goblet squat",e:["dumbbells","kettlebell"],f:"Legs",a:["knee","back"],alt:"Supported sit-to-stand"},
  {n:"Lat pulldown",e:["gym machines"],f:"Back",a:["shoulder"],alt:"Light band row"},
  {n:"Seated cable row",e:["gym machines"],f:"Back",a:["shoulder"],alt:"Light band row"},
  {n:"Leg press",e:["gym machines"],f:"Legs",a:["knee","back"],alt:"Supported sit-to-stand"},
  {n:"Stationary cycling",e:["bike","gym machines"],f:"Cardio",a:["knee"],alt:"Seated marching"},
  {n:"Treadmill walk",e:["treadmill","gym machines"],f:"Cardio",a:["knee","ankle"],alt:"Seated marching"},
  {n:"Dumbbell shoulder press",e:["dumbbells"],f:"Shoulders",a:["shoulder","back"],alt:"Skip overhead work"},
  {n:"Barbell deadlift",e:["barbell"],f:"Posterior chain",a:["back","knee"],alt:"Supported hip hinge only if cleared"},
  {n:"Seated cat-cow",e:["bodyweight"],f:"Mobility",a:["back"],alt:"Gentle seated breathing and posture reset"},
  {n:"Standing hip flexor stretch",e:["bodyweight"],f:"Mobility",a:["knee"],alt:"Seated hip flexor stretch"},
  {n:"Chest opener stretch",e:["bodyweight"],f:"Mobility",a:["shoulder"],alt:"Gentle shoulder blade squeezes"},
  {n:"Seated hamstring stretch",e:["bodyweight"],f:"Mobility",a:["back"],alt:"Gentle seated leg extension"},
  {n:"Ankle circles",e:["bodyweight"],f:"Mobility",a:["ankle"],alt:"Gentle toe movement while seated"}
];

export function buildFitnessPlan(p) {
  const eq = new Set(["bodyweight"].concat(p.age < 18 ? [] : String(p.equipment || "").toLowerCase().split(",").map(x => x.trim()).filter(Boolean)));
  if (p.age >= 18 && p.setting === "Outdoor") eq.add("outdoor");
  const tags = new Set(String(p.limitations || "").toLowerCase().split(",").map(x => x.trim()).filter(Boolean).flatMap(x =>
    x.includes("knee") ? ["knee"] : x.includes("back") || x.includes("spine") ? ["back"] : x.includes("shoulder") ? ["shoulder"] : x.includes("wrist") ? ["wrist"] : x.includes("ankle") ? ["ankle"] : [x]));
  const usable = MOVES.filter(m => m.e.some(e => eq.has(e)) && !m.a.some(a => tags.has(a)));
  const mobilityGoal = p.goal === "Mobility & flexibility";
  const strength = usable.filter(m => m.f !== "Cardio" && (mobilityGoal ? m.f === "Mobility" : m.f !== "Mobility")), cardio = usable.some(m => m.f === "Cardio");
  const sets = p.level === "Beginner" ? 2 : p.level === "Advanced" ? 4 : 3;
  const reps = p.goal === "Strength" ? "5–8" : p.goal === "Mobility & flexibility" ? "30–45 sec, controlled" : "8–12, comfortable pace";
  const names = ["Workout A","Workout B","Workout C","Workout D","Workout E","Workout F"];
  const sessions = Array.from({length:p.days}, (_,d) => {
    const moves = strength.length ? Array.from({length:Math.min(4,strength.length)},(_,n)=>strength[(d*2+n)%strength.length]).filter((m,i,a)=>a.findIndex(x=>x.n===m.n)===i) : [];
    return {title:names[d],focus:p.goal==="Build muscle"?"Strength and muscle · controlled progression":p.goal==="Weight management"?"Full body · sustainable activity":p.goal==="Mobility & flexibility"?"Mobility · gentle range of motion":"Full body · steady progress",moves:moves.map(m=>({name:m.n,sets:sets,reps:reps,alternative:m.alt}))};
  });
  return {sessions:sessions,cardioMinutes:cardio?(["Weight management","Improve stamina"].includes(p.goal)?Math.min(25,Math.max(10,Math.floor(p.minutes/3))):Math.min(15,Math.max(8,Math.floor(p.minutes/4)))):0,
    recovery:"Leave at least one recovery day between hard sessions. Increase repetitions or load gradually only when the current level feels controlled.",
    nutrition:"Build meals around vegetables/fruit, a protein source (dal, beans, paneer, curd, eggs, fish, chicken or soy), and high-fibre carbohydrates. Drink water regularly; avoid crash diets or unverified supplements.",
    safety:(p.age<18?"Because you are under 18, avoid weight-loss targets and heavy unsupervised lifting; involve a parent/guardian and a qualified coach. ":"")+
      (tags.size?"Movements tagged for your selected limitation were excluded. This is not medical clearance; stop if you feel pain and consult a qualified clinician or physiotherapist.":"Start easy, use a comfortable range of motion, and stop if you feel pain, dizziness or unusual breathlessness.")};
}
