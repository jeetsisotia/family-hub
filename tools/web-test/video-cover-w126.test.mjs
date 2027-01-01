import test from 'node:test';
import assert from 'node:assert/strict';
import {SHAPES126,crop126,place126,fileName126,newCover126,drawCover126} from '../../web/video-cover.mjs';
test('W126 the picture always fills the thumbnail and stays inside itself',()=>{
 for(const [,,,w,h] of SHAPES126)for(const [pw,ph] of [[1920,1080],[1080,1920],[500,500]])for(const zoom of [0,1,2.5,9])for(const x of [-1,0,.4,2]){
  const c=crop126(pw,ph,w,h,{zoom,x,y:x});assert.ok(c.x>=-1e-9&&c.y>=-1e-9&&c.x+c.width<=pw+1e-6&&c.y+c.height<=ph+1e-6);assert.ok(Math.abs(c.width/c.height-w/h)<1e-9);}
 const c=crop126(1920,1080,1280,720);assert.deepEqual([c.x,c.y,c.width,c.height],[0,0,1920,1080]);
});
test('W126 things stay on the thumbnail and the file has a safe name',()=>{
 assert.deepEqual(place126({id:1,x:.5,y:.5},-3,1.4),{id:1,x:0,y:1});
 const day=new Date(2027,0,1);assert.equal(fileName126('a/b: "trip" ','image/png',day),'a b trip thumbnail 2027-01-01.png');assert.equal(fileName126('','image/jpeg',day),'Video thumbnail 2027-01-01.jpg');assert.equal(fileName126('हिमाचल','image/jpeg',day),'हिमाचल thumbnail 2027-01-01.jpg');
});
test('W126 long words are made smaller until they fit, every line is drawn',()=>{
 const drawn=[];const g={save(){},restore(){},fillRect(){},drawImage(){},beginPath(){},roundRect(){},fill(){},strokeText(){},fillText(t,x,y){drawn.push([t,this.font,x,y]);},measureText(t){return {width:t.length*parseFloat(/([\d.]+)px/.exec(this.font)[1])*.6};}};
 const cover={...newCover126(),items:[{id:1,text:'A very long title that never fits on one line\nshort',style:'bold',size:30,x:.5,y:.5}]},[box]=drawCover126(g,1280,720,cover,null);
 assert.equal(drawn.length,2);const size=parseFloat(/([\d.]+)px/.exec(drawn[0][1])[1]);assert.ok(size<216&&drawn[0][0].length*size*.6<=1280*.94+1);assert.ok(drawn[1][3]>drawn[0][3]);assert.ok(box.w>0&&box.h>size*2);
});
