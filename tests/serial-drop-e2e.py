"""A lost port reported by the desktop host ends the connection once, with the host's reason, and the next manual connect works.
No hardware is claimed: the native host and guitar are simulated."""
import asyncio,os
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/serial-drop');ROOT.mkdir(parents=True,exist_ok=True)
fixture=Path(__file__).with_name('native-live-sync-e2e.py').read_text().split('async def main(bundle=None):')[0]
namespace={'__file__':str(Path(__file__).with_name('native-live-sync-e2e.py').resolve())};exec(fixture,namespace)
MOCK=namespace['MOCK'].replace('window.sent=[];','window.sent=[]; window.injectRaw=b=>rx.push(...b);')
# The host's diagnostic file is imitated by collecting the lines the page hands over.
assert 'let result=true;' in MOCK
MOCK=MOCK.replace('let result=true;',"let result=true;\nif(data.name==='diagLog')(window.diagLines??=[]).push(data.params[0]);",1)
REASON='串口断开：设备节点已消失（USB 被拔出或设备重新枚举） [node errno=0 - revents=0x19]'
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':1280,'height':1800}); errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR',m.text))
  await page.add_init_script(MOCK)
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
   await page.get_by_role('button',name='连接',exact=True).click()
   card=page.get_by_role('dialog',name='连接设置',exact=True)
   connect=card.get_by_role('button',name='连接',exact=True);drop=card.get_by_role('button',name='断开',exact=True)
   await expect(connect).to_be_enabled();await connect.click()
   await expect(drop).to_be_visible()
   status=page.get_by_role('status',name='硬件状态',exact=True)
   await expect(status).to_contain_text('01')
   print('check 1 ok: connected and synchronised through pushed bytes')
   # Bytes tagged with another connection never reach the protocol engine.
   await page.evaluate('''()=>window.staleSerial('5A 5A 70 02 01 00 03 92 0F 02 00 58 54 00'.split(' ').map(h=>parseInt(h,16)))''')
   await page.evaluate('''()=>window.injectRaw('5A 5A 83 02 01 00 03 95 1B 01 00 F3 FF'.split(' ').map(h=>parseInt(h,16)))''')
   await expect(status).to_contain_text('移调 -1')
   await expect(status).not_to_contain_text('BPM 84')
   print('check 2 ok: live report applied, stale connection bytes ignored')
   await page.evaluate('r=>window.dropSerial(r)',REASON)
   await expect(connect).to_be_visible()
   await page.get_by_role('button',name='通讯日志',exact=True).click()
   await expect(page.get_by_text(REASON,exact=False)).to_have_count(1)
   print('check 3 ok: drop ends the connection and logs the host reason once')
   lines=await page.evaluate('window.diagLines')
   assert lines[0].startswith('env Mozilla'),lines[:2]
   assert lines.count('err '+REASON)==1,[l for l in lines if l.startswith('err')]
   assert not any(l.startswith(('tx ','rx ')) for l in lines),'raw bytes are recorded by the host, not forwarded by the page'
   print('check 3b ok: diagnostic file gets the web engine line and the drop reason once, no raw frames from the page')
   # Opening the log closed the connection card (clicking outside closes it); open it again to reconnect by hand.
   await page.get_by_role('button',name='连接',exact=True).click()
   await connect.click()
   await expect(drop).to_be_visible()
   await page.evaluate('''()=>window.injectRaw('5A 5A 70 02 01 00 03 92 0F 02 00 58 54 00'.split(' ').map(h=>parseInt(h,16)))''')
   await expect(page.get_by_role('status',name='硬件状态',exact=True)).to_contain_text('BPM 84')
   print('check 4 ok: manual reconnect receives pushed bytes again')
   await page.screenshot(path=str(ROOT/'reconnected.png'))
   assert not errors,errors
   print('PASS serial drop')
  except Exception:
   print(page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  await browser.close()
asyncio.run(main())
