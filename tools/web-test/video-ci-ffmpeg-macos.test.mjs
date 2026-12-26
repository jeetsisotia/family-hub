import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync,symlinkSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('./video-ci-ffmpeg-macos.sh',import.meta.url));
function fixture(failure='',prepare=null){
 const root=mkdtempSync(join(tmpdir(),'sarah-ci-tools-')),bin=join(root,'mock-bin'),log=join(root,'events'),pathFile=join(root,'github-path');
 mkdirSync(bin);
 const mock=(name,body)=>writeFileSync(join(bin,name),'#!/bin/bash\nset -eu\n'+body+'\n',{mode:0o700});
 try{
  for(const name of ['mktemp','mkdir','awk','rm','chmod','cp','sha256sum']){
   const real=spawnSync('/bin/bash',['-c','command -v "$1"','bash',name],{encoding:'utf8'});
   assert.equal(real.status,0,name);symlinkSync(real.stdout.trim(),join(bin,name));
  }
  mock('uname','if [[ "$1" == -s ]]; then echo Darwin; elif [[ "$FAILURE" == arch ]]; then echo arm64; else echo x86_64; fi');
  mock('sleep','printf "backoff %s\\n" "$*" >> "$EVENTS"');
  mock('curl',`printf 'fetch %s\\n' "$*" >> "$EVENTS"
if [[ "$FAILURE" == missing ]]; then exit 0; fi
if [[ "$FAILURE" == throttle && " $* " == *'/ffmpeg-9.1.zip '* && ! -f "$EVENTS.retry" ]]; then
  printf 'throttled\\n' > "$EVENTS.retry"
  exit 22
fi
while [[ "$1" != -o ]]; do shift; done
printf 'fixture\\n' > "$2"`);
  mock('gpg',`case " $* " in
  *" --list-keys "*) echo 'pub:::::::::'; if [[ "$FAILURE" == key ]]; then echo 'fpr:::::::::BADKEY:'; else echo 'fpr:::::::::20F6EA3E0CFD6B4C53447A73476C4B611A660874:'; fi ;;
  *" --verify "*) printf 'verify %s\\n' "$*" >> "$EVENTS"; if [[ "$FAILURE" == sig ]]; then exit 1; fi ;;
  *" --import "*) printf 'import\\n' >> "$EVENTS";;
  *) exit 8;;
esac`);
  mock('unzip',`printf 'extract %s\\n' "$*" >> "$EVENTS"
printf '#!/bin/bash\\nprintf "fixture version\\\\n"\\n'`);
  const share=join(root,'share'),output=join(root,'github-output');
  const go=(mode,extra={})=>spawnSync('/bin/bash',[script,mode,share],{env:{PATH:bin,RUNNER_TEMP:root,GITHUB_PATH:pathFile,GITHUB_OUTPUT:output,EVENTS:log,FAILURE:failure,...extra},encoding:'utf8',timeout:10000});
  const read=file=>existsSync(file)?readFileSync(file,'utf8'):'';
  if(prepare)return prepare({go,share,read,pathFile,output});
  const run=go('fetch');
  return {run,events:read(log),output:read(output),shared:existsSync(join(share,'ffmpeg'))||existsSync(join(share,'ffprobe'))};
 }finally{rmSync(root,{recursive:true,force:true});}
}
test('native fixture download checks a pinned publisher, verifies both archives before extracting, records checksums after success',()=>{
 const {run,events,output}=fixture();
 assert.equal(run.status,0,run.stderr);
 for(const tool of ['ffmpeg','ffprobe']){
  const verify=events.indexOf('verify ',events.indexOf(tool+'-9.1.zip.sig'));
  const extract=events.indexOf('extract ',verify);
  assert.ok(verify>=0&&extract>verify,events);
 }
 assert.match(output,/^ffmpeg=[0-9a-f]{64}\nffprobe=[0-9a-f]{64}\n$/);
});
test('native fixture download fails closed on wrong publisher and bad signature',()=>{
 for(const reason of ['key','sig']){
  const {run,events,output,shared}=fixture(reason);
  assert.notEqual(run.status,0,reason);assert.equal(output,'');assert.equal(shared,false);
  assert.doesNotMatch(events,/extract /);
 }
});
test('native fixture install accepts only the recorded files, on Intel macOS only',()=>{
 const sums=share=>Object.fromEntries(['ffmpeg','ffprobe'].map(t=>[t.toUpperCase()+'_SHA256',createHash('sha256').update(readFileSync(join(share,t))).digest('hex')]));
 fixture('',({go,share,read,pathFile,output})=>{
  assert.equal(go('fetch').status,0);const good=sums(share);
  assert.equal(read(output),`ffmpeg=${good.FFMPEG_SHA256}\nffprobe=${good.FFPROBE_SHA256}\n`);
  for(const bad of [{},{...good,FFPROBE_SHA256:''},{...good,FFPROBE_SHA256:'0'.repeat(64)}]){assert.notEqual(go('install',bad).status,0);assert.equal(read(pathFile),'');}
  const run=go('install',good);assert.equal(run.status,0,run.stderr);assert.match(read(pathFile),/sarah-ffmpeg-bin\./);
  assert.equal(run.stdout.trim().split('\n').length,2);
  writeFileSync(join(share,'ffmpeg'),'#!/bin/bash\necho tampered\n');const before=read(pathFile);
  const changed=go('install',good);assert.notEqual(changed.status,0);assert.match(changed.stderr,/Checksum mismatch: ffmpeg/);assert.doesNotMatch(changed.stdout,/tampered/);assert.equal(read(pathFile),before);
 });
 fixture('arch',({go,share,read,pathFile})=>{assert.equal(go('fetch').status,0);assert.notEqual(go('install',sums(share)).status,0);assert.equal(read(pathFile),'');});
});

