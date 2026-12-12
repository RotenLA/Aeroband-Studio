from pathlib import Path
Path('/tmp/browser/v140').mkdir(parents=True,exist_ok=True)
import asyncio
from playwright.async_api import async_playwright, expect
STUB="""window.__sent=[];navigator.requestMIDIAccess=async()=>{const o={id:'o1',name:'Test Synth',open:async()=>{},close:async()=>{},clear(){},send(d){window.__sent.push([...d])}};return{outputs:new Map([['o1',o]]),inputs:new Map(),onstatechange:null}};"""
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(headless=True);pg=await b.new_page(viewport={'width':1280,'height':1800})
    await pg.add_init_script(STUB);errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    await pg.goto(__import__('os').environ.get('MIDI_TEST_URL','http://localhost:8080/'))
    disc=pg.get_by_role('button',name='碟片',exact=True);await expect(disc).to_be_visible()
    await pg.get_by_role('button',name='连接',exact=True).click()
    sel=pg.get_by_label('MIDI 输出口');await expect(sel).to_be_visible()
    await expect(pg.get_by_text('MIDI 输出',exact=True)).to_be_visible()
    await pg.get_by_role('button',name='扫描 MIDI 输出').click()
    await pg.get_by_role('combobox',name='MIDI 输出口',exact=True).click()
    await pg.get_by_role('option',name='Test Synth',exact=True).click()
    await expect(pg.get_by_text('鼓 MIDI 输出 · CH 10')).to_be_visible()
    await pg.keyboard.press('Escape');await pg.mouse.click(400,1700)
    await pg.locator('.vinyl-player').screenshot(path='/tmp/browser/v140/player.png')
    await pg.get_by_role('button',name='播放选中碟片').click()
    await pg.wait_for_function('window.__sent.filter(m=>m[0]===0x99).length>8')
    await expect(pg.get_by_role('button',name='停止',exact=True)).to_be_visible()
    await pg.get_by_role('button',name='停止',exact=True).click()
    await expect(pg.get_by_role('button',name='播放选中碟片')).to_be_visible(timeout=15000)
    msgs=await pg.evaluate('window.__sent');print('sent',len(msgs),'statuses',sorted({m[0] for m in msgs}))
    await pg.get_by_role('button',name='English').click()
    await expect(pg.get_by_role('button',name='Discs',exact=True)).to_be_visible()
    await pg.locator('.vinyl-player').screenshot(path='/tmp/browser/v140/player-en.png')
    print('errors',errs);await b.close()
asyncio.run(main())
