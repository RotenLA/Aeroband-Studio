import os,asyncio
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/bass-e2e-test');ROOT.mkdir(parents=True,exist_ok=True)
STUB="""window.__sent=[];navigator.requestMIDIAccess=async()=>{const o={id:'o1',name:'Test Synth',open:async()=>{},close:async()=>{},clear(){},send(d,t){window.__sent.push({d:[...d],t,now:performance.now()})}};return{outputs:new Map([['o1',o]]),inputs:new Map(),onstatechange:null}};"""
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);page=await b.new_page(viewport={'width':1280,'height':1800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  await page.add_init_script(STUB)
  try:
   await page.goto(os.getenv('MIDI_TEST_URL','http://localhost:8080/'),wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
   await page.wait_for_function("Object.keys(document.querySelector('.ct-toggle')||{}).some(k=>k.startsWith('__reactProps'))")
   await page.get_by_role('button',name='连接',exact=True).click();await page.get_by_role('button',name='扫描 MIDI 输出',exact=True).click();await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click();await page.get_by_role('option',name='Test Synth',exact=True).click()
   await expect(page.get_by_text('鼓 MIDI 输出 · CH 10',exact=True)).to_be_visible()
   await page.get_by_role('button',name='打开贝斯',exact=True).click();await expect(page.get_by_role('button',name='关闭贝斯',exact=True)).to_have_attribute('aria-pressed','true')
   await page.get_by_role('button',name='拍号 4/4',exact=True).click();dialog=page.get_by_role('dialog',name='拍号',exact=True);await expect(dialog).to_be_visible();await dialog.screenshot(path=str(ROOT/'meter.png'))
   await dialog.get_by_role('button',name='3/4',exact=True).click();await expect(page.get_by_label('和弦轨',exact=True)).to_have_attribute('data-ts','3/4')
   await page.get_by_role('button',name='碟片',exact=True).click();await expect(page.get_by_role('button',name='碟片',exact=True)).to_have_attribute('aria-expanded','true');await expect(page.locator('.vp-orbit-disc.visible')).to_have_count(5)
   await page.get_by_role('button',name='风格',exact=True).click();await expect(page.get_by_role('button',name='碟片',exact=True)).to_have_attribute('aria-expanded','false');await expect(page.get_by_role('dialog',name='选择风格',exact=True)).to_be_visible()
   await page.get_by_role('button',name='碟片',exact=True).click();await expect(page.get_by_role('dialog',name='选择风格',exact=True)).to_have_count(0);await expect(page.get_by_role('button',name='碟片',exact=True)).to_have_attribute('aria-expanded','true')
   await page.get_by_role('button',name='碟片',exact=True).click()
   await page.get_by_role('button',name='播放选中碟片',exact=True).click();await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','introA');await expect(page.locator('.ct-playhead')).to_have_count(1)
   await page.wait_for_function('window.__sent.some(e=>e.d[0]===154)')
   assert await page.evaluate('window.__sent.some(e=>e.d[0]===186&&e.d[1]===0&&e.d[2]===0)&&window.__sent.some(e=>e.d[0]===202&&e.d[1]===82)')
   await page.screenshot(path=str(ROOT/'playing.png'))
   await page.get_by_role('button',name='关闭贝斯',exact=True).click();await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_have_attribute('aria-pressed','false')
   await page.get_by_role('button',name='停止',exact=True).click();await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','outro');await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','stopped',timeout=15000)
   print('PASS layout/meter/windows/bass channel11/bank/program/stop',len(await page.evaluate('window.__sent')),errors)
   assert not errors
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  await b.close()
asyncio.run(main())
