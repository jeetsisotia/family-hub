// Run independent acceptance cases without treating missing browser binaries,
// oracle-only runs, unsupported capabilities or process timeouts as passes.
// Each case uses synthetic media only. No credentials or live site needed.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {writeFileSync} from 'node:fs';
export const GROUPS68=Object.freeze({
 smoke:[['release-w68'],['layout'],['service-worker-w69']],
 timeline:[['roll'],['roll','--w62'],['roll','--w64'],['motion'],['media-w61'],['recovery-w63']],
 audioText:[['audio'],['audio','--w59'],['text'],['text','--w57'],['text-w39'],['text-w39','--w60'],['transcript-w40']],
 effects:[['grade'],['auto-edit'],['smart-w41'],['effects-w42'],['effects-w42','--w58'],['mask-w43'],['repair-w44'],['layers']],
 color:[['enhance-w45'],['restore-w46'],['color-w47'],['color-w48'],['color-w49'],['color-w50']],
 export:[['export'],['export-w51'],['export-w54'],['export-w55']],
 offline:[['offline-w52'],['offline-w53'],['sequence'],['sequence','--speed']]
});
export function result68(caseName,result){
 const output=String(result.stdout??'')+'\n'+String(result.stderr??'');
 const skips=output.split(/\r?\n/).filter(line=>/^SKIP\b/i.test(line));
 const failed=result.status!==0||!!result.error||result.signal!=null||/^FAIL\b/m.test(output)||/^OFFLINE ORACLE ONLY\b/m.test(output);
 const engines=['Chromium','WebKit'].filter(name=>output.split(/\r?\n/).some(line=>line.startsWith('PASS '+name+' ')));
 return {case:caseName,status:failed?'failed':skips.length||engines.length!==2?'partial':'passed',engines,exitCode:result.status,signal:result.signal??null,skips,error:result.error?.message??null};
}
// A job may run a single indexed case; ordinary local group runs still
// run every case. Reject invalid/empty selections instead of passing no work.
export function selectCases68(group,selection='all'){
 if(!Object.hasOwn(GROUPS68,group))throw new Error('Select a matrix group: '+Object.keys(GROUPS68).join(', '));
 if(selection==='all')return GROUPS68[group];
 if(typeof selection!=='string'||!/^(0|[1-9][0-9]*)$/.test(selection)||Number(selection)>=GROUPS68[group].length)throw new Error('Invalid matrix case for '+group+': '+String(selection));
 return [GROUPS68[group][Number(selection)]];
}
function main(){
 const group=process.argv[2],selection=process.argv[3]??'all';
 let cases;
 try{cases=selectCases68(group,selection);}catch(e){console.error(e.message);process.exitCode=2;return;}
 const outcomes=[];
 for(const [name,...args] of cases){
  const label=[name,...args].join(' ');console.log('\n=== '+label+' ===');
  const started=performance.now();
  const result=spawnSync(process.execPath,[fileURLToPath(new URL('browser-video-studio-'+name+'.mjs',import.meta.url)),...args],{encoding:'utf8',timeout:name==='export-w54'?600000:300000,maxBuffer:10*1024*1024});
  process.stdout.write(result.stdout??'');process.stderr.write(result.stderr??'');
  const outcome={...result68(label,result),elapsedMs:Math.round(performance.now()-started)};
  outcomes.push(outcome);console.log('CASE',JSON.stringify(outcome));
 }
 const report={group,selection,outcomes};
 if(process.env.VIDEO_MATRIX_REPORT)writeFileSync(process.env.VIDEO_MATRIX_REPORT,JSON.stringify(report,null,2)+'\n');
 const failed=outcomes.filter(o=>o.status==='failed').length,partial=outcomes.filter(o=>o.status==='partial').length;
 console.log('MATRIX RESULTS',JSON.stringify({group,passed:outcomes.length-failed-partial,partial,failed}));
 // Partial coverage is a release gap, not a green full-coverage result.
 if(failed||partial)process.exitCode=1;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])main();