test('native fixture download retries throttling and rejects a success response with no file',()=>{
 const retry=fixture('throttle');assert.equal(retry.run.status,0,retry.run.stderr);assert.match(retry.events,/backoff 15/);
 assert.equal(retry.events.split('\n').filter(l=>l.includes('/ffmpeg-9.1.zip ')).length,2);
 const missing=fixture('missing');assert.notEqual(missing.run.status,0);assert.equal(missing.output,'');assert.doesNotMatch(missing.events,/import|verify |extract /);
 assert.match(missing.run.stderr,/download failed after bounded retries: 0x1A660874\.asc/);
});

test('a broken download is noticed and cleared away so it can be fetched again, and never accepted',()=>{
 fixture('',({go,share,read,pathFile,output})=>{
  const says=()=>read(output).match(/whole=(\w+)\n$/)?.[1],there=t=>existsSync(join(share,t));
  assert.equal(go('fetch').status,0);const sums=Object.fromEntries(['ffmpeg','ffprobe'].map(t=>[t.toUpperCase()+'_SHA256',createHash('sha256').update(readFileSync(join(share,t))).digest('hex')])),file=readFileSync(join(share,'ffmpeg'));
  assert.equal(go('arrived',sums).status,0);assert.equal(says(),'true');assert.ok(there('ffmpeg')&&there('ffprobe'));
  // Cut short: said, both removed, and installing now fails.
  writeFileSync(join(share,'ffmpeg'),file.subarray(0,5));const cut=go('arrived',sums);assert.equal(cut.status,0);assert.equal(says(),'false');assert.match(cut.stdout,/Not whole: ffmpeg/);assert.equal(there('ffmpeg')||there('ffprobe'),false);
  assert.notEqual(go('install',sums).status,0);assert.equal(read(pathFile),'');
  // Nothing came at all, or no sums were recorded: not whole either.
  assert.equal(go('arrived',sums).status,0);assert.equal(says(),'false');
  writeFileSync(join(share,'ffmpeg'),file);writeFileSync(join(share,'ffprobe'),file);assert.equal(go('arrived',{}).status,0);assert.equal(says(),'false');
  assert.equal(read(pathFile),'','telling is not installing');
 });
});
