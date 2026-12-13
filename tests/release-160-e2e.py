import asyncio,os,re
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).parent
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':1280,'height':1800});errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR',m.text))
  await page.add_init_script("window.__sent=[];navigator.requestMIDIAccess=async()=>({outputs:new Map([['o',{id:'o',name:'Test Synth',open:async()=>{},close:async()=>{},clear(){},send(d){window.__sent.push([...d])}}]]),inputs:new Map(),onstatechange:null})")
  bundle=os.getenv('BUNDLE_DIR')
  if bundle:
   async def serve(route):
    from urllib.parse import urlparse
    f=Path(bundle)/urlparse(route.request.url).path.lstrip('/');f=f/'index.html' if f.is_dir() else f
    if f.is_file():await route.fulfill(path=str(f))
    else:await route.abort()
   await page.route('https://offline.aeroband.test/**',serve)
  async def genre(name):
   await page.get_by_role('button',name='风格',exact=True).click()
   dialog=page.get_by_role('dialog',name='选择风格',exact=True)
   await expect(dialog).to_be_visible()
   await dialog.get_by_role('button',name=re.compile('^'+name+' ')).click()
   await expect(dialog).not_to_be_visible()
  try:
   await page.goto('https://offline.aeroband.test/' if bundle else 'http://localhost:8080/',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
   player=page.get_by_test_id('vinyl-player')
   await genre('放克')
   await expect(player).to_have_attribute('data-style','6')
   await expect(player).to_have_attribute('data-changing','true')
   animations=await player.evaluate("e=>e.getAnimations({subtree:true}).map(a=>a.animationName)")
   assert 'vp-style-depart' in animations and 'vp-style-arrive' in animations,animations
   await page.screenshot(path=str(ROOT/'exchange-closed.png'))
   await expect(player).to_have_attribute('data-changing','false')
   await expect(page.locator('.vp-departing')).to_have_count(0)
   await page.get_by_role('button',name='碟片',exact=True).click()
   await expect(player).to_have_class(re.compile('expanded'))
   await expect(page.get_by_role('button',name='选中碟片 1',exact=True).filter(visible=True)).to_be_visible()
   await genre('融合')
   await expect(player).to_have_attribute('data-style','5')
   await expect(player).to_have_class(re.compile('expanded'))
   animations=await player.evaluate("e=>e.getAnimations({subtree:true}).map(a=>a.animationName)")
   assert 'vp-orbit-depart' in animations and 'vp-orbit-arrive' in animations,animations
   await expect(player).to_have_attribute('data-changing','false')
   await expect(page.locator('.vp-orbit-departing')).to_have_count(0)
   await expect(page.get_by_role('button',name='选中碟片 1',exact=True).filter(visible=True)).to_be_visible()
   await page.screenshot(path=str(ROOT/'exchange-expanded.png'))
   await page.get_by_role('button',name='连接',exact=True).click()
   await expect(page.get_by_role('dialog',name='连接设置',exact=True)).to_be_visible()
   await page.get_by_role('button',name='扫描 MIDI 输出',exact=True).click()
   await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click()
   await page.get_by_role('option',name='Test Synth',exact=True).click()
   await page.get_by_role('button',name='声部音量',exact=True).click()
   panel=page.get_by_role('dialog',name='声部音量',exact=True)
   await expect(panel).to_be_visible()
   await expect(panel.get_by_role('slider')).to_have_count(3)
   await expect(panel.get_by_role('button',name='吉他 静音',exact=True)).to_have_count(0)
   await expect(panel.get_by_role('slider',name='吉他',exact=True)).to_have_count(0)
   await panel.screenshot(path=str(ROOT/'three-track-mixer.png'))
   await panel.get_by_role('button',name='关闭声部音量',exact=True).click()
   await page.get_by_role('button',name='打开贝斯',exact=True).click()
   for name in ['融合','放克']:
    await genre(name);await expect(player).to_have_attribute('data-changing','false')
    await page.evaluate('window.__sent=[]')
    await page.locator('.pdl-preview').get_by_role('button',name=re.compile('^左踩钉：')).click()
    await expect(player).to_have_attribute('data-section','chorus')
    await page.wait_for_function('window.__sent.filter(d=>d[0]===150&&d[2]>0).length>=12')
    sent=await page.evaluate('window.__sent')
    assert not [d for d in sent if d[0] in [152,136,200,232]],sent
    assert any(d[0]==153 for d in sent)
    # Stop accompaniment via the shell control, then wait for its two-bar outro.
    await page.get_by_role('button',name='停止',exact=True).click()
    await expect(player).to_have_attribute('data-section','stopped')
   await page.emulate_media(reduced_motion='reduce')
   await genre('流行');await expect(player).to_have_attribute('data-changing','false')
   assert await player.evaluate("e=>e.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith('vp-style-')||a.animationName?.startsWith('vp-orbit-')).length")==0
   assert not errors,errors
   print('PASS closed/expanded arc exchange, cleanup, three mixer strips, actual Fusion/Funk MIDI no CH8, reduced motion')
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  await browser.close()
asyncio.run(main())
