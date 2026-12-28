import asyncio, os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect
root=Path(__file__).resolve().parent.parent
ns={};exec((root/'tests/live-sync-e2e.py').read_text().split('async def main():')[0],ns)
MOCK=ns['MOCK'].replace('let stream, slot=1, mode=0;', '''let stream, slot=1, mode=0;
window.rightValues=[8,67,1,...Array(6).fill([0,32,75,96,140,1]).flat(),...Array(11).fill(0)];
window.rhReads=0;
const rh=()=>[0,100,...window.rightValues.flatMap(v=>[v&255,v>>8]),...Array(28).fill(0)];''')
MOCK=MOCK.replace('if(cmd===235)', '''if(op===14&&cmd===28){window.rhReads++;r=window.badRead?[0]:rh();if(window.holdRead){window.releaseRead=()=>stream.enqueue(frame(op,cmd,idx,r));return;}}
else if(op===14&&cmd===27){window.rightValues=Array.from({length:50},(_,i)=>p[2+i*2]+p[3+i*2]*256);r=[0];}
else if(cmd===235)''')
if os.environ.get('NATIVE'):
 MOCK=MOCK.replace('let stream, slot=1, mode=0;', 'const rx=[]; let stream, slot=1, mode=0;').replace('start:c=>stream=c','start:c=>stream={enqueue:b=>rx.push(...b)}')
 import ast
 tree=ast.parse((root/'tests/native-live-sync-e2e.py').read_text())
 bridge=next(ast.literal_eval(node.value.args[1]) for node in tree.body if isinstance(node,ast.Assign) and isinstance(node.value,ast.Call) and len(node.value.args)==2 and isinstance(node.value.args[0],ast.Constant) and node.value.args[0].value=="Object.defineProperty(navigator,'serial'")
 bridge=bridge.replace("let result=true;","let result=null;")
 MOCK=MOCK.replace("Object.defineProperty(navigator,'serial'",bridge)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await browser.new_context(viewport={'width':1280,'height':1800})
  bundle=os.environ.get('BUNDLE_DIR')
  if bundle:
   async def serve(route):
    path=urlparse(route.request.url).path
    target=Path(bundle)/('index.html' if path=='/' else path.lstrip('/'))
    if target.is_file():await route.fulfill(path=str(target))
    else:await route.abort()
   await context.route('http://localhost:8080/**',serve)
  page=await context.new_page(); errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:print('CONSOLE ERROR:',m.text) if m.type=='error' else None)
  await page.add_init_script(MOCK)
  try:
   await page.goto('http://localhost:8080/',wait_until='domcontentloaded')
   await expect(page.get_by_role('slider',name='表情踏板',exact=True)).to_be_visible()
   await page.get_by_role('button',name='连接',exact=True).click()
   if os.environ.get('NATIVE'):
    await page.get_by_role('button',name='扫描串口',exact=True).click()
   await page.get_by_role('dialog',name='连接设置',exact=True).get_by_role('button',name='连接',exact=True).click()
   await expect(page.get_by_role('button',name='创作',exact=True)).to_be_enabled()
   await page.get_by_role('button',name='关闭连接设置',exact=True).click()
   assert await page.evaluate('window.rhReads')==1
   assert not await page.evaluate('window.sent.some(b=>b[6]===14&&b[7]===27)')
   print('PASS connection GET only')
   await page.get_by_role('button',name='琴弦调整',exact=True).click()
   panel=page.get_by_role('dialog',name='琴弦调整',exact=True)
   await page.wait_for_function('window.rhReads===2')
   await expect(panel.get_by_role('slider',name='拍弦灵敏度',exact=True)).to_have_value('67')
   await expect(panel.get_by_role('slider',name='MIDI 延时',exact=True)).to_have_value('8')
   await expect(panel.get_by_role('radio',name='进阶模式',exact=True)).to_have_attribute('aria-checked','true')
   await expect(panel.get_by_role('slider',name='传感器灵敏度',exact=True)).to_have_attribute('aria-valuenow','140')
   mask=panel.get_by_role('radiogroup',name='拍弦杂音屏蔽',exact=True)
   await expect(mask.get_by_role('radio',name='开',exact=True)).to_have_attribute('aria-checked','true')
   assert await page.evaluate('window.rhReads')==2
   print('PASS complete right-hand read in UI')
   await mask.get_by_role('radio',name='关',exact=True).click()
   await expect(mask.get_by_role('radio',name='关',exact=True)).to_have_attribute('aria-checked','true')
   await page.wait_for_function('window.sent.some(b=>b[6]===14&&b[7]===27&&b[18]===0)')
   frame=await page.evaluate('window.sent.filter(b=>b[6]===14&&b[7]===27).at(-1)')
   assert len(frame)==142 and frame[3:8]==[11,2,64,14,27] and frame[12:14]==[0,100]
   assert frame[114:]==[0]*28 and frame[18:20]==[0,0]
   await panel.get_by_role('radio',name='简易模式',exact=True).click()
   await page.wait_for_function('window.sent.filter(b=>b[6]===14&&b[7]===27).at(-1)?.[30]===0')
   await panel.get_by_role('radio',name='进阶模式',exact=True).click()
   await expect(panel.get_by_role('slider',name='传感器灵敏度',exact=True)).to_be_visible()
   await page.wait_for_function('window.sent.filter(b=>b[6]===14&&b[7]===27).at(-1)?.[30]===1')
   sensor=panel.get_by_role('slider',name='传感器灵敏度',exact=True)
   await expect(sensor).to_have_attribute('aria-valuemin','50')
   # Keyboard curve edit issues one complete parameter command.
   before=await page.evaluate('window.sent.length')
   await sensor.press('ArrowLeft')
   await expect(sensor).to_have_attribute('aria-valuenow','139')
   await page.wait_for_function('(n)=>window.sent.slice(n).some(b=>b[6]===14&&b[7]===27&&b[28]===139)',arg=before)
   print('PASS noise mask, mode switch and advanced edit use AG02')
   # Runtime reports must not restore the old connection curve.
   await page.evaluate('window.notify(3,149,[2])')
   await expect(sensor).to_have_attribute('aria-valuenow','139')
   await panel.screenshot(path='/tmp/browser/right-hand/panel.png')
   await page.get_by_role('button',name='关闭琴弦调整',exact=True).click()
   await expect(panel).not_to_be_visible()
   await page.evaluate('window.holdRead=true;window.rightValues[1]=21')
   await page.get_by_role('button',name='琴弦调整',exact=True).click()
   await expect(panel).to_be_visible()
   await page.wait_for_function('typeof window.releaseRead==="function"')
   # Change a curve while the GET is in flight; its late reply must not replace the draft.
   await panel.get_by_role('slider',name='传感器灵敏度',exact=True).press('ArrowLeft')
   await expect(panel.get_by_role('slider',name='传感器灵敏度',exact=True)).to_have_attribute('aria-valuenow','138')
   await page.evaluate('window.holdRead=false;window.releaseRead()')
   await page.wait_for_function('window.rightValues[7]===138')
   await expect(panel.get_by_role('slider',name='拍弦灵敏度',exact=True)).to_have_value('67')
   print('PASS late read cannot overwrite new edit')
   await page.get_by_role('button',name='关闭琴弦调整',exact=True).click()
   await expect(panel).not_to_be_visible()
   await page.evaluate('window.badRead=true')
   await page.get_by_role('button',name='琴弦调整',exact=True).click()
   await expect(page.get_by_text('右手参数读取失败，请重新打开',exact=True)).to_be_visible()
   await expect(panel.get_by_role('slider',name='拍弦灵敏度',exact=True)).to_have_value('67')
   print('PASS invalid read preserves current curve')
   await page.get_by_role('button',name='English',exact=True).click()
   await expect(page.get_by_role('radiogroup',name='String Slap Noise Mask',exact=True)).to_be_visible()
   await expect(page.get_by_role('radiogroup',name='String Slap Noise Mask',exact=True).get_by_role('radio',name='Off',exact=True)).to_have_attribute('aria-checked','true')
   assert not errors,errors
   print('PASS bilingual controls and no page errors')
  except Exception:
   print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path='/tmp/browser/right-hand/failure.png');raise
  await browser.close()
asyncio.run(main())
