import asyncio,os,re
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).parent
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);page=await b.new_page(viewport={'width':1280,'height':1800});errors=[]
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
  try:
   await page.goto('https://offline.aeroband.test/' if bundle else 'http://localhost:8080/',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
   await page.get_by_role('button',name='连接',exact=True).click()
   await expect(page.get_by_role('dialog',name='连接设置',exact=True)).to_be_visible()
   await page.get_by_role('button',name='扫描 MIDI 输出',exact=True).click()
   await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click()
   await page.get_by_role('option',name='Test Synth',exact=True).click()
   await page.get_by_role('button',name='风格',exact=True).click()
   dialog=page.get_by_role('dialog',name='选择风格',exact=True)
   await expect(dialog).to_be_visible()
   await dialog.get_by_role('button',name=re.compile('^放克 ')).click()
   player=page.get_by_test_id('vinyl-player')
   await expect(player).to_have_attribute('data-style','6')
   await expect(player).to_have_attribute('data-changing','false')
   await page.get_by_role('button',name='打开贝斯',exact=True).click()
   track=page.get_by_label('和弦轨',exact=True)
   await track.get_by_role('tab',name='副歌',exact=True).click()
   await track.get_by_role('button',name='4 小节',exact=True).click()
   for root,attr,allowed in [('C','maj7',{0,2,4,5,7,9,11}),('F','maj7',{5,7,9,10,0,2,4}),('C','maj7#11',{0,2,4,6,7,9,11})]:
    for bar in range(1,5):
     await track.get_by_role('button',name=re.compile(f'^第 {bar} 小节 第 1 拍 ')).click()
     ed=page.get_by_role('dialog',name='选择和弦',exact=True);await expect(ed).to_be_visible()
     await ed.get_by_role('button',name=root,exact=True).click()
     await ed.get_by_role('button',name=attr,exact=True).click()
     await ed.get_by_role('button',name='填入',exact=True).click()
     await expect(track.get_by_role('button',name=f'第 {bar} 小节 第 1 拍 {root}{attr}',exact=True)).to_be_visible()
    await page.evaluate('window.__sent=[]')
    await page.locator('.pdl-preview').get_by_role('button',name=re.compile('^左踩钉：')).click()
    await expect(player).to_have_attribute('data-section','chorus')
    await page.wait_for_function('window.__sent.filter(d=>d[0]===150&&d[2]>0).length>=12')
    notes=await page.evaluate('window.__sent.filter(d=>d[0]===150&&d[2]>0).map(d=>d[1])')
    assert all(n%12 in allowed for n in notes),(root,attr,notes)
    await page.screenshot(path=str(ROOT/(root+attr.replace('#','sharp')+'.png')))
    print('PASS actual CH6 output',root+attr,notes)
    await page.get_by_role('button',name='停止',exact=True).click()
    await expect(player).to_have_attribute('data-section','stopped')
   assert not errors,errors
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  await b.close()
asyncio.run(main())
