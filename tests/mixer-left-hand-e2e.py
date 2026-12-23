"""Guitar mixer and left-hand panel against a simulated guitar (Web Serial mock). No hardware is claimed."""
import asyncio, re, sys
from pathlib import Path
from playwright.async_api import async_playwright, expect
source = Path(__file__).with_name('live-sync-e2e.py').read_text()
ns = {}
exec(source.split('async def main():')[0], ns)
MOCK = ns['MOCK'].replace("let stream, slot=1, mode=0;", "let stream, slot=1, mode=0; const mix={1:80,4:71,6:64,8:0,11:0,13:1}; let lh=[8,50,70];")
MOCK = MOCK.replace("else if(op===3&&[17,177].includes(cmd))r=[0,0];", "else if(op===3&&[17,177].includes(cmd))r=[0,0];\nelse if(op===3&&(cmd===100||cmd===102))r=[0,p[1],mix[p[1]]??0];else if(op===3&&(cmd===99||cmd===101)){mix[p[1]]=p[2];r=[0];}\nelse if(op===14&&cmd===28)r=[1,6,lh[0],0,lh[1],0,lh[2],0];else if(op===14&&cmd===27){lh=p[1]===0?[1,100,100]:[p[2],p[4],p[6]];r=[0];}")
assert 'cmd===100' in MOCK and 'const mix' in MOCK
OUT = Path('/tmp/browser/mixer-left')
SENT = "(op,cmd)=>window.sent.filter(b=>!(b[5]&128)&&b[6]===op&&b[7]===cmd).map(b=>b.slice(12))"
async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page(viewport={'width': 1280, 'height': 1800})
        bundle = Path(sys.argv[1]) if len(sys.argv) > 1 else None
        if bundle:
            async def serve(route):
                from urllib.parse import urlparse
                pathname = urlparse(route.request.url).path
                target = bundle / ('index.html' if pathname == '/' else pathname.lstrip('/'))
                if target.is_file(): await route.fulfill(path=str(target))
                else: await route.abort()
            await page.route('http://localhost:8080/**', serve)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        await page.add_init_script(MOCK)
        try:
            await page.goto('http://localhost:8080/')
            await page.get_by_role('button', name='连接', exact=True).first.click()
            await page.get_by_role('dialog', name='连接设置').get_by_role('button', name='连接', exact=True).click()
            await page.wait_for_function('window.sent.filter(b=>b[6]===3&&b[7]===235).length>=21', timeout=40000)
            badge = page.locator('.mode-badge')
            await expect(badge).to_have_text('自由')
            # Mixer is read once after the connect sync: performance + drums only in free mode.
            await page.wait_for_function(f"({SENT})(3,102).length>=2", timeout=15000)
            reads = await page.evaluate(f"({SENT})(3,100)")
            assert reads == [[0, 1], [0, 4]], reads
            await page.get_by_role('button', name='关闭连接设置').click()
            await page.get_by_role('button', name='声部音量', exact=True).dispatch_event('click')
            panel = page.get_by_role('dialog', name='声部音量')
            await expect(panel.get_by_role('slider')).to_have_count(3)
            for name, value in [('演奏', '80'), ('贝斯', '127'), ('鼓', '71')]:
                await expect(panel.get_by_role('slider', name=name, exact=True)).to_have_value(value)
            await panel.screenshot(path=str(OUT / 'mixer-free.png'))
            await panel.get_by_role('slider', name='演奏', exact=True).press('ArrowRight')
            await page.wait_for_function(f"({SENT})(3,104).length>=1")
            assert await page.evaluate(f"({SENT})(3,99)") == [[0, 1, 81]]
            assert await page.evaluate(f"({SENT})(3,104)") == [[0, 1]]
            await panel.get_by_role('button', name='鼓 静音', exact=True).click()
            await page.wait_for_function(f"({SENT})(3,104).length>=2")
            assert await page.evaluate(f"({SENT})(3,101)") == [[0, 11, 1]]
            await expect(panel.get_by_role('slider', name='鼓', exact=True)).to_be_disabled()
            print('check 1 ok: free mode mixer reads, volume and mute go to the guitar mixer with refresh')
            # Left-hand panel (reachable in free mode; the one-touch drawer covers the neck otherwise): read on open, write on release, restore defaults re-reads.
            await page.get_by_role('button', name='指板调整', exact=True).click()
            neck = page.get_by_role('dialog', name='指板调整')
            for name, value in [('回音响度', '8'), ('击弦灵敏度', '50'), ('勾弦灵敏度', '70')]:
                await expect(neck.get_by_role('slider', name=name, exact=True)).to_have_value(value)
            await neck.get_by_role('slider', name='击弦灵敏度', exact=True).press('ArrowRight')
            await page.wait_for_function(f"({SENT})(14,27).length>=1")
            assert await page.evaluate(f"({SENT})(14,27)") == [[1, 6, 8, 0, 51, 0, 70, 0]]
            await neck.screenshot(path=str(OUT / 'left-hand.png'))
            await neck.get_by_role('button', name='恢复固件默认', exact=True).click()
            await expect(neck.get_by_role('slider', name='击弦灵敏度', exact=True)).to_have_value('100')
            await expect(neck.get_by_role('slider', name='回音响度', exact=True)).to_have_value('1')
            assert (await page.evaluate(f"({SENT})(14,27)"))[-1] == [1, 0]
            print('check 2 ok: left-hand values read, written 1:1 and restored')
            # Beginner mode: part 1, part 2, bass, drums; the mixer is read again for the new mode.
            await page.evaluate('window.notify(3,158,[2])')
            await page.get_by_role('button', name='声部音量', exact=True).dispatch_event('click')
            await expect(badge).to_have_text('新手')
            await expect(panel.get_by_role('slider')).to_have_count(4)
            await expect(panel.get_by_role('slider', name='声部2', exact=True)).to_have_value('64')
            await expect(panel.get_by_role('button', name='声部2 静音', exact=True)).to_have_attribute('aria-pressed', 'true')
            await expect(panel.get_by_role('slider', name='声部1', exact=True)).to_have_value('81')
            await panel.screenshot(path=str(OUT / 'mixer-beginner.png'))
            await panel.get_by_role('button', name='声部2 静音', exact=True).click()
            await page.wait_for_function(f"({SENT})(3,104).length>=3")
            assert (await page.evaluate(f"({SENT})(3,101)"))[-1] == [0, 13, 0]
            assert (await page.evaluate(f"({SENT})(3,104)"))[-1] == [0, 0]
            print('check 3 ok: beginner mode shows part 1 / part 2 / bass / drums')
            await page.get_by_role('button', name='English', exact=True).click()
            await expect(badge).to_have_text('Beginner')
            await expect(page.locator('.hp-expression').get_by_role('slider', name='Part 2', exact=True)).to_be_visible()
            await page.locator('.home-view').screenshot(path=str(OUT / 'home-en.png'))
            await page.get_by_role('button', name='中文', exact=True).click()
            await expect(badge).to_have_text('新手')
            await page.locator('.home-view').screenshot(path=str(OUT / 'home-zh.png'))
            assert not errors, errors
            print('check 4 ok: mode names in both languages, no page errors')
        except Exception:
            print('URL', page.url); print(await page.locator('body').aria_snapshot()); print('ERRORS', errors)
            await page.screenshot(path=str(OUT / 'failure.png')); raise
        finally:
            await browser.close()
asyncio.run(main())
