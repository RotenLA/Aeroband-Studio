"""Exercise the shipped JUCE bridge path with fragmented pushed serial frames and real UI edits.
No hardware is claimed: the native host and guitar are simulated, not the React modules.
"""
import argparse
import asyncio
import importlib.util
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright

spec = importlib.util.spec_from_file_location('live_fixture', Path(__file__).with_name('live-sync-e2e.py'))
if spec is None or spec.loader is None:
    raise RuntimeError('Missing serial fixture')
# Load MOCK without executing the original test's main.
source = Path(__file__).with_name('live-sync-e2e.py').read_text()
namespace = {}
exec(source.split('async def main():')[0], namespace)
MOCK = namespace['MOCK'].replace('let stream, slot=1, mode=0;', 'const rx=[]; let stream, slot=1, mode=0;')
MOCK = MOCK.replace('start:c=>stream=c', 'start:c=>stream={enqueue:b=>rx.push(...b)}')
MOCK = MOCK.replace("Object.defineProperty(navigator,'serial'", "const listeners=new Map(); const writer=port.writable.getWriter(); let session=null, pump=null;\n// The host pushes bytes from its own reader thread; dropSerial imitates the host reporting a lost port.\nwindow.dropSerial=reason=>listeners.get('serialClosed')?.({id:session,reason});window.staleSerial=bytes=>listeners.get('serialData')?.({id:-1,bytes});\nwindow.__JUCE__={backend:{addEventListener:(name,fn)=>listeners.set(name,fn),emitEvent:async(name,data)=>{\nlet result=true;\nif(data.name==='serialList')result=[{path:'SIM-GUITAR',name:'Simulated guitar'}];\nelse if(data.name==='serialOpen'){session=data.params[2];pump??=setInterval(()=>{if(session!==null&&rx.length)listeners.get('serialData')?.({id:session,bytes:rx.splice(0,7)});},3);}\nelse if(data.name==='serialClose')session=null;\nelse if(data.name==='serialWrite')await writer.write(new Uint8Array(data.params[0]));\nelse if(data.name==='midiList')result=[];\nlisteners.get('__juce__complete')?.({promiseId:data.resultId,result});}}};\nObject.defineProperty(navigator,'serial'")

