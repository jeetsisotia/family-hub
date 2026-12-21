import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const file=name=>readFileSync(new URL('../../web/'+name,import.meta.url),'utf8');
test('standalone page has unique controls, local assets and direct separate destination',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(ids.length,new Set(ids).size);
 for(const m of script.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),'Missing element '+m[1]);
 assert.match(html,/src="\.\/video-studio\.mjs"/);
 assert.match(html,/href="\.\/video-studio\.css"/);
 assert.match(file('local-studio.mjs'),/href="\.\/video-studio\.html"/);
 assert.match(file('local-studio.mjs'),/mountLocalMedia\(container\)/);
 assert.doesNotMatch(html,/https?:\/\//);
});
test('static service worker recognizes standalone page without caching selected media',()=>{
 const sw=file('sw.js');
 for(const asset of ['video-studio.html','video-studio.css','video-editor-core.mjs','video-studio.mjs'])
  assert.match(sw,new RegExp('"'+asset.replaceAll('.','\\.')+'"'));
 assert.match(sw,/studioNavigation \? studioUrl.href/);
 assert.match(sw,/!navigation && !studioNavigation && !shellUrls\.has\(url.href\)/);
 assert.match(sw,/url.origin !== location.origin/);
});
test('editor keeps original data out of persistent storage and network calls',()=>{
 const source=file('video-studio.mjs');
 assert.doesNotMatch(source,/\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB)\b/);
 assert.match(source,/pagehide',clear/);
 assert.match(source,/URL\.revokeObjectURL\(s.url\)/);
 assert.match(source,/exportAbort\?\.abort\(\)/);
});
