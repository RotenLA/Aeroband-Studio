import asyncio,os,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/v141');ROOT.mkdir(parents=True,exist_ok=True)
STUB="""window.__sent=[];navigator.requestMIDIAccess=async()=>{const o={id:'o1',name:'Test Synth',open:async()=>{},close:async()=>{},clear(){},send(d,t){window.__sent.push({d:[...d],t,now:performance.now()})}};return{outputs:new Map([['o1',o]]),inputs:new Map(),onstatechange:null}};"""
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);page=await b.new_page(viewport={'width':1498,'height':1336});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  await page.add_init_script(STUB);await page.goto(os.getenv('MIDI_TEST_URL','http://localhost:8080/'))
  await expect(page.get_by_role('button',name='碟片',exact=True)).to_be_visible()
  await page.evaluate("""()=>{const ids=['A','B','L','R','C','D','E','F','EXP'],inputs={},actions={};ids.forEach((id,i)=>{inputs[id]={type:'cc',channel:0,number:i+1,release:true};actions[id]=[{type:'drumToggle',number:i}];});actions.E=[{type:'timbreNext'}];actions.F=[{type:'tapTempo'}];actions.EXP=[{type:'none'}];localStorage.setItem('aeroband.pedal.v1',JSON.stringify({version:2,inputs,actions}));}""")
  await page.reload();await page.wait_for_function("Object.keys(document.querySelector('.vp-side-key')||{}).some(k=>k.startsWith('__reactProps'))");await page.wait_for_timeout(100)
  await page.get_by_role('button',name='连接',exact=True).click();await page.get_by_role('button',name='扫描 MIDI 输出').click();await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click();await page.get_by_role('option',name='Test Synth',exact=True).click();await expect(page.get_by_text('鼓 MIDI 输出 · CH 10')).to_be_visible();await page.mouse.click(400,1100)
  player=page.locator('.vinyl-player');feet=page.locator('.pdl-preview .pdl-foot')
  await feet.nth(2).click();await expect(player).to_have_attribute('data-section','verse');assert await page.evaluate('window.__sent.some(e=>e.d[0]===153)')
  await feet.nth(4).click();await expect(player).to_have_attribute('data-section','break');await page.wait_for_timeout(400);assert await page.evaluate('window.__sent.some(e=>e.d[1]===44)');await player.screenshot(path=str(ROOT/'break.png'))
  await feet.nth(4).click();await expect(player).to_have_attribute('data-section','fill');await expect(player).to_have_attribute('data-section','verse',timeout=15000)
  await feet.nth(5).click();await expect(player).to_have_attribute('data-section','bridge',timeout=15000)
  await feet.nth(0).click();await expect(player).to_have_attribute('data-section','outro',timeout=2500);await feet.nth(4).click();await expect(player).to_have_attribute('data-section','outro');await expect(player).to_have_attribute('data-section','stopped',timeout=15000)
  await feet.nth(3).click();await expect(player).to_have_attribute('data-section','chorus');await page.get_by_role('button',name='碟片',exact=True).click();await expect(page.locator('.vp-orbit-disc.visible')).to_have_count(5)
  await expect(page.get_by_role('button',name='试听碟片 2',exact=True)).to_be_visible();await expect(page.get_by_role('button',name='试听碟片 2',exact=True)).to_be_disabled()
  await page.get_by_role('button',name='选中碟片 2',exact=True).click(position={'x':12,'y':40});await expect(player).to_have_attribute('data-playing','1',timeout=15000);await expect(player).to_have_attribute('data-section','chorus',timeout=15000)
  await feet.nth(0).click();await expect(player).to_have_attribute('data-section','outro',timeout=2500);await page.get_by_role('button',name='碟片',exact=True).click();await page.get_by_role('button',name='选中碟片 3',exact=True).click(position={'x':12,'y':40});await expect(player).to_have_attribute('data-section','verse',timeout=15000);await expect(player).to_have_attribute('data-playing','2')
  await feet.nth(0).click();await expect(player).to_have_attribute('data-section','stopped',timeout=15000)
  await page.get_by_role('button',name='风格',exact=True).click();menu=page.get_by_role('dialog',name='选择风格');assert await menu.locator('.vp-style-option').count()==10;await menu.screenshot(path=str(ROOT/'styles-zh.png'));await menu.get_by_role('button',name='电子',exact=False).click();await expect(player).to_have_attribute('data-style','9');await page.get_by_role('button',name='碟片',exact=True).click();await expect(page.locator('.vp-orbit-disc.visible')).to_have_count(5);await page.screenshot(path=str(ROOT/'expanded.png'))
  await page.get_by_role('button',name='下一张碟片').click();await expect(page.locator('.vp-scroll')).to_contain_text('/ 15');await page.mouse.click(400,1100)
  await page.get_by_role('button',name='English',exact=True).click();await expect(page.get_by_role('button',name='Styles',exact=True)).to_be_visible();await page.get_by_role('button',name='Styles',exact=True).click();await page.get_by_role('dialog',name='Choose style').screenshot(path=str(ROOT/'styles-en.png'));await expect(page.get_by_role('button',name='Bossa Nova',exact=False)).to_be_visible();await page.mouse.click(400,1100)
  await expect(page.locator('.pdl-preview')).to_contain_text('Tone Slot');assert 'T 01' not in await page.locator('.pdl-preview').inner_text()
  print('MIDI messages',await page.evaluate('window.__sent.length'),'errors',errors);assert not errors
  await page.set_viewport_size({'width':390,'height':844});await page.get_by_role('button',name='Styles',exact=True).click();await page.screenshot(path=str(ROOT/'mobile.png'));await b.close()
asyncio.run(main())
