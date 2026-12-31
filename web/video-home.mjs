// The start pages of Video Studio: landing, home and projects. They show the
// edits this browser already keeps and never touch an edit or its media
// themselves: every change goes through the same storage code as the editor.
import {makeBackup,readBackup,restoreBackup,SAFARI_LIMIT} from './video-backup.mjs';
import {openAutosave90,projectCover93,projectName93,reopenNext93,AUTOSAVE90_LIMITS} from './video-autosave.mjs';
export const SORTS=Object.freeze(['latest','name','longest']);
const plain=v=>String(v??'').normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase();
export function dayText(time,now=Date.now(),locale){
  const d=new Date(time),n=new Date(now),day=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime();
  const ago=Math.round((day(n)-day(d))/864e5);
  return ago===0?'today':ago===1?'yesterday':d.toLocaleDateString(locale,{day:'numeric',month:'long',...(d.getFullYear()===n.getFullYear()?{}:{year:'numeric'})});
}
export function lengthText(seconds){
  if(!Number.isFinite(seconds)||seconds<0)return '';
  const s=Math.round(seconds),h=Math.floor(s/3600),m=Math.floor(s%3600/60),two=n=>String(n).padStart(2,'0');
  return h?h+':'+two(m)+':'+two(s%60):m+':'+two(s%60);
}
export function sizeText(bytes){return !(bytes>0)?'':bytes>=1e9?(bytes/1e9).toFixed(1)+' GB':Math.max(1,Math.round(bytes/1e6))+' MB';}
export function calledText(row,locale){const d=new Date(row.time);return projectName93(row.name)??d.getDate()+' '+d.toLocaleDateString(locale,{month:'short'})+', '+d.toLocaleTimeString(locale,{hour:'numeric',minute:'2-digit'});}
export function factsText(row,now=Date.now()){
  return [lengthText(row.seconds),'edited '+dayText(row.time,now),sizeText(row.mediaBytes),row.missing?.length?row.missing.length+(row.missing.length===1?' file':' files')+' not kept':''].filter(Boolean).join(' · ');
}
export function arrange(rows,{find='',sort='latest'}={}){
  const words=plain(find).split(/\s+/).filter(Boolean),long=r=>Number.isFinite(r.seconds)?r.seconds:-1,latest=(a,b)=>b.time-a.time;
  return rows.filter(r=>{const name=plain(calledText(r));return words.every(w=>name.includes(w));})
    .sort(sort==='name'?(a,b)=>calledText(a).localeCompare(calledText(b),undefined,{numeric:true,sensitivity:'base'})||latest(a,b):sort==='longest'?(a,b)=>long(b)-long(a)||latest(a,b):latest);
}
// Saving one more project than fits removes the oldest one, so it is said before, not after.
export function pushedOut(rows,limit=AUTOSAVE90_LIMITS.projects){return rows.length<limit?null:[...rows].sort((a,b)=>a.time-b.time)[0];}

