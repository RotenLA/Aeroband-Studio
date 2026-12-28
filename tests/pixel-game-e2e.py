import asyncio,os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/pixel-game');expect.set_options(timeout=15000)
fixture=Path(__file__).with_name('native-live-sync-e2e.py')
ns={'__file__':str(fixture)}
exec(fixture.read_text().split('async def main(bundle=None):')[0],ns)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':1280,'height':1800});errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR:',m.text))
  await page.add_init_script(ns['MOCK'])
  if os.getenv('BUNDLE_DIR'):
   async def serve(route):
    path=Path(os.environ['BUNDLE_DIR'])/urlparse(route.request.url).path.lstrip('/');path=path/'index.html' if path.is_dir() else path
    if path.is_file():await route.fulfill(path=str(path))
    else:await route.abort()
   await page.route('http://localhost:8080/**',serve)
  try:
   await page.goto('http://localhost:8080/',wait_until='domcontentloaded')
   await expect(page.locator('[data-language-ready]')).to_be_visible()
   plate=page.get_by_role('button',name='Aeroband',exact=True)
   await plate.click();await expect(page.get_by_role('dialog',name='像素小蜜蜂',exact=True)).to_have_count(0)
   await plate.click(click_count=3,delay=70)
   game=page.get_by_role('dialog',name='像素小蜜蜂',exact=True)
   await expect(game).to_be_visible();await expect(game.get_by_role('button',name='开始游戏',exact=True)).to_be_disabled()
   await expect(game.get_by_text('请先连接吉他串口',exact=True)).to_be_visible()
   await game.screenshot(path=str(ROOT/'offline.png'));await game.get_by_role('button',name='关闭游戏',exact=True).click();await expect(game).to_have_count(0)
   print('check 1 ok: triple click and offline start gate')
   await page.get_by_role('button',name='连接',exact=True).click();card=page.get_by_role('dialog',name='连接设置',exact=True)
   await card.get_by_role('button',name='连接',exact=True).click();await expect(card.get_by_text('已连接吉他',exact=True)).to_be_visible()
   await expect(page.locator('.guitar-line')).to_have_css('--sync','1')
   await card.get_by_role('button',name='关闭连接设置',exact=True).click()
   await page.get_by_role('button',name='琴弦调整',exact=True).click();await expect(page.get_by_role('dialog',name='琴弦调整',exact=True)).to_be_visible()
   await plate.click(click_count=3,delay=70);await expect(game).to_be_visible();await expect(page.get_by_role('dialog',name='琴弦调整',exact=True)).to_have_count(0)
   baseline=await page.evaluate('window.sent.length')
   await game.get_by_role('button',name='开始游戏',exact=True).click();await expect(game).to_have_attribute('data-status','running')
   async def press(frets):
    await page.evaluate('(fs)=>{let b=Array(55).fill(0);for(let f of fs)b[Math.floor((f-1)/2)]|=15<<((f-1)%2*4);window.notify(17,3,b)}',frets)
   for f in [1,9,17]:
    await press([f]);await expect(game).to_have_attribute('data-fret',str(f))
   await press([17,4]);await expect(game).to_have_attribute('data-fret','4');await press([]);await expect(game).to_have_attribute('data-fret','4')
   await page.evaluate('window.notify(17,21,[0,0])');await expect(game).to_have_attribute('data-bullets','0')
   await page.evaluate('window.notify(17,21,[4,90])');await expect(game).to_have_attribute('data-bullets','1')
   await game.screenshot(path=str(ROOT/'playing.png'))
   await page.evaluate('window.notify(17,22,[4,1])');await expect(game).to_have_attribute('data-special','-5000')
   await page.evaluate('window.notify(17,22,[4,0])');await expect(game).not_to_have_attribute('data-special','-5000')
   special=await game.get_attribute('data-special');await expect(game.get_by_role('status')).not_to_have_text('就绪')
   await page.evaluate('window.notify(17,21,[0,120])');await expect(game).to_have_attribute('data-bullets','0')
   await game.screenshot(path=str(ROOT/'special.png'))
   await page.evaluate('window.notify(17,22,[4,0])');await expect(game).to_have_attribute('data-special',special)
   await game.get_by_role('button',name='暂停游戏',exact=True).click();await expect(game).to_have_attribute('data-status','paused')
   assert await page.evaluate('window.sent.length')==baseline,'Game must not send serial commands'
   print('check 2 ok: movement, stop mute, shot, down-strum special, cooldown, pause; no serial writes')
   await page.get_by_role('button',name='English',exact=True).click();english=page.get_by_role('dialog',name='PIXEL BEES',exact=True)
   await expect(english.get_by_role('button',name='Resume game',exact=True)).to_be_visible();await english.screenshot(path=str(ROOT/'english.png'))
   await english.get_by_role('button',name='Resume game',exact=True).click();await expect(english).to_have_attribute('data-status','running')
   await page.evaluate('window.dropSerial("test disconnected")');await expect(english).to_have_attribute('data-status','paused')
   await expect(english.get_by_text('Connect the guitar serial port first',exact=True)).to_be_visible();await expect(english.get_by_role('button',name='Resume game',exact=True)).to_be_disabled()
   await page.keyboard.press('Escape');await expect(english).to_have_count(0)
   assert not errors,errors
   print('check 3 ok: English, disconnect pause and Escape cleanup; no page errors')
  except Exception:
   print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  finally:await browser.close()
asyncio.run(main())
