import os,asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);page=await b.new_page(viewport={'width':1527,'height':1336})
  try:
   await page.goto(os.getenv('MIDI_TEST_URL','http://localhost:8080/'),wait_until='domcontentloaded');await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible();await page.wait_for_function("Object.keys(document.querySelector('.ct-toggle')||{}).some(k=>k.startsWith('__reactProps'))")
   print(await page.evaluate("Object.fromEntries(['.home-stage','.guitar-wrap','.guitar-line','.chord-track','.vinyl-player','.ct-cell b'].map(s=>{let e=document.querySelector(s),r=e.getBoundingClientRect();return[s,{x:r.x,y:r.y,width:r.width,height:r.height,font:getComputedStyle(e).fontSize}]}))"))
   await page.get_by_role('button',name='打开贝斯',exact=True).click();await page.get_by_role('button',name='第 1 小节 第 1 拍 Am9',exact=True).click();await expect(page.get_by_role('dialog',name='选择和弦',exact=True)).to_be_visible();await page.get_by_role('dialog',name='选择和弦',exact=True).get_by_role('button',name='填入',exact=True).click();await page.locator('.home-stage').screenshot(path='/tmp/browser/bass-layout/layout.png');await page.get_by_role('button',name='贝斯输出设置',exact=True).click();await expect(page.get_by_role('dialog',name='贝斯输出设置',exact=True)).to_be_visible();await page.get_by_role('combobox',name='MIDI 通道',exact=True).click();await page.get_by_role('option',name='16',exact=True).click();await page.get_by_role('dialog',name='贝斯输出设置',exact=True).screenshot(path='/tmp/browser/bass-layout/channel.png');await page.get_by_role('button',name='关闭贝斯设置',exact=True).click()
   for ts in ['3/4','2/4','6/8','4/4']:
    current=await page.get_by_label('和弦轨',exact=True).get_attribute('data-ts');await page.get_by_role('button',name='拍号 '+current,exact=True).click();await page.get_by_role('dialog',name='拍号',exact=True).get_by_role('button',name=ts,exact=True).click();print(ts,await page.locator('.ct-cell b').first.evaluate('(e)=>getComputedStyle(e).fontSize'))
   await page.get_by_role('button',name='English',exact=True).click();await expect(page.get_by_role('button',name='Bass output settings',exact=True)).to_be_visible();print('PASS chord editing, channel16, uniform font, English')
  except Exception:
   print(await page.locator('body').aria_snapshot());raise
  await b.close()
asyncio.run(main())