export function startHome(doc=document,{go=url=>location.assign(url),now=()=>Date.now()}={}){
  const $=id=>doc.getElementById(id),SEEN='sarah-video-home-seen';
  let store=null,rows=[],sort='latest',chosen=null,yes=null,run=0,busy=false;
  const says=text=>{$('says').textContent=text;};
  const message=e=>e?.message||'That did not work. Try again.';
  const db=async()=>store??=await openAutosave90();
  // Another tab may have closed the connection (an update of the storage): open it once more.
  const use=async work=>{try{return await work(await db());}catch(e){if(e?.name!=='InvalidStateError')throw e;store=null;return work(await db());}};
  const seen=()=>{try{return localStorage.getItem(SEEN)==='1';}catch{return false;}};
  const icon=name=>{const s=doc.createElementNS('http://www.w3.org/2000/svg','svg'),u=doc.createElementNS('http://www.w3.org/2000/svg','use');s.setAttribute('aria-hidden','true');u.setAttribute('href','#i-'+name);s.append(u);return s;};
  const button=(cls,label)=>{const b=doc.createElement('button');b.type='button';b.className=cls;if(label)b.setAttribute('aria-label',label);return b;};
  // The remembered look decides; the address asks for none.
  const openEditor=id=>{reopenNext93(id);go('./video-studio.html');};
  function newProject(){
    const old=pushedOut(rows);if(!old){openEditor('new');return;}
    ask('Start another project?','This browser keeps '+AUTOSAVE90_LIMITS.projects+' projects. When you save a new one, the oldest, “'+calledText(old)+'”, is removed from this device. To keep it, delete another project first.','Start anyway','main',()=>openEditor('new'));
  }
  function cover(row,tap,large=false){
    const box=tap?button('cover','Open '+calledText(row)):doc.createElement('div'),picture=projectCover93(row.cover);box.className='cover';
    if(picture){const img=doc.createElement('img');img.src=picture;img.alt='';img.draggable=false;box.append(img);
      // The stored picture is small: never shown larger than twice its size, on a soft copy of itself.
      if(large){const back=img.cloneNode();back.className='soft';box.prepend(back);img.addEventListener('load',()=>{img.style.maxWidth=img.naturalWidth*2+'px';img.style.maxHeight=img.naturalHeight*2+'px';});}}else box.append(icon('film'));
    if(tap){box.tabIndex=-1;box.setAttribute('aria-hidden','true');box.addEventListener('click',()=>openEditor(row.id));}
    return box;
  }
  const words=(row,tag)=>{const w=doc.createElement(tag),b=doc.createElement('b'),s=doc.createElement('span');w.className='words';b.textContent=calledText(row);s.className='muted small';s.textContent=factsText(row,now());w.append(b,s);return w;};
  const more=row=>{const b=button('more','More for '+calledText(row));b.dataset.more=row.id;b.append(icon('more'));b.addEventListener('click',()=>{chosen=row;$('menuName').textContent=calledText(row);$('menu').showModal();});return b;};
  const line=row=>{const li=doc.createElement('li'),open=words(row,'button');open.type='button';open.setAttribute('aria-label','Open '+calledText(row)+', '+factsText(row,now()));open.addEventListener('click',()=>openEditor(row.id));li.dataset.id=row.id;li.append(cover(row,true),open,more(row));return li;};
  const empty=text=>{const li=doc.createElement('li');li.className='empty';li.textContent=text;return li;};
  function draw(){
    const page=location.hash==='#projects'?'projects':'home',landing=!rows.length&&!seen()&&page==='home';
    $('landing').hidden=!landing;$('pages').hidden=landing;$('home').hidden=page!=='home';$('projects').hidden=page!=='projects';
    doc.title=(page==='home'?'Home':'Projects')+' · Video Studio';
    for(const a of doc.querySelectorAll('nav [data-page]'))a.dataset.page===page?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');
    const newest=arrange(rows),first=newest[0];
    if(first){
      const hero=doc.createElement('div'),foot=doc.createElement('div'),open=button('main','Open '+calledText(first));
      hero.className='hero';foot.className='foot';open.textContent='Open';open.addEventListener('click',()=>openEditor(first.id));foot.append(words(first,'div'),open,more(first));hero.append(cover(first,true,true),foot);$('latest').replaceChildren(hero);
    }else{const p=doc.createElement('p');p.className='empty';p.textContent='No projects yet. Your edits are kept here by themselves, on this device only.';$('latest').replaceChildren(p);}
    $('recent').replaceChildren(...newest.slice(1,4).map(line));
    const shown=arrange(rows,{find:$('find').value,sort});
    $('all').replaceChildren(...(shown.length?shown.map(line):[empty(rows.length?'No project has this name.':'No projects yet. Your edits are kept here by themselves, on this device only.')]));
    $('count').textContent=rows.length?(shown.length===rows.length?'':shown.length+' shown · ')+rows.length+' of '+AUTOSAVE90_LIMITS.projects+' projects · on this device only':'';
    for(const b of doc.querySelectorAll('[data-sort]'))b.setAttribute('aria-pressed',String(b.dataset.sort===sort));
  }
  async function load(){
    const mine=++run;
    try{const next=await use(s=>s.list());if(mine!==run)return;rows=next;$('trouble').hidden=true;}
    catch(e){if(mine!==run)return;$('trouble').textContent='Your saved projects cannot be read right now: '+message(e)+' Nothing was deleted. Close other Video Studio tabs and reload this page.';$('trouble').hidden=false;$('landing').hidden=$('pages').hidden=true;return;}
    draw();
  }
  function ask(title,text,label,look,then){$('askTitle').textContent=title;$('askText').textContent=text;const b=$('askYes');b.textContent=label;b.className=look;yes=then;$('ask').showModal();}
  async function change(work,done){
    if(busy)return;busy=true;says('One moment…');let said;
    try{said=done(await use(work));}catch(e){said=message(e);}
    busy=false;await load();says(said);
  }
  // Backups: a long job with a bar and a way to stop. The file is offered with a
  // button of its own, as a phone saves a file only right after a tap.
  let job=null,link='';
  const endWork=()=>{job?.abort();job=null;if($('work').open)$('work').close();if(link){const old=link;link='';setTimeout(()=>URL.revokeObjectURL(old),60000);}};
  async function long(title,text,go){
    if(job||busy)return;says('');const mine=job=new AbortController();
    $('workTitle').textContent=title;$('workText').textContent=text;$('workBar').value=0;$('workBar').hidden=false;$('workSave').hidden=true;$('workStop').textContent='Cancel';$('work').showModal();
    try{return await go({signal:mine.signal,onProgress:p=>{if(job===mine)$('workBar').value=Math.round(p*100);}});}
    catch(e){if(job===mine){endWork();says(e?.name==='AbortError'?'Stopped. Nothing was changed.':message(e));}else says('Stopped. Nothing was changed.');}
  }
  async function saveBackup(row){
    const made=await long('Making a backup of “'+calledText(row)+'”','Reading every video once. Keep this page open.',async on=>makeBackup(row,await use(s=>s.media(row.id,{revision:row.revision})),on));
    if(!made||!job||job.signal.aborted)return;
    link=URL.createObjectURL(made.blob);const a=$('workSave');a.href=link;a.download=made.name;a.hidden=false;$('workBar').hidden=true;$('workStop').textContent='Close';
    $('workTitle').textContent='The backup is ready';$('workText').textContent=made.name+', '+sizeText(made.blob.size)+'. It holds the edit and its videos; whoever has this file can open them.'+(made.blob.size>SAFARI_LIMIT?' It is over 400 MB: bring it back in Chrome or Edge, as Safari cannot.':'')+(made.missing?' '+made.missing+' file(s) that this browser had not kept are not in it.':'');a.focus();
  }
  async function bringBack(file){
    const row=await long('Bringing back a backup','Checking every video in the file. Keep this page open.',async on=>restoreBackup(await db(),await readBackup(file),{...on,time:now()}));
    if(!row)return;endWork();await load();says('“'+calledText(row)+'” is back.'+(row.missing.length?' '+row.missing.length+' file(s) were not in the backup.':''));
  }
  // The row a person came from may be gone or drawn anew: put the focus back where it makes sense.
  const refocus=id=>{const page=location.hash==='#projects'?'projects':'home';([...doc.querySelectorAll('#'+page+' [data-more]')].find(b=>b.dataset.more===id)??$(page+'Title')).focus();};
  $('start').addEventListener('click',()=>{try{localStorage.setItem(SEEN,'1');}catch{}openEditor('new');});
  for(const b of doc.querySelectorAll('[data-new]'))b.addEventListener('click',newProject);
  for(const b of doc.querySelectorAll('[data-sort]'))b.addEventListener('click',()=>{sort=b.dataset.sort;draw();});
  for(const b of doc.querySelectorAll('[data-close]'))b.addEventListener('click',()=>b.closest('dialog').close());
  for(const d of doc.querySelectorAll('dialog'))d.addEventListener('click',e=>{if(e.target!==d||d.id==='work')return;const r=d.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)d.close();});
  $('find').addEventListener('input',draw);
  $('menu').addEventListener('click',e=>{
    const act=e.target.closest('[data-do]')?.dataset.do,row=chosen;if(!act||!row)return;$('menu').close();
    if(act==='rename'){$('newName').value=projectName93(row.name)??'';$('newName').placeholder=calledText(row);$('rename').showModal();$('newName').select();}
    if(act==='copy')void change(s=>s.copy(row.id,crypto.randomUUID()),made=>'Copied as “'+calledText(made)+'”.').then(()=>refocus(row.id));
    if(act==='backup')void saveBackup(row);
    if(act==='delete')ask('Delete “'+calledText(row)+'”?','The project and its kept videos are removed from this device. This cannot be undone. Your original files are not touched.','Delete','danger',()=>void change(s=>s.remove(row.id),()=>'Project deleted.').then(()=>refocus(null)));
  });
  $('rename').querySelector('form').addEventListener('submit',()=>{const row=chosen,name=$('newName').value;void change(s=>s.describe(row.id,{name}),ok=>ok?'Name saved.':'This project is no longer on the device.').then(()=>refocus(row.id));});
  $('bring').addEventListener('click',()=>$('backupFile').click());
  $('backupFile').addEventListener('change',e=>{const file=e.target.files[0];e.target.value='';if(file)void bringBack(file);});
  $('workStop').addEventListener('click',endWork);$('work').addEventListener('close',endWork);
  $('workSave').addEventListener('click',()=>{says('Backup file handed to your browser. Check that it is in your downloads.');});
  $('askYes').addEventListener('click',()=>{const then=yes;yes=null;$('ask').close();then?.();});
  addEventListener('hashchange',()=>{says('');draw();const page=location.hash==='#projects'?'projects':'home';scrollTo(0,0);$(page+'Title').focus({preventScroll:true});});
  // Coming back from the editor, or from another tab that changed something.
  addEventListener('pageshow',e=>{if(e.persisted)void load();});
  doc.addEventListener('visibilitychange',()=>{if(!doc.hidden&&!busy&&!doc.querySelector('dialog[open]'))void load();});
  return load();
}
if(typeof document!=='undefined'&&document.getElementById('pages'))void startHome();
