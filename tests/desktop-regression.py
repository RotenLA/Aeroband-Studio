"""Check the compressed desktop UI at the published origin, without changing the live site.

python3 tests/desktop-regression.py --bundle-dir /path/to/dist-electron
"""
import argparse
import asyncio
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright

URL = 'https://xmos-param.lovable.app/'

async def main(bundle):
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        for width, height in [(1211, 1154), (1280, 800), (1920, 1080), (2560, 1600)]:
            context = await browser.new_context(viewport={'width': width, 'height': height}, device_scale_factor=1.25)
            # Serve the release bundle at the same HTTPS origin as the real published site.
            async def serve(route):
                pathname = urlparse(route.request.url).path
                target = bundle / ('index.html' if pathname == '/' else pathname.lstrip('/'))
                if target.is_file():
                    await route.fulfill(path=str(target))
                else:
                    await route.continue_()
            await context.route('https://xmos-param.lovable.app/**', serve)
            page = await context.new_page()
            await page.add_init_script("""window.midiRequests = 0;
              navigator.requestMIDIAccess = async () => {
                window.midiRequests++;
                return { inputs: new Map([['test-port', {id:'test-port', name:'Test pedal', onmidimessage:null}]]), onstatechange:null };
              };""")
            await page.goto(URL, wait_until='networkidle')
            await page.get_by_role('button', name='连接', exact=True).first.click()
            await page.get_by_role('dialog', name='连接设置').wait_for()
            assert await page.evaluate('window.midiRequests') == 1, 'Opening connection settings automatically scans MIDI once'
            await page.get_by_role('button', name='扫描 MIDI 设备').click()
            await page.get_by_role('combobox', name='MIDI 输入口').click()
            await page.get_by_role('option', name='Test pedal', exact=True).click()
            assert await page.evaluate('window.midiRequests') == 1, 'Manual refresh reuses already granted MIDI access'
            assert await page.get_by_text('正在接收踏板信号', exact=True).is_visible()
            await page.get_by_role('button', name='关闭连接设置').click()
            for index, name in [(0, '效果器'), (1, '踏板')]:
                card = page.locator('[data-expand-from]').nth(index)
                source = await card.bounding_box()
                await page.evaluate("""() => { window.samples = []; window.capture = true;
                  function tick() {
                    const el = document.querySelector('.fx-window');
                    if (el) { const r = el.getBoundingClientRect(); window.samples.push({x:r.x,y:r.y,w:r.width,h:r.height}); }
                    if (window.capture) requestAnimationFrame(tick);
                  } requestAnimationFrame(tick); }""")
                await card.get_by_role('button', name='展开', exact=True).click()
                await page.wait_for_timeout(800)
                await page.evaluate('window.capture = false')
                samples = await page.evaluate('window.samples')
                final = await page.get_by_role('dialog', name=name, exact=True).bounding_box()
                assert source and final and samples, 'Window must render'
                assert abs(final['x'] + final['width']/2 - width/2) < 1, 'Expanded window must stay centred'
                assert final['x'] >= 0 and final['x'] + final['width'] <= width + 1
                assert final['y'] >= 0 and final['y'] + final['height'] <= height + 1
                start = (source['x'] + source['width']/2, source['y'] + source['height']/2)
                end = (final['x'] + final['width']/2, final['y'] + final['height']/2)
                dx, dy = end[0]-start[0], end[1]-start[1]
                length = max(1, (dx*dx+dy*dy)**0.5)
                for sample in samples:
                    cx, cy = sample['x']+sample['w']/2, sample['y']+sample['h']/2
                    assert abs((cx-start[0])*dy - (cy-start[1])*dx)/length < 3, 'Expansion must follow a straight centre-to-centre path'
                for sample in samples[-8:]:
                    assert abs(sample['x']-final['x']) < 1, 'Animation teardown must not jump left'
                out = Path('/tmp/browser/aeroband-121')
                out.mkdir(parents=True, exist_ok=True)
                await page.screenshot(path=str(out / f'{width}-{name}.png'))
                await page.evaluate('window.samples = []; window.capture = true')
                await page.evaluate("""() => { function tick() {
                  const el = document.querySelector('.fx-window');
                  if (el) { const r = el.getBoundingClientRect(); window.samples.push({x:r.x,y:r.y,w:r.width,h:r.height}); }
                  if (window.capture) requestAnimationFrame(tick);
                } requestAnimationFrame(tick); }""")
                await page.get_by_role('button', name='收回'+name).click()
                await page.get_by_role('dialog', name=name, exact=True).wait_for(state='detached')
                await page.evaluate('window.capture = false')
                closing = await page.evaluate('window.samples')
                assert closing, 'Collapse must render before removal'
                for sample in closing:
                    cx, cy = sample['x']+sample['w']/2, sample['y']+sample['h']/2
                    assert abs((cx-start[0])*dy - (cy-start[1])*dx)/length < 3, 'Collapse must not jump off its centre-to-centre path'
                assert await card.is_visible(), 'Collapsed card must return'
                print(json.dumps({'viewport':[width,height], 'window':name, 'box':final, 'frames':len(samples)}, ensure_ascii=False))
            await context.close()
        await browser.close()

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--bundle-dir', type=Path, required=True)
    args = parser.parse_args()
    asyncio.run(main(args.bundle_dir.resolve()))