import asyncio,os
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/pedal163');ROOT.mkdir(parents=True,exist_ok=True)
fixture=Path(__file__).with_name('native-live-sync-e2e.py').read_text().split('async def main(bundle=None):')[0]
namespace={'__file__':str(Path(__file__).with_name('native-live-sync-e2e.py').resolve())};exec(fixture,namespace)
(ROOT/'mock.js').write_text(namespace['MOCK'].replace('window.sent=[];', 'window.sent=[]; window.injectRaw=b=>rx.push(...b);'))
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
   await card.get_by_role('button',name='关闭连接设置',exact=True).click()
   # The fixture ACKs 0xEB but deliberately emits no 0xEC report.
   await expect(page.locator('.fx-preview-name')).to_have_text('音色1')
   before=await page.evaluate('window.sent.length')
   pedal=page.locator('.pdl-preview .pdl-unit').filter(has=page.get_by_text('E',exact=True))
   await pedal.get_by_role('button').click()
   await expect(page.locator('.fx-preview-name')).to_have_text('音色2')
   await expect(page.get_by_role('status',name='硬件状态',exact=True)).to_contain_text('02 · 音色2')
   await page.wait_for_function('(n)=>window.sent.slice(n).some(b=>b[6]===3&&b[7]===0x71)',arg=before)
   frames=await page.evaluate('(n)=>window.sent.slice(n)',before)
   assert any(b[6]==3 and b[7]==235 and b[12]==2 for b in frames),frames
   assert any(b[6]==3 and b[7]==238 for b in frames),frames
   assert any(b[6]==18 and b[7]==85 for b in frames),frames
   print('PASS pedal ACK-only tone switch updates names and reads effects without 0xEC')
   frames=await page.evaluate('window.sent')
   assert all(b[3]==11 for b in frames), 'all host requests must use TEST_PC 0B'
   assert not any(b[6]==5 and b[7]==9 for b in frames), 'no scheduled USB probe'
   print('PASS all host requests use TEST_PC 0B and no OP05/CMD09 probe')
   # Exact captured bytes, target APP_ID=1, fragmented through native serialRead.
   await page.evaluate('''()=>{const hex='5A 5A 70 02 01 00 03 92 0F 02 00 58 54 00 5A 5A 83 02 01 00 03 95 1B 01 00 F3 FF 5A 5A 89 02 01 00 03 9E ED 01 00 07 01 5A 5A F8 02 01 00 03 98 EE 01 00 07 01 5A 5A 5D 02 01 00 03 9B EF 01 00 00 00';window.injectRaw(hex.split(' ').map(h=>parseInt(h,16)));}''')
   status=page.get_by_role('status',name='硬件状态',exact=True)
   await expect(status).to_contain_text('BPM 84');await expect(status).to_contain_text('移调 -1')
   await expect(status).to_contain_text('左手 1 / 右手 0')
   await expect(page.get_by_role('button',name='演奏模式：半自动，点击切换',exact=True)).to_be_visible()
   await page.evaluate('''()=>{let p=new Array(69).fill(0);p[0]=12;p[1]=44;p.splice(5,12,...new TextEncoder().encode('尤克里里'));p.splice(37,7,...new TextEncoder().encode('Ukulele'));window.notify(3,236,p);}''')
   await expect(status).to_contain_text('12 · 尤克里里')
   await expect(page.locator('.fx-preview-name')).to_have_text('尤克里里')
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
