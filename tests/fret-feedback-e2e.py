import asyncio,os,re
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/fret-feedback');ROOT.mkdir(parents=True,exist_ok=True)
fixture=Path(__file__).with_name('native-live-sync-e2e.py')
ns={'__file__':str(fixture)}
exec(fixture.read_text().split('async def main(bundle=None):')[0],ns)
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':1280,'height':1800})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR',m.text))
  mock=ns['MOCK'].replace("if(cmd===235)","if(op===3&&cmd===131)r=[0,0];else if(op===3&&cmd===129)r=[0,14,...[0,0,64,60,55,52,48,127,0,4,7,127,127,1,0,69,65,62,57,50,127,2,5,9,127,127,2,0,71,67,64,59,52,127,4,7,11,127,127,3,0,69,65,60,57,53,127,5,9,0,127,127,4,0,71,67,62,59,55,127,7,11,2,127,127,5,0,64,60,57,52,45,127,9,0,4,127,127,6,0,71,65,62,59,127,127,11,2,5,127,127,7,0,64,60,55,52,48,127,0,4,7,127,127,8,0,69,65,62,57,50,127,2,5,9,127,127,9,0,71,67,64,59,52,127,4,7,11,127,127,10,0,69,65,60,57,53,127,5,9,0,127,127,11,0,71,67,62,59,55,127,7,11,2,127,127,12,0,64,60,57,52,45,127,9,0,4,127,127,13,0,71,65,62,59,127,127,11,2,5,127,127]];else if(cmd===235)")
  await page.add_init_script(mock)
  if os.getenv('BUNDLE_DIR'):
   async def serve(route):
    path=Path(os.environ['BUNDLE_DIR'])/urlparse(route.request.url).path.lstrip('/');path=path/'index.html' if path.is_dir() else path
    if path.is_file():await route.fulfill(path=str(path))
    else:await route.abort()
   await page.route('http://localhost:8080/**',serve)
  try:
   await page.goto('http://localhost:8080/',wait_until='domcontentloaded')
   await expect(page.locator('[data-language-ready]')).to_be_visible()
   await page.get_by_role('button',name='连接',exact=True).click()
   card=page.get_by_role('dialog',name='连接设置',exact=True)
   await card.get_by_role('button',name='连接',exact=True).click()
   await expect(card.get_by_text('已连接吉他',exact=True)).to_be_visible()
   await expect(page.locator('.guitar-line')).to_have_css('--sync','1')
   await card.get_by_role('button',name='关闭连接设置',exact=True).click()
   async def press(string,fret):
    await page.evaluate('([s,f])=>{const b=Array(55).fill(0);if(s)b[(s-1)*9+Math.floor((f-1)/2)]=15<<((f-1)%2*4);window.notify(17,3,b)}',[string,fret])
   for string,fret in [(1,1),(1,12),(6,1),(6,12)]:
    await press(string,fret)
    line=page.get_by_test_id('held-frets').locator('i')
    await expect(line).to_have_count(1)
    await expect(line).to_have_attribute('data-string',str(string))
    await expect(line).to_have_attribute('data-fret',str(fret))
    await page.evaluate('window.notify(3,149,[5])')
    await expect(line).to_have_attribute('data-fret',str(fret))
    await press(0,0);await expect(line).to_have_count(0)
   await press(1,12);await expect(page.get_by_test_id('held-frets').locator('i')).to_have_count(1);await page.screenshot(path=str(ROOT/'manual.png'))
   print('check 1 ok: capture positions, release, transpose-independent')
   await page.evaluate('window.notify(3,158,[1])')
   await expect(page.get_by_role('button',name='一键和弦模式：基础，点击切换',exact=True)).to_be_visible()
   for string in [1,6]:
    await press(string,1)
    await expect(page.locator('.chord-cell.held')).to_have_count(1)
    await expect(page.locator('.chord-cell.held')).to_have_attribute('aria-label','第 1 品和弦 C')
    await press(0,0);await expect(page.locator('.chord-cell.held')).to_have_count(0)
   await page.evaluate('window.notify(3,130,[0,1])')
   await expect(page.get_by_role('button',name='一键和弦模式：高级，点击切换',exact=True)).to_be_visible()
   for string,group in [(1,'下组'),(6,'上组')]:
    await press(string,1)
    await expect(page.locator('.chord-cell.held')).to_have_count(1)
    await expect(page.locator('.chord-cell.held')).to_have_attribute('aria-label',f'第 1 品{group}和弦 C')
    await page.locator('.chord-drawer').screenshot(path=str(ROOT/f'{group}.png'))
    await press(0,0);await expect(page.locator('.chord-cell.held')).to_have_count(0)
   print('check 2 ok: basic any string; advanced distinct upper/lower; release clears')
   before=await page.evaluate('window.sent.length')
   await press(1,1);await expect(page.locator('.chord-cell.held')).to_have_count(1)
   await press(0,0);await expect(page.locator('.chord-cell.held')).to_have_count(0)
   assert await page.evaluate('window.sent.length')==before,'physical reports must not produce extra TX'
   await page.get_by_role('button',name='English',exact=True).click()
   await press(1,1);await expect(page.locator('.chord-cell.held')).to_have_count(1)
   await press(0,0);await expect(page.locator('.chord-cell.held')).to_have_count(0)
   assert not errors,errors
   print('check 3 ok: no extra commands; language-independent physical state')
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  finally:await browser.close()
asyncio.run(main())
