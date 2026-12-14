import asyncio,os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/chord-track-segmentation');ROOT.mkdir(parents=True,exist_ok=True)
ns={'__file__':str(Path(__file__).with_name('native-live-sync-e2e.py'))}
exec(Path(__file__).with_name('native-live-sync-e2e.py').read_text().split('async def main(bundle=None):')[0],ns)
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':1280,'height':1800})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR',m.text))
  mock=ns['MOCK'].replace("const rx=[];", "window.midiSent=[]; const rx=[];").replace("else if(data.name==='midiList')result=[];", "else if(data.name==='midiOutList')result=[{id:'sim-out',name:'Test Synth'}]; else if(data.name==='midiOutSend')window.midiSent.push(data.params[0]); else if(data.name==='midiList')result=[];")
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
   await page.get_by_role('button',name='打开贝斯',exact=True).click()
   switch=page.get_by_role('switch',name='分段和弦',exact=True)
   await expect(switch).to_be_visible();await expect(switch).not_to_be_checked()
   for name in ['主歌','副歌','桥段']:await expect(page.get_by_role('tab',name=name,exact=True)).to_be_disabled()
   await expect(page.get_by_role('button',name='4 小节',exact=True)).to_be_enabled()
   await page.get_by_role('button',name='4 小节',exact=True).click()
   await expect(page.locator('.ct-bar')).to_have_count(4)
   before=await switch.locator('img').evaluate('(e)=>getComputedStyle(e).transform')
   await switch.click()
   await expect(switch).to_be_checked()
   assert await switch.locator('img').evaluate('(e)=>getComputedStyle(e).transform')==before, 'base must not flip'
   await page.get_by_role('tab',name='副歌',exact=True).click()
   await expect(page.locator('.ct-bar')).to_have_count(8)
   await page.get_by_role('button',name='4 小节',exact=True).click()
   await page.get_by_role('tab',name='桥段',exact=True).click()
   await expect(page.locator('.ct-bar')).to_have_count(8)
   await switch.click();await expect(page.locator('.ct-bar')).to_have_count(4)
   await switch.click();await page.get_by_role('tab',name='副歌',exact=True).click()
   await expect(page.locator('.ct-bar')).to_have_count(4)
   await page.get_by_role('tab',name='桥段',exact=True).click()
   await page.locator('.chord-track').screenshot(path=str(ROOT/'manual.png'))
   print('check 1 ok: default shared, independent lengths preserved')
   await page.get_by_role('button',name='连接',exact=True).click()
   card=page.get_by_role('dialog',name='连接设置',exact=True)
   await card.get_by_role('button',name='连接',exact=True).click()
   await expect(card.get_by_text('已连接吉他',exact=True)).to_be_visible()
   await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click()
   await page.get_by_role('option',name='Test Synth',exact=True).click()
   await expect(card.get_by_text('鼓 MIDI 输出 · CH 10',exact=True)).to_be_visible()
   await expect(page.locator('.guitar-line')).to_have_css('--sync','1')
   await card.get_by_role('button',name='关闭连接设置',exact=True).click()
   await page.get_by_role('button',name='播放选中碟片',exact=True).click()
   await expect(page.get_by_test_id('vinyl-player')).to_have_attribute('data-section','verse')
   await page.wait_for_function('window.midiSent.some(d=>d[0]===150 && d[2]>0)')
   for mode in [1,2]:
    await page.evaluate('window.midiSent=[]')
    await page.evaluate('(m)=>window.notify(3,158,[m])',mode)
    await expect(page.get_by_text('半自动/自动挡下由一键和弦控制。',exact=True)).to_be_visible()
    await expect(switch).to_be_disabled()
    assert not await page.evaluate('window.midiSent.some(d=>d[0]===182 && [120,123].includes(d[1]))'), 'mode report must not clear bass'
    await page.wait_for_function('window.midiSent.some(d=>d[0]===150 && d[2]>0)')
    await expect(page.locator('.ct-drawer')).to_be_visible()
    await expect(page.get_by_role('button',name='4 小节',exact=True)).to_be_disabled()
    await expect(page.get_by_role('button',name='贝斯输出设置',exact=True)).to_be_enabled()
    await expect(page.get_by_role('button',name='关闭贝斯',exact=True)).to_be_enabled()
    await page.get_by_role('button',name='关闭贝斯',exact=True).click()
    assert await page.evaluate('window.midiSent.some(d=>d[0]===182 && d[1]===120)'), 'OFF must silence bass'
    await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_enabled()
    await page.get_by_role('button',name='打开贝斯',exact=True).click()
    await expect(page.get_by_role('button',name='关闭贝斯',exact=True)).to_be_enabled()
    await page.wait_for_function('window.midiSent.some(d=>d[0]===150 && d[2]>0)')
    await page.get_by_role('button',name='贝斯输出设置',exact=True).click()
    await expect(page.get_by_role('dialog',name='贝斯输出设置',exact=True)).to_be_visible()
    await page.get_by_role('button',name='关闭贝斯设置',exact=True).click()
   await page.locator('.chord-track').screenshot(path=str(ROOT/'locked.png'))
   print('check 2 ok: semi-auto/auto locks grid only; accompaniment and channel stay available')
   await page.get_by_role('button',name='English',exact=True).click()
   await expect(page.get_by_text('Controlled by one-touch chords in semi-auto/auto mode.',exact=True)).to_be_visible()
   await expect(page.get_by_role('switch',name='Segmented chords',exact=True)).to_be_disabled()
   await page.evaluate('window.notify(3,158,[0])')
   await expect(page.get_by_role('switch',name='Segmented chords',exact=True)).to_be_enabled()
   await page.locator('.chord-track').screenshot(path=str(ROOT/'english.png'))
   print('check 3 ok: bilingual guidance, manual restores controls')
   assert not errors,errors
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  finally:await browser.close()
asyncio.run(main())
