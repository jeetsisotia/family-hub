import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync,symlinkSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('./video-ci-ffmpeg-macos.sh',import.meta.url));
function fixture(failure=''){
 const root=mkdtempSync(join(tmpdir(),'sarah-ci-tools-')),bin=join(root,'mock-bin'),log=join(root,'events'),pathFile=join(root,'github-path');
 mkdirSync(bin);
 const mock=(name,body)=>writeFileSync(join(bin,name),'#!/bin/bash\nset -eu\n'+body+'\n',{mode:0o700});
 try{
  for(const name of ['mktemp','mkdir','awk','rm','chmod']){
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
  const run=spawnSync('/bin/bash',[script],{env:{...process.env,PATH:bin,RUNNER_TEMP:root,GITHUB_PATH:pathFile,EVENTS:log,FAILURE:failure},encoding:'utf8',timeout:10000});
  return {run,events:existsSync(log)?readFileSync(log,'utf8'):'',path:existsSync(pathFile)?readFileSync(pathFile,'utf8'):''};
 }finally{rmSync(root,{recursive:true,force:true});}
}
test('native fixture install checks a pinned publisher, verifies both archives before extracting, publishes PATH after success',()=>{
 const {run,events,path}=fixture();
 assert.equal(run.status,0,run.stderr);
 for(const tool of ['ffmpeg','ffprobe']){
  const verify=events.indexOf('verify ',events.indexOf(tool+'-9.1.zip.sig'));
  const extract=events.indexOf('extract ',verify);
  assert.ok(verify>=0&&extract>verify,events);
 }
 assert.match(path,/sarah-ffmpeg-bin\./);
 assert.equal(run.stdout.trim().split('\n').length,2);
});
test('native fixture install fails closed on wrong publisher, bad signature, and unsupported platform',()=>{
 for(const reason of ['key','sig','arch']){
  const {run,events,path}=fixture(reason);
  assert.notEqual(run.status,0,reason);
  assert.equal(path,'');
  assert.doesNotMatch(events,/extract /);
 }
});

test('native fixture download retries throttling and rejects a success response with no file',()=>{
 const retry=fixture('throttle');assert.equal(retry.run.status,0,retry.run.stderr);assert.match(retry.events,/backoff 15/);
 assert.equal(retry.events.split('\n').filter(l=>l.includes('/ffmpeg-9.1.zip ')).length,2);
 const missing=fixture('missing');assert.notEqual(missing.run.status,0);assert.equal(missing.path,'');assert.doesNotMatch(missing.events,/import|verify |extract /);
 assert.match(missing.run.stderr,/download failed after bounded retries: 0x1A660874\.asc/);
});
