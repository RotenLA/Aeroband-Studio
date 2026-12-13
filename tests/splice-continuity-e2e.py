import asyncio,os,re
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/splice155');ROOT.mkdir(parents=True,exist_ok=True)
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
   await page.get_by_role('button',name='8 小节',exact=True).click()
   board=page.locator('.pdl-preview')
   async def beat(n):
    await page.evaluate(f'window.__clock=1000+{n}*60000/82')
   async def pedal(letter):
    await board.get_by_role('button',name=re.compile('^'+({'L':'左踩钉','R':'右踩钉'}.get(letter,'踩钉 '+letter))+'：')).click()
   await pedal('B');await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','verse')
   await beat(2.2);await pedal('L')
   await beat(3.01);await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','fill')
   await beat(4.01);await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','chorus')
   print('PASS third-beat request uses fourth-beat FILL, next-bar CHORUS')
   await beat(7.2);await pedal('R')
   await beat(8.01);await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','bridge')
   print('PASS final-beat request goes directly to BRIDGE next bar')
   await beat(9.2);await pedal('C')
   await beat(10.6);await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','break')
   await page.evaluate('window.__sent=[]')
   await beat(26.2)
   await expect(page.get_by_label('和弦轨',exact=True).locator('.ct-bar.playing')).to_have_attribute('data-bar','5')
   assert not await page.evaluate('window.__sent.some(d=>d[0]===150||d[0]===153)'), 'Break emitted groove notes'
   await pedal('C');await beat(27.01);await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','fill')
   await beat(28.01);await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','bridge')
   await expect(page.get_by_label('和弦轨',exact=True).locator('.ct-bar.playing')).to_have_attribute('data-bar','6')
   print('PASS Break silently counts bars and resumes remaining FILL without resetting chord position')
   await page.get_by_role('button',name='关闭贝斯',exact=True).click()
   for cc in [64,123,120]:
    assert await page.evaluate(f'window.__sent.some(d=>d[0]===182&&d[1]==={cc}&&d[2]===0)')
   print('PASS BASS off sends sustain reset, notes off and sound off')
   await page.get_by_role('button',name='停止',exact=True).click()
   await beat(32.01);await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','outro')
   await page.evaluate('window.__sent=[]')
   await beat(36.01);await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','stopped')
   assert await page.evaluate('window.__sent.some(d=>d[0]===182&&d[1]===120)')
   print('PASS OUTRO completes and always clears BASS channel')
   assert not errors,errors
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  await b.close()
asyncio.run(main())
