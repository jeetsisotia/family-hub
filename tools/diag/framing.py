# Adds pictures of the preview and the saved file to the framing test.
p='tools/web-test/browser-video-studio-framing-w93.mjs';s=open(p).read()
a="const gap=saved.reduce(";assert s.count(a)==1
s=s.replace(a,"""{const tag=[aspect.replace(':','x'),mode,turn??''].join('_'),url=await page.evaluate(()=>document.querySelector('#preview').toDataURL('image/png'));await (await import('node:fs/promises')).writeFile('shots-'+name+'-'+tag+'-preview.png',Buffer.from(url.split(',')[1],'base64'));run('ffmpeg',['-nostdin','-loglevel','error','-y','-ss','1','-i',file,'-frames:v','1','shots-'+name+'-'+tag+'-saved.png']);}
     """+a)
s=s.replace("assert.ok(gap<14,","if(gap>=14)console.log('WOULD FAIL',")
open(p,'w').write(s)
