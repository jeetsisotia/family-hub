import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {videoHdr93,videoMatrix86} from '../../web/video-editor-core.mjs';
const make=(dir,name,transfer)=>{const file=join(dir,name),r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=red:s=64x32:r=10:d=1','-c:v','libx264','-pix_fmt','yuv420p',...(transfer?['-color_primaries','bt2020','-color_trc',transfer,'-colorspace','bt2020nc','-movflags','+write_colr']:[]),file]);assert.equal(r.status,0,String(r.stderr));return new Blob([readFileSync(file)]);};
test('W93 HDR is told from the file, never guessed',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'sarah-hdr-'));
 try{
  assert.equal(await videoHdr93(make(dir,'pq.mp4','smpte2084')),'PQ');assert.equal(await videoHdr93(make(dir,'hlg.mov','arib-std-b67')),'HLG');
  assert.equal(await videoHdr93(make(dir,'plain.mp4')),null);assert.equal(await videoHdr93(make(dir,'sdr.mp4','bt709')),null);
  const whole=make(dir,'x.mp4','smpte2084');assert.deepEqual(await videoMatrix86(whole),[1,0,0,1]);
  for(const cut of [0,7,40,whole.size-300])assert.equal(await videoHdr93(whole.slice(0,cut)),null);
  assert.equal(await videoHdr93(new Blob([new Uint8Array(500).fill(255)])),null);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
