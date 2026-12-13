import asyncio,re
from pathlib import Path
from playwright.async_api import async_playwright,expect
ns={};exec(Path(__file__).with_name('live-sync-e2e.py').read_text().split('async def main():')[0],ns)
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);page=await b.new_page(viewport={'width':1280,'height':1800});await page.add_init_script(ns['MOCK'])
  try:
   await page.goto('http://localhost:8080/',wait_until='domcontentloaded');await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
   await page.wait_for_function("Object.keys(document.querySelector('.ct-toggle')||{}).some(k=>k.startsWith('__reactProps'))")
   await page.get_by_role('button',name='连接',exact=True).click();dialog=page.get_by_role('dialog',name='连接设置',exact=True);await dialog.get_by_role('button',name='连接',exact=True).click()
   await expect(page.get_by_role('button',name='演奏模式：手动，点击切换',exact=True)).to_be_visible()
   await page.get_by_role('button',name='打开贝斯',exact=True).click();await expect(page.get_by_role('tab',name='主歌',exact=True)).to_be_visible()
   await page.evaluate('window.notify(3,158,[1])');await expect(page.get_by_role('button',name='演奏模式：半自动，点击切换',exact=True)).to_be_visible();await expect(page.get_by_role('tab',name='主歌',exact=True)).not_to_be_visible()
   await page.evaluate('window.notify(3,158,[2])');await expect(page.get_by_role('button',name='演奏模式：自动，点击切换',exact=True)).to_be_visible();await expect(page.get_by_role('tab',name='主歌',exact=True)).not_to_be_visible()
   print('PASS manual expanded; hardware semi-auto/auto retract drawer')
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path='/tmp/browser/mode151/failure.png');raise
  await b.close()
asyncio.run(main())
