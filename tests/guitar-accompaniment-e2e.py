import asyncio,re,os
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/guitar157');ROOT.mkdir(parents=True,exist_ok=True)
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);page=await b.new_page(viewport={'width':1280,'height':1800});errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE:',m.text))
  await page.add_init_script("window.__sent=[];navigator.requestMIDIAccess=async()=>({outputs:new Map([['o',{id:'o',name:'Test Synth',open:async()=>{},close:async()=>{},clear(){},send(d){window.__sent.push([...d])}}]]),inputs:new Map(),onstatechange:null})")
  try:
   await page.goto(os.getenv('MIDI_TEST_URL','http://localhost:8080/'),wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
   hit=page.get_by_role('button',name='声部音量',exact=True)
   await hit.hover();await expect(hit.locator('path')).to_have_attribute('d',re.compile('M 29 15'))
   await hit.screenshot(path=str(ROOT/'outline.png'))
   await hit.click();await expect(page.get_by_role('dialog',name='声部音量',exact=True)).to_be_visible()
   await page.get_by_role('button',name='关闭声部音量',exact=True).click()
   print('PASS shaped hit opens CC11 panel')
   await page.get_by_role('button',name='连接',exact=True).click()
   await expect(page.get_by_role('dialog',name='连接设置',exact=True)).to_be_visible()
   await page.get_by_role('button',name='扫描 MIDI 输出',exact=True).click()
   await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click();await page.get_by_role('option',name='Test Synth',exact=True).click()
   await page.get_by_role('button',name='打开贝斯',exact=True).click()
   await expect(page.get_by_role('tab',name='主歌',exact=True)).to_be_visible()
   await page.get_by_role('button',name='风格',exact=True).click()
   style=page.get_by_role('dialog',name='选择风格',exact=True)
   await expect(style).to_be_visible()
   await style.get_by_role('button',name=re.compile('^放克 ')).click()
   await expect(style).not_to_be_visible()
   await page.locator('.pdl-preview').get_by_role('button',name=re.compile('^左踩钉：')).click()
   await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','chorus')
   await page.wait_for_function('window.__sent.filter(d=>d[0]===152).length>=4')
   sent=await page.evaluate('window.__sent')
   assert [200,83] in sent and [184,6,2] in sent
   assert any(d[0]==232 and d[2]!=64 for d in sent)
   print('PASS Funk emits CH8 poly strum and slide bend')
   await page.get_by_role('button',name='关闭贝斯',exact=True).click()
   for cc in [64,123,120]: assert [184,cc,0] in await page.evaluate('window.__sent')
   assert [232,0,64] in await page.evaluate('window.__sent')
   print('PASS accompaniment off clears guitar and centers bend')
  except Exception:
   style=page.get_by_role('dialog',name='选择风格',exact=True)
   await expect(style).to_be_visible()
   await style.get_by_role('button',name=re.compile('^放克 ')).click()
   await expect(style).not_to_be_visible()
   await page.locator('.pdl-preview').get_by_role('button',name=re.compile('^左踩钉：')).click()
   await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','chorus')
   await page.wait_for_function('window.__sent.filter(d=>d[0]===152).length>=4')
   sent=await page.evaluate('window.__sent')
   assert [200,83] in sent and [184,6,2] in sent
   assert any(d[0]==232 and d[2]!=64 for d in sent)
   print('PASS Funk emits CH8 poly strum and slide bend')
   await page.get_by_role('button',name='关闭贝斯',exact=True).click()
   for cc in [64,123,120]: assert [184,cc,0] in await page.evaluate('window.__sent')
   assert [232,0,64] in await page.evaluate('window.__sent')
   print('PASS accompaniment off clears guitar and centers bend');await page.screenshot(path=str(ROOT/'failure.png'));raise
  assert not errors,errors
  await b.close()
asyncio.run(main())
