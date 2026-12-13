import asyncio,os,re
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/mixer158')
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':1280,'height':1800}); errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  await page.add_init_script("window.__sent=[];navigator.requestMIDIAccess=async()=>({outputs:new Map([['o',{id:'o',name:'Test Synth',open:async()=>{},close:async()=>{},clear(){},send(d){window.__sent.push([...d])}}]]),inputs:new Map(),onstatechange:null})")
  bundle=os.getenv('BUNDLE_DIR')
  if bundle:
   async def serve(route):
    from urllib.parse import urlparse
    f=Path(bundle)/urlparse(route.request.url).path.lstrip('/')
    if f.is_dir():f=f/'index.html'
    if f.is_file():await route.fulfill(path=str(f))
    else:await route.abort()
   await page.route('https://offline.aeroband.test/**',serve)
  try:
   await page.goto('https://offline.aeroband.test/' if bundle else 'http://localhost:8080/',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
   await page.get_by_role('button',name='连接',exact=True).click()
   conn=page.get_by_role('dialog',name='连接设置',exact=True);await expect(conn).to_be_visible()
   await page.get_by_role('button',name='扫描 MIDI 输出',exact=True).click()
   await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click()
   await page.get_by_role('option',name='Test Synth',exact=True).click()
   hit=page.get_by_role('button',name='声部音量',exact=True)
   await hit.click();panel=page.get_by_role('dialog',name='声部音量',exact=True);await expect(panel).to_be_visible()
   a=await hit.bounding_box();b=await panel.bounding_box();assert b['y']>=a['y']+a['height'],(a,b)
   g=panel.get_by_role('slider',name='吉他',exact=True)
   await g.focus();await g.press('ArrowRight');await expect(g).to_have_value('101')
   mute=panel.get_by_role('button',name='吉他 静音',exact=True)
   await mute.click();await expect(mute).to_have_attribute('aria-pressed','true');await expect(g).to_be_disabled()
   assert (await page.evaluate('window.__sent'))[-1]==[184,11,0]
   await mute.click();await expect(g).to_be_enabled();await expect(g).to_have_value('101');assert (await page.evaluate('window.__sent'))[-1]==[184,11,101]
   gs=panel.get_by_role('button',name='吉他 独奏',exact=True);bs=panel.get_by_role('button',name='贝斯 独奏',exact=True)
   await gs.click();await expect(panel.get_by_role('slider',name='鼓',exact=True)).to_be_disabled();await expect(g).to_be_enabled()
   await bs.click();await expect(panel.get_by_role('slider',name='贝斯',exact=True)).to_be_enabled()
   await panel.get_by_role('button',name='贝斯 静音',exact=True).click();await expect(panel.get_by_role('slider',name='贝斯',exact=True)).to_be_disabled()
   await gs.click();await expect(g).to_be_disabled();await bs.click();await expect(g).to_be_enabled();await expect(panel.get_by_role('slider',name='贝斯',exact=True)).to_be_disabled()
   await mute.click();await expect(g).to_be_disabled()
   await panel.screenshot(path=str(ROOT/('offline-panel.png' if bundle else 'panel.png')))
   await panel.get_by_role('button',name='关闭声部音量',exact=True).click();await expect(panel).not_to_be_visible()
   await page.get_by_role('button',name='连接',exact=True).click();await expect(conn).to_be_visible()
   await conn.get_by_role('button',name='断开',exact=True).click();await page.evaluate('window.__sent=[]')
   await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click();await page.get_by_role('option',name='Test Synth',exact=True).click()
   sent=await page.evaluate('window.__sent');assert [184,11,0] in sent and [182,11,0] in sent and [185,11,80] in sent;assert [184,11,101] not in sent
   await hit.click();await expect(panel).to_be_visible();await expect(g).to_have_value('101');await expect(g).to_be_disabled()
   await page.get_by_role('button',name='English',exact=True).click();en=page.get_by_role('dialog',name='Part expression',exact=True);await expect(en).to_be_visible()
   await expect(en.get_by_role('button',name='Guitar Solo',exact=True)).to_be_visible();await expect(en.get_by_role('button',name='Guitar Mute',exact=True)).to_have_attribute('aria-pressed','true')
   await page.get_by_role('button',name='中文',exact=True).click();await expect(panel).to_be_visible()
   await panel.get_by_role('button',name='关闭声部音量',exact=True).click();await expect(panel).not_to_be_visible()
   await page.get_by_role('button',name='打开贝斯',exact=True).click();await expect(page.get_by_role('tab',name='主歌',exact=True)).to_be_visible()
   await page.get_by_role('button',name='风格',exact=True).click();styles=page.get_by_role('dialog',name='选择风格',exact=True);await expect(styles).to_be_visible()
   await styles.get_by_role('button',name=re.compile('^放克 ')).click();await expect(styles).not_to_be_visible()
   await page.locator('.pdl-preview').get_by_role('button',name=re.compile('^左踩钉：')).click()
   await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','chorus')
   await page.wait_for_function('window.__sent.filter(d=>d[0]===152).length>=3')
   assert [200,83] in await page.evaluate('window.__sent')
   await page.get_by_role('button',name='关闭贝斯',exact=True).click()
   for cc in [64,123,120]:assert [184,cc,0] in await page.evaluate('window.__sent')
   assert [232,0,64] in await page.evaluate('window.__sent')
   assert not errors,errors
   print('PASS lower panel, mute restore, multi solo, mute priority, reconnect, bilingual', 'offline' if bundle else 'preview')
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  await browser.close()
asyncio.run(main())
