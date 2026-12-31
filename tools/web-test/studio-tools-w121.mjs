// Opens a tool of the new layout the way a person does: a panel that is open is
// closed first, Media is the plus beside the timeline or a page of More.
export async function openTool(page,tab){
  const shown=async s=>{const l=page.locator(s);return await l.count()>0&&await l.first().isVisible();};
  if(!await shown('#tabs91'))await page.locator('#done121').click();
  if(tab==='sticker'&&!await shown('#tabs91 [data-tab=sticker]')){await page.locator('#tabs91 [data-tab=more]').click();await page.locator('[data-more=Stickers]').click();return;}
  if(tab!=='media'){await page.locator('#tabs91 [data-tab='+tab+']').click();return;}
  for(const s of ['#tabs91 [data-tab=media]','#plus121'])if(await shown(s)){await page.locator(s).click();return;}
  await page.locator('#tabs91 [data-tab=more]').click();await page.locator('[data-more=Media]').click();
}
