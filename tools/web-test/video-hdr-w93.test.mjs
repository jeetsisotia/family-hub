import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {videoHdr93,videoMatrix86} from '../../web/video-editor-core.mjs';
const make=(dir,name,transfer)=>{const file=join(dir,name),r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=red:s=64x32:r=10:d=1','-c:v','libx264','-pix_fmt','yuv420p',...(transfer?['-vf','setparams=color_primaries=bt2020:color_trc='+transfer+':colorspace=bt2020nc','-color_primaries','bt2020','-color_trc',transfer,'-colorspace','bt2020nc','-movflags','+write_colr']:[]),file]);assert.equal(r.status,0,String(r.stderr));
 // Newer ffmpeg takes these labels from the pictures only; without them the sample is not HDR.
 if(transfer)assert.match(String(spawnSync('ffprobe',['-v','error','-show_entries','stream=color_transfer','-of','csv=p=0',file]).stdout),new RegExp('^'+transfer),'the sample carries its label');
 return new Blob([readFileSync(file)]);};
// The website's own check has no ffmpeg. Only there the sample cannot be made; the
// unit tests and the full Studio run install it and must run this.
const tools=['ffmpeg','ffprobe'].every(t=>spawnSync(t,['-version']).status===0),need=process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_WORKFLOW!=='Deploy web app';
test('W93 HDR is told from the file, never guessed',{skip:!tools&&!need&&'ffmpeg is not installed here'},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'sarah-hdr-'));
 try{
  assert.equal(await videoHdr93(make(dir,'pq.mp4','smpte2084')),'PQ');assert.equal(await videoHdr93(make(dir,'hlg.mov','arib-std-b67')),'HLG');
  assert.equal(await videoHdr93(make(dir,'plain.mp4')),null);assert.equal(await videoHdr93(make(dir,'sdr.mp4','bt709')),null);
  const whole=make(dir,'x.mp4','smpte2084');assert.deepEqual(await videoMatrix86(whole),[1,0,0,1]);
  // Cut inside the header, right before the label, wherever this ffmpeg puts it.
  const label=Buffer.from(await whole.arrayBuffer()).lastIndexOf('colr');assert.ok(label>100,'the sample has a label');
  for(const cut of [0,7,40,label-20,label-4,label+4])assert.equal(await videoHdr93(whole.slice(0,cut)),null);
  assert.equal(await videoHdr93(new Blob([new Uint8Array(500).fill(255)])),null);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
