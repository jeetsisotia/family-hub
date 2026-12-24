// Builds an isolated copy of Video Studio for one exact commit: node build.mjs <commit> <empty output folder>
// Only the Studio's own files go in, byte for byte. No Family Hub app, no Firebase, no sign-in, no family data.
// The service worker is the shipping one with its app shell list cut to these files, so offline use can be tried.
import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';
import {mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';import {join} from 'node:path';import {fileURLToPath} from 'node:url';
const [ref,out]=process.argv.slice(2);if(!ref||!out)throw Error('Usage: build.mjs <commit> <output folder>');
const git=(...a)=>execFileSync('git',a,{maxBuffer:64*1024*1024});
const commit=git('rev-parse','--verify',ref+'^{commit}').toString().trim();
mkdirSync(out,{recursive:true});if(readdirSync(out).length)throw Error('The output folder must be empty.');
const show=name=>git('show',commit+':web/'+name);
const worker=show('sw.js').toString();
const listed=JSON.parse(worker.match(/^const STUDIO_SHA256 = (\{.*\});$/m)?.[1]??'null');if(!listed)throw Error('Studio file list not found in sw.js');
const names=Object.keys(listed);
for(const name of names){
  if(!/^video-[a-z0-9-]+\.(mjs|css|html)$/.test(name))throw Error('Unexpected Studio file: '+name);
  const bytes=show(name);if(createHash('sha256').update(bytes).digest('hex')!==listed[name])throw Error('Release hash mismatch: '+name);
  if(/firebase|firestore|googleapis/i.test(bytes.toString()))throw Error('Studio file refers to a cloud service: '+name);
  writeFileSync(join(out,name),bytes);
}
if(!/connect-src 'none'/.test(show('video-studio.html').toString()))throw Error('The Studio page must keep network access blocked.');
const shell=/^const SHELL = .*$/m;if(!shell.test(worker))throw Error('Shell list not found in sw.js');
writeFileSync(join(out,'sw.js'),worker.replace(shell,()=>'const SHELL = '+JSON.stringify(['./','index.html','check.html','check.mjs',...names])+';'));
for(const f of ['index.html','check.html','check.mjs'])writeFileSync(join(out,f),readFileSync(fileURLToPath(new URL(f,import.meta.url)),'utf8').replaceAll('__COMMIT__',commit));
writeFileSync(join(out,'robots.txt'),'User-agent: *\nDisallow: /\n');writeFileSync(join(out,'.nojekyll'),'');
console.log(JSON.stringify({commit,studioFiles:names.length}));
