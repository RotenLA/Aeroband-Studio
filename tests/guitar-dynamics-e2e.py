import asyncio, os, re
from pathlib import Path
from playwright.async_api import async_playwright, expect

async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  for style in ['融合','放克']:
   page=await browser.new_page(viewport={'width':1280,'height':1800}); errors=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR:',m.text))
   await page.clock.install()
   await page.add_init_script("window.__sent=[];navigator.requestMIDIAccess=async()=>({outputs:new Map([['o',{id:'o',name:'Test Synth',open:async()=>{},close:async()=>{},clear(){},send(d){window.__sent.push([...d])}}]]),inputs:new Map(),onstatechange:null})")
   try:
    await page.goto(os.getenv('MIDI_TEST_URL','http://localhost:8080/'),wait_until='domcontentloaded')
    await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
    await page.get_by_role('button',name='连接',exact=True).click()
    await expect(page.get_by_role('dialog',name='连接设置',exact=True)).to_be_visible()
    await page.get_by_role('button',name='扫描 MIDI 输出',exact=True).click()
    await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click()
    await page.get_by_role('option',name='Test Synth',exact=True).click()
    await page.get_by_role('button',name='打开贝斯',exact=True).click()
    await expect(page.get_by_role('tab',name='主歌',exact=True)).to_be_visible()
    await page.get_by_role('button',name='风格',exact=True).click()
    dialog=page.get_by_role('dialog',name='选择风格',exact=True)
    await expect(dialog).to_be_visible()
    await dialog.get_by_role('button',name=re.compile('^'+style+' ')).click()
    await expect(dialog).not_to_be_visible()
    await page.locator('.pdl-preview').get_by_role('button',name=re.compile('^左踩钉：')).click()
    await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','chorus')
    await page.clock.run_for(20000)
    await page.wait_for_function('window.__sent.filter(d=>d[0]===152&&d[2]>0).length>=60')
    sent=await page.evaluate('window.__sent'); velocities=[d[2] for d in sent if d[0]==152 and d[2]>0]
    assert all(v in [27,28,29,55,56,57,74,75,76,80,81,82,84,85,86] for v in velocities),velocities
    assert any(v<=32 for v in velocities) and any(33<=v<=64 for v in velocities) and any(v>=65 for v in velocities),velocities
    assert [200,83] in sent
    await page.get_by_role('button',name='关闭贝斯',exact=True).click()
    await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
    sent=await page.evaluate('window.__sent')
    for cc in [64,123,120]: assert [184,cc,0] in sent
    assert not errors,errors
    print('PASS',style,'actual CH8 velocities:',sorted(set(velocities)),'notes:',len(velocities))
   except Exception:
    print(await page.locator('body').aria_snapshot())
    await page.screenshot(path=str(Path(__file__).parent/'failure.png'))
    raise
   finally: await page.close()
  await browser.close()
asyncio.run(main())
