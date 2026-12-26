// Build/check the editor's content-addressed service-worker release manifest.
// Run with --write after changing a video-* asset or sw.js. No network I/O.
import {createHash} from 'node:crypto';
import {readFile,readdir,writeFile} from 'node:fs/promises';
const web=new URL('../../web/',import.meta.url),worker=new URL('sw.js',web);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const source=await readFile(worker,'utf8');
const files=(await readdir(web)).filter(n=>/^video-[\w-]+\.(mjs|css|html|webmanifest)$/.test(n)).sort();
const manifest=Object.fromEntries(await Promise.all(files.map(async name=>[name,hash(await readFile(new URL(name,web)))])));
const manifestLine='const STUDIO_SHA256 = '+JSON.stringify(manifest)+';';
if(!/^const STUDIO_SHA256 = .*;$/m.test(source)||!/^const CACHE = "[^"]+";$/m.test(source))throw Error('Service worker manifest markers missing.');
const body=source.replace(/^const STUDIO_SHA256 = .*;$/m,manifestLine).replace(/^const CACHE = "[^"]+";$/m,'const CACHE = "<release>";');
const release='sara-web-v197-'+hash(body).slice(0,20);
const next=body.replace('const CACHE = "<release>";','const CACHE = "'+release+'";');
if(process.argv.includes('--write'))await writeFile(worker,next);
else if(next!==source){console.error('Video Studio release hashes are stale. Run node tools/web-test/update-video-shell-w69.mjs --write');process.exitCode=1;}
if(!process.exitCode)console.log(release,files.length+' verified manifest entries');
