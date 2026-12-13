import asyncio, re, os
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/chord-restore-e2e');ROOT.mkdir(parents=True,exist_ok=True)
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);page=await b.new_page(viewport={'width':1280,'height':1800});errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE:',m.text))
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
   await expect(page.get_by_role('dialog',name='连接设置',exact=True)).to_be_visible()
   await page.get_by_role('button',name='扫描 MIDI 输出',exact=True).click()
   await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click();await page.get_by_role('option',name='Test Synth',exact=True).click()
   await page.get_by_role('button',name='声部音量',exact=True).click()
   panel=page.get_by_role('dialog',name='声部音量',exact=True);await expect(panel).to_be_visible()
   await expect(panel.get_by_text('MIDI OUT · CC11',exact=True)).to_have_count(0)
   await expect(panel.get_by_role('button',name=re.compile('独奏'))).to_have_count(0)
   g=panel.get_by_role('slider',name='贝斯',exact=True);await g.focus();await g.press('ArrowRight');await expect(g).to_have_value('101')
   mute=panel.get_by_role('button',name='贝斯 静音',exact=True);await mute.click();await expect(g).to_be_disabled();assert (await page.evaluate('window.__sent'))[-1]==[182,11,0]
   await expect(panel.get_by_role('slider',name='鼓',exact=True)).to_be_enabled()
   await mute.click();await expect(g).to_be_enabled();assert (await page.evaluate('window.__sent'))[-1]==[182,11,101]
   await panel.screenshot(path=str(ROOT/'mixer.png'));await panel.get_by_role('button',name='关闭声部音量',exact=True).click();await expect(panel).not_to_be_visible()
   ring=page.get_by_role('button',name='敲击区 3',exact=True);await ring.hover();assert await ring.evaluate("e=>getComputedStyle(e).borderStyle")=='dashed'
   await page.get_by_role('button',name='打开贝斯',exact=True).click();track=page.get_by_label('和弦轨',exact=True)
   await expect(track.get_by_role('tab')).to_have_count(3)
   await expect(track.get_by_role('button',name='轨道模式',exact=True)).to_have_count(0)
   await expect(track.get_by_role('button',name='歌本模式',exact=True)).to_have_count(0)
   await expect(track.get_by_role('combobox',name='和弦预设',exact=True)).to_have_count(0)
   await track.get_by_role('button',name='4 小节',exact=True).click()
   await expect(track.get_by_role('button',name='4 小节',exact=True)).to_have_attribute('aria-pressed','true')
   await expect(track.get_by_role('button',name=re.compile('第 5 小节'))).to_have_count(0)
   for name in ['副歌','桥段']:
    await track.get_by_role('tab',name=name,exact=True).click()
    await expect(track.get_by_role('button',name='8 小节',exact=True)).to_have_attribute('aria-pressed','true')
   await track.get_by_role('tab',name='主歌',exact=True).click()
   await expect(track.get_by_role('button',name='4 小节',exact=True)).to_have_attribute('aria-pressed','true')
   await track.screenshot(path=str(ROOT/'four-bars.png'))
   await track.get_by_role('button',name='8 小节',exact=True).click()
   cell=track.get_by_role('button',name='第 1 小节 第 1 拍 Am9',exact=True)
   await cell.click()
   editor=page.get_by_role('dialog',name='选择和弦',exact=True)
   await expect(editor).to_be_visible()
   await editor.get_by_role('button',name='D',exact=True).click()
   await editor.get_by_role('button',name='填入',exact=True).click()
   await expect(track.get_by_role('button',name='第 1 小节 第 1 拍 Dm9',exact=True)).to_be_visible()
   await track.get_by_role('tab',name='副歌',exact=True).click()
   await expect(track.get_by_role('button',name='第 1 小节 第 1 拍 Am9',exact=True)).to_be_visible()
   await track.get_by_role('tab',name='主歌',exact=True).click()
   await expect(track.get_by_role('button',name='第 1 小节 第 1 拍 Dm9',exact=True)).to_be_visible()
   await track.screenshot(path=str(ROOT/'eight-bars.png'))
   await page.get_by_role('button',name='English',exact=True).click()
   track=page.get_by_label('Chord track',exact=True)
   await expect(track.get_by_role('tab',name='Verse',exact=True)).to_be_visible()
   await expect(track.get_by_role('button',name='4 bar',exact=True)).to_be_visible()
   await page.get_by_role('button',name='中文',exact=True).click()
   track=page.get_by_label('和弦轨',exact=True)
   await expect(track.get_by_role('tab',name='主歌',exact=True)).to_be_visible()
   await page.get_by_role('button',name='关闭贝斯',exact=True).click()
   await expect(track.get_by_role('tab',name='主歌',exact=True)).not_to_be_visible()
   assert not errors,errors
   print('PASS compact track / independent 4-8 bars / chord editing / bilingual / mute-only CC11 / dashed tap', 'offline' if bundle else 'preview')
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  await b.close()
asyncio.run(main())
