import test from 'node:test';
import assert from 'node:assert/strict';
import {UPRIGHT93,checkOrient93,orient93,isUpright93,orientedSize93,sourceCrop93,drawOriented93,reverseTime93,reversePull93} from '../../web/video-turn-reverse.mjs';
const all=[0,90,180,270].flatMap(turn=>[false,true].map(mirror=>({turn,mirror})));
// A tiny canvas: follows the transform and copies pixel centres.
function canvas(W,H){
  let m=[1,0,0,1,0,0];const stack=[],px=Array(W*H).fill('.');
  const mul=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
  return {px,rows:()=>Array.from({length:H},(_,y)=>px.slice(y*W,y*W+W).join('')),save(){stack.push(m);},restore(){m=stack.pop();},translate(x,y){m=mul(m,[1,0,0,1,x,y]);},scale(x,y){m=mul(m,[x,0,0,y,0,0]);},transform(...t){m=mul(m,t);},
    drawImage(s,sx,sy,sw,sh,dx,dy,dw,dh){for(let j=0;j<dh;j++)for(let i=0;i<dw;i++){const x=dx+i+.5,y=dy+j+.5,X=Math.floor(m[0]*x+m[2]*y+m[4]),Y=Math.floor(m[1]*x+m[3]*y+m[5]);px[Y*W+X]=s[Math.floor(sy+(j+.5)*sh/dh)][Math.floor(sx+(i+.5)*sw/dw)];}}};
}
const S=['ABC','DEF'],show=o=>{const z=orientedSize93(3,2,o),c=canvas(z.width,z.height);drawOriented93(c,S,3,2,o,{x:0,y:0,...z},{left:0,top:0,...z});return c.rows();};
const right=r=>[...r[0]].map((_,x)=>r.map(l=>l[x]).reverse().join('')),across=r=>r.map(l=>[...l].reverse().join('')),down=r=>[...r].reverse();
test('W93 each button does what its name says, from every position',()=>{
  for(const o of all){const now=show(o);
    assert.deepEqual(show(orient93(o,'right')),right(now));assert.deepEqual(show(orient93(o,'left')),right(right(right(now))));
    assert.deepEqual(show(orient93(o,'flip-across')),across(now));assert.deepEqual(show(orient93(o,'flip-down')),down(now));
    assert.deepEqual(show(orient93(o,'reset')),S);}
});
test('W93 eight positions, each different; undoing gives the same record',()=>{
  assert.equal(new Set(all.map(o=>show(o).join())).size,8);
  for(const o of all){assert.deepEqual(orient93(orient93(o,'right'),'left'),o);for(const f of ['flip-across','flip-down'])assert.deepEqual(orient93(orient93(o,f),f),o);assert.equal(isUpright93(o),!o.turn&&!o.mirror);}
});
test('W93 a crop on the turned picture shows the same part of it',()=>{
  const big=Array.from({length:4},(_,y)=>Array.from({length:6},(_,x)=>String.fromCharCode(65+y*6+x)).join(''));
  for(const o of all){const z=orientedSize93(6,4,o),whole=canvas(z.width,z.height);drawOriented93(whole,big,6,4,o,{x:0,y:0,...z},{left:0,top:0,...z});
    const part=canvas(2,3);drawOriented93(part,big,6,4,o,{x:1,y:1,width:2,height:3},{left:0,top:0,width:2,height:3});
    assert.deepEqual(part.rows(),whole.rows().slice(1,4).map(l=>l.slice(1,3)),JSON.stringify(o));}
});
test('W93 broken records are refused; a clip without one is upright',()=>{
  assert.equal(checkOrient93(undefined),UPRIGHT93);
  for(const v of [null,{},{turn:45,mirror:false},{turn:90},{turn:'90',mirror:false},{turn:0,mirror:0},{turn:0,mirror:false,x:1}])assert.throws(()=>checkOrient93(v),/Invalid clip rotation/);
  assert.throws(()=>orient93(UPRIGHT93,'spin'),/Unknown/);
});
test('W93 reversed pictures are the forward ones in the opposite order, at each speed and rate',()=>{
  for(const fps of [24,25,30,60])for(const speed of [.5,1,2]){
    const seg={sourceStart:1.2,sourceEnd:3.2,speed},n=Math.round(2/speed*fps),step=speed/fps;
    const at=t=>Math.floor((t-1.2)/step+.01),f=Array.from({length:n},(_,k)=>at(1.2+k/fps*speed)),r=Array.from({length:n},(_,k)=>at(reverseTime93(seg,k/fps,fps)));
    assert.deepEqual(r,[...f].reverse());}
  assert.throws(()=>reverseTime93({sourceStart:1,sourceEnd:1,speed:1},0,30),/Invalid/);
});
test('W93 reversed sound is exact in blocks of any size, and twice gives the original',async()=>{
  const L=Float32Array.from({length:1000},(_,i)=>i/1000),R=L.map(x=>-x),pull=async(s,n)=>[L.slice(s,s+n),R.slice(s,s+n)];
  const read=async(p,b)=>{const out=[[],[]];for(let s=0;s<1000;s+=b)(await p(s,Math.min(b,1000-s))).forEach((d,c)=>out[c].push(...d));return out;};
  const back=reversePull93(pull,1000);
  for(const b of [1,7,256,1000])assert.deepEqual(await read(back,b),[[...L].reverse(),[...R].reverse()]);
  assert.deepEqual(await read(reversePull93(back,1000),128),[[...L],[...R]]);assert.equal(L[1],Math.fround(.001));
  await assert.rejects(back(999,2),/range/);await assert.rejects(reversePull93(async()=>[new Float32Array(1)],10)(0,5),/incomplete/);
});
