import asyncio,os
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/expression156');ROOT.mkdir(parents=True,exist_ok=True)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':1280,'height':1800});errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE:',m.text))
  await page.add_init_script("window.__sent=[];navigator.requestMIDIAccess=async()=>({outputs:new Map([['o',{id:'o',name:'Test Synth',open:async()=>{},close:async()=>{},clear(){},send(d){window.__sent.push([...d])}}]]),inputs:new Map(),onstatechange:null})")
  try:
   await page.goto(os.getenv('MIDI_TEST_URL','http://localhost:8080/'),wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
   await expect(page.get_by_role('button',name='贝斯输出设置',exact=True)).to_have_text('伴奏')
   await page.get_by_role('button',name='连接',exact=True).click()
   await expect(page.get_by_role('dialog',name='连接设置',exact=True)).to_be_visible()
   await page.get_by_role('button',name='扫描 MIDI 输出',exact=True).click()
   await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click()
   await page.get_by_role('option',name='Test Synth',exact=True).click()
   await page.get_by_role('button',name='声部音量',exact=True).click()
   panel=page.get_by_role('dialog',name='声部音量',exact=True)
   await expect(panel).to_be_visible()
   for name,value in [('演奏','100'),('吉他','100'),('贝斯','100'),('鼓','80')]:
    await expect(panel.get_by_role('slider',name=name,exact=True)).to_have_value(value)
   sent=await page.evaluate('window.__sent')
   assert [m for m in sent if m[1]==11]==[[176|ch,11,100] for ch in [0,1,2,3,4,5,7,14,8,6]]+[[185,11,80]],sent
   print('PASS initial CC11: exact channels and defaults')
   slider=panel.get_by_role('slider',name='吉他',exact=True)
   await slider.focus();await slider.press('ArrowRight')
   await expect(slider).to_have_value('101')
   assert [184,11,101] in await page.evaluate('window.__sent')
   await page.screenshot(path=str(ROOT/'panel.png'))
   await page.get_by_role('button',name='关闭声部音量',exact=True).click()
   await expect(panel).not_to_be_visible()
   await page.get_by_role('button',name='连接',exact=True).click()
   conn=page.get_by_role('dialog',name='连接设置',exact=True)
   await expect(conn).to_be_visible()
   # Disconnect only MIDI OUT, not MIDI IN.
   await conn.get_by_role('button',name='断开',exact=True).click()
   await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click()
   await page.get_by_role('option',name='Test Synth',exact=True).click()
   await page.get_by_role('button',name='声部音量',exact=True).click()
   await expect(panel).to_be_visible()
   assert (await page.evaluate('window.__sent')).count([184,11,101])>=2
   print('PASS reconnect sends current expression')
   await page.get_by_role('button',name='English',exact=True).click()
   await expect(page.get_by_role('button',name='Bass output settings',exact=True)).to_have_text('ACC')
   await expect(page.get_by_role('dialog',name='Part expression',exact=True)).to_be_visible()
   await expect(page.get_by_role('slider',name='Guitar',exact=True)).to_have_value('101')
   print('PASS bilingual control panel and ACC label')
   assert not errors,errors
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  await browser.close()
asyncio.run(main())
