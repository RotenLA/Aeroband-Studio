import asyncio, os
from playwright.async_api import async_playwright
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':1498,'height':1336})
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  await page.add_init_script('''window.midiEvents=[]; navigator.requestMIDIAccess=async()=>({inputs:new Map(),outputs:new Map([['drums',{id:'drums',name:'GM Drum Test',open:async()=>window.midiEvents.push('open'),close:async()=>window.midiEvents.push('close'),clear:()=>window.midiEvents.push('clear'),send:d=>window.midiEvents.push(d)}]]),onstatechange:null});''')
  await page.goto(os.environ.get('MIDI_TEST_URL','http://localhost:8080'),wait_until='domcontentloaded')
  await page.get_by_role('button',name='连接',exact=True).click()
  await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click()
  await page.get_by_role('option',name='GM Drum Test',exact=True).click()
  await page.get_by_text('鼓 MIDI 输出 · CH 10',exact=True).wait_for()
  assert 'open' in await page.evaluate('window.midiEvents')
  await page.screenshot(path='/tmp/browser/vinyl-1319/connected.png')
  await page.locator('.conn-row').filter(has_text='MIDI OUT').get_by_role('button',name='断开',exact=True).click()
  assert [185,123,0] in await page.evaluate('window.midiEvents')
  await page.keyboard.press('Escape')
  await page.get_by_role('button',name='播放选中碟片',exact=True).click()
  await page.get_by_text('缺少原始鼓 MIDI 素材，暂不能播放',exact=True).wait_for()
  await page.screenshot(path='/tmp/browser/vinyl-1319/home.png')
  assert not errors,errors
  print('MIDI OUT selection, cleanup and missing-material guard passed; no runtime errors')
  await browser.close()
asyncio.run(main())
