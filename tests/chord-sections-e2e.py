import asyncio,re,os
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/chord-sections-e2e');ROOT.mkdir(parents=True,exist_ok=True)
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);page=await b.new_page(viewport={'width':1280,'height':1800});errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  await page.add_init_script("window.__sent=[];navigator.requestMIDIAccess=async()=>({outputs:new Map([['o',{id:'o',name:'Test Synth',open:async()=>{},close:async()=>{},clear(){},send(d){window.__sent.push([...d])}}]]),inputs:new Map(),onstatechange:null})")
  try:
   await page.goto(os.getenv('MIDI_TEST_URL','http://localhost:8080/'),wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
   await expect(page.get_by_role('tab',name='主歌',exact=True)).not_to_be_visible()
   await page.get_by_role('button',name='连接',exact=True).click();await expect(page.get_by_role('dialog',name='连接设置',exact=True)).to_be_visible();await page.get_by_role('button',name='扫描 MIDI 输出',exact=True).click();await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click();await page.get_by_role('option',name='Test Synth',exact=True).click()
   await page.get_by_role('button',name='打开贝斯',exact=True).click()
   await expect(page.get_by_role('tab',name='主歌',exact=True)).to_be_visible()
   await page.get_by_role('button',name='4 小节',exact=True).click()
   await expect(page.get_by_label('和弦轨',exact=True).get_by_role('button',name='第 5 小节 第 1 拍 Fmaj7',exact=True)).to_have_count(0)
   await page.get_by_role('tab',name='副歌',exact=True).click();await expect(page.get_by_role('button',name='8 小节',exact=True)).to_have_attribute('aria-pressed','true')
   await page.get_by_role('tab',name='主歌',exact=True).click();await expect(page.get_by_role('button',name='4 小节',exact=True)).to_have_attribute('aria-pressed','true')
   await page.get_by_label('和弦轨',exact=True).screenshot(path=str(ROOT/'drawer.png'))
   photo=page.get_by_role('button',name='关闭贝斯',exact=True).locator('img');await expect(photo).to_be_visible();await expect(photo).to_have_attribute('src',re.compile('bass-switch-reference'))
   side=page.get_by_label('和弦轨',exact=True).locator('.ct-side');await side.screenshot(path=str(ROOT/'side.png'))
   centers=await side.locator('.ct-cap,.ct-led,.ct-toggle,.ct-ts,.ct-switch-photo').evaluate_all('(xs)=>xs.map(x=>{const r=x.getBoundingClientRect();return r.x+r.width/2})');assert max(centers)-min(centers)<1,centers
   await page.get_by_role('button',name='关闭贝斯',exact=True).screenshot(path=str(ROOT/'switch.png'))
   r=await page.get_by_role('button',name='关闭贝斯',exact=True).bounding_box();assert abs(r['width']-r['height'])<1
   await page.get_by_role('button',name='播放选中碟片',exact=True).click();await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','introA');await expect(page.locator('.ct-playhead')).to_have_count(0)
   await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','verse');await expect(page.locator('.ct-playhead')).to_have_count(1)
   assert await page.evaluate('window.__sent.some(d=>d[0]===182&&d[1]===126&&d[2]===1)&&window.__sent.some(d=>d[0]===198&&d[1]===82)&&window.__sent.some(d=>d[0]===150)')
   await page.get_by_role('tab',name='桥段',exact=True).click()
   await page.locator('.pdl-preview').get_by_role('button',name=re.compile('^左踩钉：')).click()
   await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','chorus')
   await expect(page.get_by_role('tab',name='副歌',exact=True)).to_have_attribute('aria-selected','true')
   await expect(page.get_by_role('button',name='8 小节',exact=True)).to_have_attribute('aria-pressed','true')
   await page.locator('.pdl-preview').get_by_role('button',name=re.compile('^踩钉 C：')).click()
   await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','break')
   await page.wait_for_function('window.__sent.some(d=>d[0]===150&&d[1]===8&&d[2]===70)')
   await expect(page.locator('.ct-playhead')).to_have_count(0)
   await page.get_by_label('和弦轨',exact=True).screenshot(path=str(ROOT/'chorus.png'))
   await page.get_by_role('button',name='关闭贝斯',exact=True).click();await expect(page.get_by_role('tab',name='主歌',exact=True)).not_to_be_visible()
   await page.get_by_role('button',name='停止',exact=True).click();await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','outro')
   await page.screenshot(path=str(ROOT/'closed.png'))
   await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','stopped')
   await expect(page.locator('.ct-playhead')).to_have_count(0)
   assert await page.evaluate('window.__sent.some(d=>d[0]===185&&d[1]===123&&d[2]===0)')
   assert not errors,errors
   print('PASS drawer/4-8 independent pages/round switch/INTRO no cursor/ch6 Mono/bass output/auto chorus/Break Note8')
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  await b.close()
asyncio.run(main())
