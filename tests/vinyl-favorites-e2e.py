import asyncio,re,os
from pathlib import Path
from playwright.async_api import async_playwright,expect
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':1280,'height':1800})
  page.on('pageerror',lambda e:print('PAGEERROR',e))
  try:
   await page.goto(os.getenv('MIDI_TEST_URL','http://localhost:8080/'),wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
   await page.get_by_role('button',name='收藏当前碟片',exact=True).click()
   await expect(page.locator('.vp-main-star')).to_have_attribute('aria-pressed','true')
   await page.get_by_role('button',name='风格',exact=True).click()
   dialog=page.get_by_role('dialog',name='选择风格',exact=True)
   await dialog.get_by_role('button',name=re.compile('^放克 ')).click()
   await expect(dialog).not_to_be_visible()
   await page.get_by_role('button',name='收藏当前碟片',exact=True).click()
   await page.get_by_role('button',name='收藏',exact=True).click()
   await expect(page.locator('.vinyl-player')).to_have_attribute('data-favorites','true')
   await expect(page.get_by_role('button',name='取消收藏 流行 1',exact=True)).to_be_visible()
   await expect(page.get_by_role('button',name='取消收藏 放克 1',exact=True)).to_be_visible()
   await page.screenshot(path=str(Path(__file__).parent/'favorites.png'))
   await page.get_by_role('button',name='取消收藏 流行 1',exact=True).click()
   await expect(page.get_by_role('button',name='取消收藏 流行 1',exact=True)).to_have_count(0)
   await page.get_by_role('button',name='选中碟片 1',exact=True).filter(visible=True).click(position={'x':30,'y':50})
   await expect(page.locator('.vinyl-player')).not_to_have_class(re.compile('expanded'))
   await page.get_by_role('button',name='English',exact=True).click()
   await expect(page.get_by_role('button',name='FAV',exact=True)).to_be_visible()
   print('PASS Favorites cross-style, remove, selection, bilingual')
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(Path(__file__).parent/'failure.png'));raise
  await browser.close()
asyncio.run(main())
