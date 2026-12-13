import asyncio,os,re
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/bass-continuity-e2e');ROOT.mkdir(parents=True,exist_ok=True)
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);page=await b.new_page(viewport={'width':1280,'height':1800});errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE:',m.text))
  await page.add_init_script("window.__sent=[];window.__clock=1000;performance.now=()=>window.__clock;navigator.requestMIDIAccess=async()=>({outputs:new Map([['o',{id:'o',name:'Test Synth',open:async()=>{},close:async()=>{},clear(){},send(d){window.__sent.push([...d])}}]]),inputs:new Map(),onstatechange:null})")
  try:
   await page.goto(os.getenv('MIDI_TEST_URL','http://localhost:8080/'),wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
   await page.get_by_role('button',name='连接',exact=True).click();await expect(page.get_by_role('dialog',name='连接设置',exact=True)).to_be_visible()
   await page.get_by_role('button',name='扫描 MIDI 输出',exact=True).click();await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click();await page.get_by_role('option',name='Test Synth',exact=True).click()
   await page.get_by_role('button',name='打开贝斯',exact=True).click();await expect(page.get_by_role('tab',name='主歌',exact=True)).to_be_visible()
   await page.get_by_role('button',name='8 小节',exact=True).click();await page.get_by_role('button',name='关闭贝斯',exact=True).click()
   await page.locator('.pdl-preview').get_by_role('button',name=re.compile('^踩钉 B：')).click();await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','verse')
   await page.evaluate('window.__clock=1000+20.1*60000/82')
   await page.get_by_role('button',name='打开贝斯',exact=True).click()
   await expect(page.get_by_label('和弦轨',exact=True).locator('.ct-bar.playing')).to_have_attribute('data-bar','6')
   assert not await page.evaluate('window.__sent.some(d=>d[0]===150)'),'muted interval leaked bass'
   await page.get_by_label('和弦轨',exact=True).screenshot(path=str(ROOT/'sixth-bar.png'))
   print('PASS four-bar drum repeat -> chord bar 6 after muted playback')
   await page.get_by_role('button',name='关闭贝斯',exact=True).click();await page.evaluate('window.__clock=1000+24.1*60000/82');await page.get_by_role('button',name='打开贝斯',exact=True).click()
   await expect(page.get_by_label('和弦轨',exact=True).locator('.ct-bar.playing')).to_have_attribute('data-bar','7')
   print('PASS repeated BASS off/on keeps chord bar 7')
   await page.get_by_role('button',name='停止',exact=True).click();await page.evaluate('window.__clock=1000+28.01*60000/82')
   await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','outro')
   await expect(page.get_by_label('和弦轨',exact=True).locator('.ct-bar.playing')).to_have_attribute('data-bar','8')
   assert await page.evaluate('window.__sent.some(d=>d[0]===150&&d[2]===85)'), 'no ending root'
   await page.evaluate('window.__clock=1000+32.01*60000/82');await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','stopped')
   print('PASS spliced OUTRO root on next bar and full-bar stop')
   assert not errors,errors
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  await b.close()
asyncio.run(main())
