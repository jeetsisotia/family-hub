// Browser fixtures use the public editor's explicit compatible encoder
// action, never a test-only override of codec or validation. Keep the
// requested resolution/profile where the fixture tests that setting.
export async function ensureEditedExport80(page,profile=null){
  if(await page.locator('#export').isDisabled()){
    if(!await page.locator('#export51Controls').evaluate(el=>el.open))await page.locator('#export51Controls > summary').click();
    await page.locator('#exportFallback55').click();
    await page.waitForFunction(()=>!document.querySelector('#status').textContent.startsWith('Checking local mixed-audio'),null,{timeout:15000});
  }
  if(profile)await page.locator('#exportProfile').selectOption(profile);
  if(await page.locator('#export').isDisabled())throw Error('Edited export unavailable: '+await page.locator('#status').textContent()+' / '+await page.locator('#exportSpec51').textContent());
}
export async function waitEditedExport80(page){
  await page.waitForFunction(()=>document.querySelector('#export-panel').hidden,null,{timeout:65000});
  if(!await page.locator('#download').isVisible())throw Error('Edited export failed: '+await page.locator('#status').textContent()+' / '+await page.locator('#exportSpec51').textContent());
}
