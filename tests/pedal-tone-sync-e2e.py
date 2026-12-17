import asyncio,os
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/tone166');ROOT.mkdir(parents=True,exist_ok=True)
fixture=Path(__file__).with_name('native-live-sync-e2e.py').read_text().split('async def main(bundle=None):')[0]
namespace={'__file__':str(Path(__file__).with_name('native-live-sync-e2e.py').resolve())};exec(fixture,namespace)
mock=namespace['MOCK'].replace('window.sent=[];', 'window.sent=[]; window.injectRaw=b=>rx.push(...b);')
mock=mock.replace('if(cmd===235){slot=p[0];r=[0];}', '''if(cmd===235){slot=p[0];r=[0];const report=Array(69).fill(0);report[0]=slot;report.splice(5,new TextEncoder().encode('音色'+slot).length,...new TextEncoder().encode('音色'+slot));report.splice(37,new TextEncoder().encode('Tone'+slot).length,...new TextEncoder().encode('Tone'+slot));setTimeout(()=>window.notify(3,236,report),2);}''')
mock=mock.replace('else if(op===3&&cmd===145)', '''else if(op===3&&cmd===35)r=[p[0],p[0]===0?20:0,...Array(20).fill(0)];
else if(op===4&&cmd===6)r=[p[0],p[1],slot===2?0:1];
else if(op===3&&cmd===145)''')
mock=mock.replace('result=rx.splice(0,7);','result=rx.splice(0,window.burstBatch?256:7);')
(ROOT/'mock.js').write_text(mock)
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':1280,'height':1800}); errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR',m.text))
  await page.add_init_script((ROOT/'mock.js').read_text())
  bundle=os.getenv('BUNDLE_DIR')
  if bundle:
   from urllib.parse import urlparse
   async def serve(route):
    f=Path(bundle)/urlparse(route.request.url).path.lstrip('/');f=f/'index.html' if f.is_dir() else f
    if f.is_file():await route.fulfill(path=str(f))
    else:await route.abort()
   await page.route('http://localhost:8080/**',serve)
  try:
   await page.goto('http://localhost:8080/',wait_until='domcontentloaded')
   await expect(page.locator('[data-language-ready]')).to_be_visible()
   await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
   await page.get_by_role('button',name='连接',exact=True).click()
   card=page.get_by_role('dialog',name='连接设置',exact=True)
   await expect(card.get_by_role('button',name='连接',exact=True)).to_be_enabled()
   await card.get_by_role('button',name='连接',exact=True).click()
   await expect(card.get_by_role('button',name='断开',exact=True)).to_be_visible()
   await page.wait_for_function('window.sent.filter(b=>b[6]===3&&b[7]===235).length>=21',timeout=30000)
   await expect(page.get_by_role('status',name='硬件状态',exact=True)).to_contain_text('01')
   await expect(page.locator('.guitar-line')).to_have_css('--sync','1')
   await card.get_by_role('button',name='关闭连接设置',exact=True).click()
   # Normal switches ACK 0xEB and supply bilingual names via 0xEC.
   await expect(page.locator('.fx-preview-name')).to_have_text('音色1')
   before=await page.evaluate('window.sent.length')
   pedal=page.locator('.pdl-preview .pdl-unit').filter(has=page.get_by_text('E',exact=True))
   await pedal.get_by_role('button').click()
   await expect(page.locator('.fx-preview-name')).to_have_text('音色2')
   await expect(page.get_by_role('status',name='硬件状态',exact=True)).to_contain_text('02 · 音色2')
   await page.wait_for_function('(n)=>window.sent.slice(n).filter(b=>b[6]===3&&b[7]===0x23).length===5',arg=before)
   frames=await page.evaluate('(n)=>window.sent.slice(n)',before)
   assert any(b[6]==3 and b[7]==235 and b[12]==2 for b in frames),frames
   assert sum(b[6]==3 and b[7]==235 for b in frames)==1,frames
   assert not any((b[6]==3 and b[7] in [0x71,0x77,0x73,0x79,0x7B,0xEE]) or (b[6]==18 and b[7]==0x55) for b in frames),frames
   assert sum(b[6]==3 and b[7]==0x23 for b in frames)==5,frames
   await page.locator('.fx-preview:not(.pdl-preview)').get_by_role('button',name='展开',exact=True).click()
   editor=page.get_by_role('dialog',name='效果器',exact=True)
   await expect(editor).to_be_visible()
   switch=editor.get_by_role('switch',name='槽位 0 开关',exact=True)
   await expect(switch).to_have_attribute('aria-checked','false')
   start=await page.evaluate('window.sent.length')
   await switch.click()
   await expect(switch).to_have_attribute('aria-checked','true')
   await page.wait_for_function('(n)=>window.sent.slice(n).filter(b=>b[6]===18&&b[7]===32).length===3',arg=start)
   writes=await page.evaluate('(n)=>window.sent.slice(n)',start)
   assert [(b[6],b[7]) for b in writes]==[(18,32)]+[(3,34)]*5+[(18,32)]*2,writes
   assert writes[1][13]==20,writes
   await editor.get_by_role('button',name='收回效果器',exact=True).click()
   print('PASS pedal switch sends one EB, no unrelated GETs, and real slot bypass keeps its eight-frame transaction')
   frames=await page.evaluate('window.sent')
   assert all(b[3]==11 for b in frames), 'all host requests must use TEST_PC 0B'
   assert not any(b[6]==5 and b[7]==9 for b in frames), 'no scheduled USB probe'
   print('PASS all host requests use TEST_PC 0B and no OP05/CMD09 probe')
   # Exact captured bytes, target APP_ID=1, fragmented through the native serial push.
   await page.evaluate('''()=>{const hex='5A 5A 70 02 01 00 03 92 0F 02 00 58 54 00 5A 5A 83 02 01 00 03 95 1B 01 00 F3 FF 5A 5A 89 02 01 00 03 9E ED 01 00 07 01 5A 5A F8 02 01 00 03 98 EE 01 00 07 01 5A 5A 5D 02 01 00 03 9B EF 01 00 00 00';window.injectRaw(hex.split(' ').map(h=>parseInt(h,16)));}''')
   status=page.get_by_role('status',name='硬件状态',exact=True)
   await expect(status).to_contain_text('BPM 84');await expect(status).to_contain_text('移调 -1')
   await expect(status).to_contain_text('左手 1 / 右手 0')
   await expect(page.get_by_role('button',name='演奏模式：半自动，点击切换',exact=True)).to_be_visible()
   hardware_start=await page.evaluate('window.sent.length')
   await page.evaluate('''()=>{window.burstBatch=true;window.notify(3,236,[7]);let p=new Array(69).fill(0);p[0]=12;p[1]=44;p.splice(5,12,...new TextEncoder().encode('尤克里里'));p.splice(37,7,...new TextEncoder().encode('Ukulele'));window.notify(3,236,p);}''')
   await expect(status).to_contain_text('12 · 尤克里里')
   await page.evaluate('window.burstBatch=false')
   await expect(page.locator('.fx-preview-name')).to_have_text('尤克里里')
   await page.wait_for_function('(n)=>window.sent.slice(n).filter(b=>b[6]===3&&b[7]===0x23).length===5',arg=hardware_start)
   hardware_frames=await page.evaluate('(n)=>window.sent.slice(n)',hardware_start)
   assert not any(b[6]==3 and b[7] in [0xEB,0xEE,0x71,0x73,0x77,0x79,0x7B] for b in hardware_frames),hardware_frames
   assert sum(b[6]==3 and b[7]==0x21 for b in hardware_frames)==1,hardware_frames
   print('PASS rapid hardware tone reports coalesce into one targeted refresh, with no switch/name/ACC/gain/mute queries')
   await page.evaluate('window.notify(3,0x83,[0,1]);')
   await expect(page.get_by_role('button',name='一键和弦模式：高级，点击切换',exact=True)).to_be_visible()
   await page.screenshot(path=str(ROOT/'hardware-zh.png'))
   await page.get_by_role('button',name='English',exact=True).click()
   english=page.get_by_role('status',name='Hardware status',exact=True)
   await expect(english).to_contain_text('12 · Ukulele');await expect(english).to_contain_text('Transpose -1')
   await expect(page.locator('.fx-preview-name')).to_have_text('Ukulele')
   await page.screenshot(path=str(ROOT/'hardware-en.png'))
   await page.get_by_role('button',name='Connect',exact=True).click()
   en_card=page.get_by_role('dialog',name='Connection Settings',exact=True)
   await en_card.get_by_role('button',name='Disconnect',exact=True).click()
   await expect(page.get_by_role('status',name='Hardware status',exact=True)).not_to_be_visible()
   assert not errors,errors
   print('PASS native fragmented captured frames, immediate bilingual tone, 84 BPM, -1 transpose, semi-auto, left/right and chord modes')
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  await browser.close()
asyncio.run(main())
