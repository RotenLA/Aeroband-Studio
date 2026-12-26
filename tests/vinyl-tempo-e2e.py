import asyncio,json,os
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/v144')
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True);page=await browser.new_page(viewport={'width':1498,'height':1336});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  await page.add_init_script("""window.__sent=[];navigator.requestMIDIAccess=async()=>{const o={id:'o1',name:'Test Synth',open:async()=>{},close:async()=>{},clear(){},send(d,t){window.__sent.push([...d])}};return{outputs:new Map([['o1',o]]),inputs:new Map(),onstatechange:null}};""")
  await page.goto(os.getenv('MIDI_TEST_URL','http://localhost:8080/'),wait_until='domcontentloaded');await page.wait_for_function("Object.keys(document.querySelector('.vp-side-key')||{}).some(k=>k.startsWith('__reactProps'))")
  await page.evaluate("""()=>{const ids=['A','B','L','R','C','D','E','F','EXP'],inputs={},actions={};ids.forEach((id,i)=>{inputs[id]={type:'cc',channel:0,number:i+1,release:true};actions[id]=[{type:'drumToggle',number:i}];});actions.E=[{type:'timbreNext'}];actions.F=[{type:'tapTempo'}];actions.EXP=[{type:'none'}];localStorage.setItem('aeroband.pedal.v1',JSON.stringify({version:2,inputs,actions}));}""");await page.reload();await page.wait_for_function("Object.keys(document.querySelector('.vp-side-key')||{}).some(k=>k.startsWith('__reactProps'))")
  await page.get_by_role('button',name='连接',exact=True).click();await page.get_by_role('button',name='扫描 MIDI 输出').click();await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click();await page.get_by_role('option',name='Test Synth',exact=True).click();await page.mouse.click(400,1100)
  player=page.locator('.vinyl-player');await expect(player.locator('.vp-loaded')).to_contain_text('73 BPM')
  await page.get_by_role('button',name='锁定速度',exact=True).click();await expect(page.get_by_role('button',name='解锁速度',exact=True)).to_have_attribute('aria-pressed','true');await page.get_by_role('button',name='解锁速度',exact=True).click()
  await page.get_by_role('button',name='播放选中碟片',exact=True).click();await expect(player).to_have_attribute('data-section','introA');await page.get_by_role('button',name='碟片',exact=True).click();preview=page.get_by_role('button',name='试听碟片 2',exact=True);await expect(preview).to_be_visible();await expect(preview).to_be_disabled();await player.screenshot(path=str(ROOT/'playing.png'))
  await page.get_by_role('button',name='选中碟片 2',exact=True).click(position={'x':12,'y':40});await expect(player).to_have_attribute('data-playing','1',timeout=10000);await expect(page.locator('.pdl-preview')).to_contain_text('145 BPM')
  await page.get_by_role('button',name='锁定速度',exact=True).click();await page.get_by_role('button',name='碟片',exact=True).click();await page.get_by_role('button',name='选中碟片 3',exact=True).click(position={'x':12,'y':40});await expect(player).to_have_attribute('data-playing','2',timeout=15000);await expect(page.locator('.pdl-preview')).to_contain_text('145 BPM')
  await page.get_by_role('button',name='解锁速度',exact=True).click();await expect(page.locator('.pdl-preview')).to_contain_text('125 BPM')
  phases=await page.evaluate("""()=>Array.from(document.querySelectorAll('.pdl-preview .pdl-unit.beat')).flatMap(n=>n.getAnimations({subtree:true}).filter(a=>a.animationName==='pdl-beat').map(a=>({start:a.startTime,duration:a.effect.getTiming().duration})))""");print('phases',phases)
  assert len(phases)>=4 and max(x['start'] for x in phases)-min(x['start'] for x in phases)<1
  assert await page.evaluate('window.__sent.some(d=>d[0]===153)')
  await page.get_by_role('button',name='停止',exact=True).click();await expect(player).to_have_attribute('data-section','stopped',timeout=15000)
  await page.get_by_role('button',name='碟片',exact=True).click();await page.wait_for_timeout(600);await page.get_by_role('button',name='风格',exact=True).click();await page.get_by_role('dialog',name='选择风格').get_by_role('button',name='摇滚',exact=False).click();await page.wait_for_timeout(700)
  await page.wait_for_function("Array.from(document.querySelector('.vp-orbit-disc.visible').getAnimations()).some(a=>a.effect.getTiming().duration===550&&a.currentTime>20&&a.currentTime<550)")
  anim=await page.locator('.vp-orbit-disc.visible').first.evaluate("n=>n.getAnimations().map(a=>({duration:a.effect.getTiming().duration,time:a.currentTime}))");print('style reopen',anim);assert any(a['duration']==550 and 0<a['time']<550 for a in anim)
  await page.wait_for_timeout(500);await player.screenshot(path=str(ROOT/'style.png'));await page.locator('.pdl-preview').screenshot(path=str(ROOT/'pedal.png'))
  await page.get_by_role('button',name='English',exact=True).click();await expect(page.get_by_role('button',name='Lock tempo',exact=True)).to_be_visible()
  await page.set_viewport_size({'width':390,'height':844});await page.screenshot(path=str(ROOT/'mobile.png'))
  print('messages',await page.evaluate('window.__sent.length'),'errors',errors);assert not errors;await browser.close()
asyncio.run(main())