async def main(bundle=None):
    out = Path('/tmp/browser/native-live-sync')
    out.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        context = await browser.new_context(viewport={'width':1531,'height':1336})
        if bundle:
            async def serve(route):
                pathname = urlparse(route.request.url).path
                target = bundle / ('index.html' if pathname == '/' else pathname.lstrip('/'))
                if target.is_file():
                    await route.fulfill(path=str(target))
                else:
                    await route.abort()
            await context.route('http://localhost:8080/**', serve)
        page = await context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        await page.add_init_script(MOCK)
        await page.goto('http://localhost:8080/', wait_until='networkidle')
        await page.get_by_role('button',name='连接',exact=True).first.click()
        await page.get_by_role('dialog',name='连接设置').get_by_role('button',name='连接',exact=True).click()
        await page.wait_for_function('window.sent.filter(b=>b[6]===3&&b[7]===235).length>=21', timeout=30000)
        await page.wait_for_timeout(1500)
        await page.get_by_role('button',name='关闭连接设置').click()
        # Exercise the original documented notifications; no speculative SET/GET-as-event fallback.
        for language in ['中文','English','中文']:
            await page.get_by_role('button',name=language,exact=True).click()
            await page.wait_for_timeout(1000)
            for bpm,capo,mode,drum in [(96,254,1,1),(105,3,2,0),(222,252,0,1)]:
                await page.evaluate('([b,c,m,d])=>{window.notify(3,146,[b,0],64);window.notify(3,149,[c]);window.notify(3,158,[m]);window.notify(18,5,[0,1,d],64);}', [bpm,capo,mode,drum])
                await page.wait_for_timeout(400)
                displays = await page.locator('.pdl-display').all_text_contents()
                assert any(f'{bpm} BPM' in text for text in displays), displays
                signed = capo if capo<128 else capo-256
                value = f'+{signed}' if signed>0 else str(signed)
                label = 'Transpose' if language=='English' else '移调'
                assert sum(f'{label} {value}' in text for text in displays)==2, displays
                expected = ['Free','Intermediate','Beginner'][mode] if language=='English' else ['自由','进阶','新手'][mode]
                assert await page.locator('.mode-badge').inner_text()==expected
                expected_drum = f'Drum Machine {"ON" if drum else "OFF"}' if language=='English' else f'鼓机 {"开" if drum else "关"}'
                assert any(expected_drum in text for text in displays), displays
            await page.locator('.home-view').screenshot(path=str(out / f'{language}-{"bundle" if bundle else "preview"}.png'))
        # Tone notification and pedal mode changes also share runtime state.
        await page.evaluate('window.notify(3,236,[7,1,2,3,4,...new TextEncoder().encode("音色7"),0]);')
        await page.wait_for_timeout(2000)
        assert await page.locator('.pdl-display').filter(has_text='T 07').count()==1
        assert await page.locator('.fx-preview-name').inner_text()=='音色7'
        c = page.locator('.pdl-unit').filter(has=page.locator('.pdl-display-id',has_text='C')).first
        await c.locator('.pdl-foot').click()
        await page.wait_for_timeout(500)
        assert await page.locator('.mode-badge').inner_text()=='进阶'
        # Keep the log open during a burst, then check the newest values still read back.
        await page.get_by_role('button',name='通讯日志',exact=True).click()
        await page.evaluate('for(let b=171;b<=180;b++){window.notify(3,146,[b,0]);window.notify(3,149,[5]);}')
        await page.wait_for_function('Array.from(document.querySelectorAll(".pdl-display")).some(e=>e.textContent.includes("180 BPM"))', timeout=15000)
        assert await page.locator('.pdl-display').filter(has_text='180 BPM').count()==1
        assert await page.locator('.pdl-display').filter(has_text='移调 +5').count()==2
        await page.get_by_role('button',name='关闭日志',exact=True).click()
        await page.locator('.fx-preview:not(.pdl-preview)').get_by_role('button',name='展开',exact=True).click()
        await page.wait_for_timeout(800)
        async def category(name):
            await page.get_by_role('combobox',name='效果类型',exact=True).click()
            await page.get_by_role('option',name=name).click()
        async def transaction(action):
            before = await page.evaluate('window.sent.length')
            await action()
            await page.wait_for_function('(n)=>window.sent.slice(n).some(b=>b[6]===18&&b[7]===32&&b[13]===0)', arg=before, timeout=10000)
            await page.wait_for_timeout(150)
            frames = await page.evaluate('(n)=>window.sent.slice(n).filter(b=>!(b[5]&128))', before)
            assert [(f[6],f[7]) for f in frames]==[(18,32)]+[(3,34)]*5+[(18,32)]*2, frames
            assert [f[12] for f in frames[1:6]]==[0,1,2,3,4]
            assert all(len(f[12:])==22 for f in frames[1:6])
            return frames
        async def add_amp():
            await category('音箱')
        amp = await transaction(add_amp)
        assert amp[1][13]!=0
        switch = page.locator('.slot-switch').nth(0)
        bypass = await transaction(switch.click)
        assert bypass[1][13]==0
        assert await switch.get_attribute('aria-checked')=='false'
        async def change_model():
            await page.get_by_role('combobox',name='更换模型',exact=True).click()
            print('MODELS',await page.get_by_role('option').all_text_contents())
            await page.get_by_role('option').nth(1).click()
        replaced = await transaction(change_model)
        assert replaced[1][13]==0
        assert await switch.get_attribute('aria-checked')=='false'
        enabled = await transaction(switch.click)
        assert enabled[1][13]!=0
        own = page.get_by_role('button',name='电源 / 旁通',exact=True)
        await transaction(own.click)
        await transaction(own.click)
        async def knob_release():
            knob = page.locator('.modulation-stage .hw-knob-dial').first
            box = await knob.bounding_box()
            assert box
            x,y=box['x']+box['width']/2,box['y']+box['height']/2
            start = await page.evaluate('window.sent.length')
            await page.mouse.move(x,y)
            await page.mouse.down()
            await page.mouse.move(x,y-30,steps=4)
            await page.wait_for_timeout(100)
            assert await page.evaluate('window.sent.length')==start, 'Drag changes display only until release'
            await page.mouse.up()
        await transaction(knob_release)
        async def add_cab():
            await page.locator('.chain-slot').nth(1).click()
            await category('箱体')
        await transaction(add_cab)
        async def reorder():
            data=await page.evaluate_handle('new DataTransfer()')
            await page.locator('.chain-slot').nth(0).dispatch_event('dragstart',{'dataTransfer':data})
            await page.locator('.chain-cell').nth(1).dispatch_event('dragover',{'dataTransfer':data})
            await page.locator('.chain-cell').nth(1).dispatch_event('drop',{'dataTransfer':data})
        reordered = await transaction(reorder)
        assert reordered[1][13]!=reordered[2][13]
        await page.get_by_role('dialog',name='效果器',exact=True).screenshot(path=str(out / f'chain-{"bundle" if bundle else "preview"}.png'))
        clear = await transaction(page.get_by_role('button',name='清空所有槽位',exact=True).click)
        assert [frame[13] for frame in clear[1:6]]==[0,0,0,0,0]
        print('PASS whole-chain UI: add AMP, bypass, replace while bypassed, enable, own power, knob release, add cabinet, reorder, clear')
        assert not errors, errors
        # Reports flagged as replies (0x80/0xC0), inst-prefixed payloads and a bare tone slot are applied too.
        await page.evaluate('window.notify(3,146,[133,0],128);window.notify(3,149,[0,254],192);window.notify(3,158,[0,2],128);window.notify(3,236,[9],128);window.notify(3,0x77,[1,2,3],0);')
        await page.wait_for_function('Array.from(document.querySelectorAll(".pdl-display")).some(e=>e.textContent.includes("133 BPM"))', timeout=15000)
        await page.wait_for_timeout(400)
        flagged = await page.locator('.pdl-display').all_text_contents()
        assert sum('移调 -2' in t for t in flagged)==2, flagged
        assert await page.locator('.mode-badge').inner_text()=='自动'
        assert await page.locator('.pdl-display').filter(has_text='T 09').count()==1
        await page.get_by_role('button',name='通讯日志',exact=True).click()
        await page.wait_for_function('document.body.innerText.includes("硬件上报（未识别，未应用） OP03 CMD77 Flags00 载荷[01 02 03]")', timeout=5000)
        print('PASS native bridge notifications, fragmented reads, two transpose boards, bilingual and log burst; errors=',errors)
        await browser.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--bundle-dir',type=Path)
    args=parser.parse_args()
    asyncio.run(main(args.bundle_dir.resolve() if args.bundle_dir else None))