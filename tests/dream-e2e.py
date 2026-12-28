"""Dream sound bank update through the real UI with a simulated desktop host.
BUNDLE_DIR=<folder> serves a built offline UI instead of the dev server.
No hardware is claimed: the host answers are what native/Source/DreamHost.cpp returns; the USB bytes are covered by native/tests/dream_rpc_test.cpp.
"""
import asyncio, os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect

HOST = """
window.dream={calls:[],probe:'missing',gmStart:524288,hold:true,sent:0,result:'done',wrote:false,state:'idle'};
const listeners={};
window.__JUCE__={backend:{addEventListener:(n,f)=>{listeners[n]=f;},emitEvent:(n,data)=>{
  const d=window.dream, total=92110848;
  let result=true;
  if(data.name.startsWith('dream'))d.calls.push(data.name);
  if(data.name==='dreamChoose')result={name:'SlapTest.bin',size:total,startWord:524288,endWord:46579712};
  else if(data.name==='dreamProbe')result=d.probe==='missing'?{error:'not_found',detail:''}
    :{ranges:[{name:'Demo',start:262144,end:524288},{name:'GM',start:d.gmStart,end:67108864}]};
  else if(data.name==='dreamStart'){d.state='running';d.sent=0;}
  else if(data.name==='dreamStatus'){
    if(d.state==='running'){d.sent=Math.min(total,d.sent+total/4);if(d.sent>=total*.5&&!d.hold){d.sent=total;d.state=d.result;d.wrote=true;}else if(d.hold)d.sent=Math.min(d.sent,total/2);}
    result={state:d.state,sent:d.sent,total,wrote:d.wrote,code:d.state==='failed'?'usb_read':'',detail:d.state==='failed'?'at 131072':''};
  }
  else if(data.name!=='setBusy')result=[];
  setTimeout(()=>listeners['__juce__complete']?.({promiseId:data.resultId,result}),5);
}}};
"""


async def main():
    out = Path('/tmp/browser/dream')
    out.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)

        async def open_page(native):
            context = await browser.new_context(viewport={'width': 1202, 'height': 1176}, device_scale_factor=1.25)
            bundle = os.environ.get('BUNDLE_DIR')
            if bundle:
                async def serve(route):
                    path = urlparse(route.request.url).path
                    target = Path(bundle) / ('index.html' if path == '/' else path.lstrip('/'))
                    await (route.fulfill(path=str(target)) if target.is_file() else route.abort())
                await context.route('http://localhost:8080/**', serve)
            page = await context.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            if native:
                await page.add_init_script(HOST)
            await page.goto('http://localhost:8080/', wait_until='domcontentloaded')
            await expect(page.get_by_role('slider', name='表情踏板', exact=True)).to_be_visible()
            await page.get_by_role('button', name='连接', exact=True).click()
            await page.get_by_role('button', name='打开音源升级', exact=True).click()
            window = page.get_by_role('dialog', name='Dream 音源升级')
            await expect(window).to_be_visible()
            return page, window, errors

        page, window, errors = await open_page(False)
        await expect(window.get_by_text('只能在 Windows 或 Mac 桌面版里使用')).to_be_visible()
        await expect(window.get_by_role('button', name='开始写入')).to_have_count(0)
        assert not errors, errors
        print('browser: desktop-only notice ok')

        page, window, errors = await open_page(True)
        start = window.get_by_role('button', name='开始写入', exact=True)
        await expect(window.get_by_text('没有找到琴的 USB 设备')).to_be_visible()
        await expect(start).to_be_disabled()
        await window.get_by_role('button', name='选择音色库', exact=True).click()
        await expect(window.get_by_text('0x00080000 – 0x02C6C000')).to_be_visible()
        await expect(start).to_be_disabled()
        await page.evaluate("window.dream.probe='found';window.dream.gmStart=524289")
        await window.get_by_role('button', name='重新检测', exact=True).click()
        await expect(window.get_by_text('文件起始地址与琴内任何分区起点都不一致')).to_be_visible()
        await expect(start).to_be_disabled()
        await page.evaluate('window.dream.gmStart=524288')
        await window.get_by_role('button', name='重新检测', exact=True).click()
        await expect(window.get_by_text('目标分区')).to_be_visible()
        await expect(start).to_be_enabled()
        await window.screenshot(path=str(out / 'ready.png'))
        probes = await page.evaluate("window.dream.calls.filter(c => c === 'dreamProbe').length")
        await window.get_by_role('button', name='更换音色库', exact=True).click()
        await expect(start).to_be_enabled()
        calls = await page.evaluate('window.dream.calls')
        assert calls[-1] == 'dreamChoose' and calls.count('dreamProbe') == probes, calls
        print('choosing a file does not reopen the instrument ok')
        assert 'dreamStart' not in await page.evaluate('window.dream.calls')
        print('file + device checks gate the start button ok')

        await start.click()
        await expect(window.get_by_role('progressbar', name='音色库写入进度')).to_have_attribute('aria-valuenow', '50')
        await page.keyboard.press('Escape')
        await page.mouse.click(10, 600)
        await expect(window).to_be_visible()
        await expect(window.get_by_role('button')).to_have_count(0)
        await window.screenshot(path=str(out / 'writing.png'))
        print('locked while writing ok')
        await page.evaluate('window.dream.hold=false')
        await expect(window.get_by_text('音色库写入完成。')).to_be_visible()
        await expect(window.get_by_text('请关闭琴的电源再重新打开')).to_be_visible()
        await window.screenshot(path=str(out / 'done.png'))
        print('finished, power-cycle prompt ok')

        await window.get_by_role('button', name='关闭窗口', exact=True).click()
        await page.evaluate("window.dream.result='failed';window.dream.state='idle'")
        await page.get_by_role('button', name='English', exact=True).click()
        await page.get_by_role('button', name='Connect', exact=True).click()
        await page.get_by_role('button', name='Open sound bank update', exact=True).click()
        window = page.get_by_role('dialog', name='Dream sound bank update')
        await window.get_by_role('button', name='Start writing', exact=True).click()
        await expect(window.get_by_text('The guitar did not answer in time')).to_be_visible()
        await expect(window.get_by_text('partly rewritten')).to_be_visible()
        await window.screenshot(path=str(out / 'failed-en.png'))
        assert not errors, errors
        print('English + partial-write failure ok')
        await browser.close()


asyncio.run(main())
