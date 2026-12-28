"""Firmware upgrade through the real UI with a simulated guitar (web serial, or the JUCE bridge with NATIVE=1).
BUNDLE_DIR=<folder> serves a built offline UI instead of the dev server. PKG=<file> uses a real package; otherwise a small one in the same layout is generated.
No hardware is claimed: the guitar replies are modelled on a captured upgrade.
"""
import ast, asyncio, os, re, struct, zlib
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect

root = Path(__file__).resolve().parent.parent
ns = {}
exec((root / 'tests/live-sync-e2e.py').read_text().split('\nasync def main():')[0], ns)
MOCK = ns['MOCK'].replace('inputs:new Map(),onstatechange:null', 'inputs:new Map(),outputs:new Map(),onstatechange:null')
MOCK = MOCK.replace('let stream, slot=1, mode=0;', '''let stream, slot=1, mode=0;
window.ota=[];window.otaDelay=1;window.busy=[];
const otaReply=(cmd,idx,p,flags=128)=>{const b=Array.from(frame(15,cmd,idx,p,flags));b[4]=7;b[2]=crc(b.slice(3,12));stream.enqueue(new Uint8Array(b));};''')
# A reopened port has fresh streams, as real Web Serial does.
MOCK = MOCK.replace('open:async()=>{},', '''open:async function(){if(!this.used){this.used=true;return;}
this.readable=new ReadableStream({start:c=>stream=c});this.writable=new WritableStream({write:this.sink});},''')
MOCK = MOCK.replace('writable:new WritableStream({write:b=>{', 'get sink(){return this.onWrite},set sink(v){},writable:new WritableStream({write:window.onWrite=b=>{').replace('get sink(){return this.onWrite},set sink(v){},', 'sink:b=>window.onWrite(b),')
MOCK = MOCK.replace('if(cmd===235)', '''if(op===15){window.ota.push(cmd);
if(cmd===6){setTimeout(()=>otaReply(9,1,[2,40,0,0,0,0],0),window.otaUnpack??300);window.otaFinish=()=>otaReply(9,2,[2,100,1,0,0,0],0);return;}
if(cmd===5)return;
setTimeout(()=>{if(cmd===0)otaReply(0,idx,[255,255,255,255,240,11,1,0]);else{if(cmd===1)otaReply(2,24,[],0);otaReply(cmd,idx,[0]);}},cmd===3?window.otaDelay:1);return;}
if(cmd===235)''')
if os.environ.get('NATIVE'):
    MOCK = MOCK.replace('let stream, slot=1, mode=0;', 'const rx=[]; let stream, slot=1, mode=0;').replace('start:c=>stream=c', 'start:c=>stream={enqueue:b=>rx.push(...b)}')
    tree = ast.parse((root / 'tests/native-live-sync-e2e.py').read_text())
    bridge = next(ast.literal_eval(n.value.args[1]) for n in tree.body if isinstance(n, ast.Assign) and isinstance(n.value, ast.Call) and len(n.value.args) == 2 and isinstance(n.value.args[0], ast.Constant) and n.value.args[0].value == "Object.defineProperty(navigator,'serial'")
    bridge = bridge.replace("let result=true;", "let result=true;if(data.name==='setBusy')window.busy.push(data.params[0]);")
    bridge = bridge.replace("else if(data.name==='midiList')result=[];", "else if(['midiList','midiOutList','discsRead','favoritesRead','sceneRead'].includes(data.name))result=[];")
    # The real host pushes large chunks; 7-byte fragments would take minutes for thousands of packets.
    bridge = bridge.replace('rx.splice(0,7)', 'rx.splice(0,512)')
    MOCK = MOCK.replace("Object.defineProperty(navigator,'serial'", bridge)


def package():
    sizes = [200000, 40000]
    table = 48 * len(sizes)
    total = 20 + table + sum(sizes)
    head = b'PKGF' + struct.pack('<HHIII', 1, len(sizes), table, total, 0)
    offset, entries, body = 20 + table, b'', b''
    for i, size in enumerate(sizes):
        data = bytes((n * 7 + i) & 255 for n in range(size))
        entries += f'part-{i}'.encode().ljust(32, b'\0') + struct.pack('<IIII', i + 2, offset, size, zlib.crc32(data))
        body += data
        offset += size
    return head + entries + body


async def main():
    out = Path('/tmp/browser/firmware')
    out.mkdir(parents=True, exist_ok=True)
    chosen = os.environ.get('PKG')
    if not chosen:
        chosen = out / 'sample.pkg'
        chosen.write_bytes(package())
    bad = out / 'broken.pkg'
    bad.write_bytes(package()[:-1])
    packets = -(-Path(chosen).stat().st_size // 3056)
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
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
        await page.add_init_script(MOCK)
        await page.goto('http://localhost:8080/', wait_until='domcontentloaded')
        await expect(page.get_by_role('slider', name='表情踏板', exact=True)).to_be_visible()
        await page.get_by_role('button', name='连接', exact=True).click()
        if os.environ.get('NATIVE'):
            await page.get_by_role('button', name='扫描串口', exact=True).click()
        await page.get_by_role('dialog', name='连接设置', exact=True).get_by_role('button', name='连接', exact=True).click()
        await expect(page.get_by_role('button', name='创作', exact=True)).to_be_enabled()
        await page.get_by_role('button', name='打开固件升级', exact=True).click()
        dialog = page.get_by_role('dialog', name='固件升级', exact=True)
        await expect(dialog).to_be_in_viewport(ratio=1)
        await expect(page.get_by_role('dialog', name='连接设置', exact=True)).to_have_count(0)

        await dialog.locator('input[type=file]').set_input_files(str(bad))
        await expect(dialog.get_by_role('alert')).to_contain_text('不完整')
        await expect(dialog.get_by_role('button', name='开始升级', exact=True)).to_be_disabled()

        await dialog.locator('input[type=file]').set_input_files(str(chosen))
        start = dialog.get_by_role('button', name='开始升级', exact=True)
        await expect(start).to_be_enabled()
        await page.screenshot(path=str(out / '1-select.png'))
        await page.evaluate('window.otaDelay=40;window.otaUnpack=1500;window.sentBefore=window.sent.length')
        await start.click()
        await expect(dialog.get_by_role('progressbar', name='传输固件')).to_be_visible()
        await expect(dialog).to_contain_text(re.compile(rf'\b\d+ / {packets} 个数据包'))
        # Locked: Esc, outside clicks and the close button cannot dismiss it.
        await page.keyboard.press('Escape')
        await page.mouse.click(5, 600)
        await expect(dialog).to_be_visible()
        await expect(dialog.get_by_role('button', name='关闭固件升级')).to_have_count(0)
        await page.screenshot(path=str(out / '2-transfer.png'))
        await page.evaluate('window.otaDelay=0')
        await expect(dialog.get_by_role('progressbar', name='琴端解包')).to_be_visible(timeout=120000)
        await expect(dialog.get_by_role('button', name='取消传输')).to_have_count(0)
        await page.screenshot(path=str(out / '3-unpack.png'))
        await expect(dialog.get_by_role('progressbar', name='琴端写入')).to_have_attribute('aria-valuenow', '40')
        await page.screenshot(path=str(out / '4-install.png'))
        await page.evaluate('window.otaFinish()')
        await expect(dialog).to_contain_text('升级成功，琴正在重启。')
        await page.screenshot(path=str(out / '5-done.png'))

        # Checked in the page: thousands of 3 KB frames are too large to copy out.
        assert await page.evaluate('window.sent.slice(window.sentBefore).every(f=>f[6]===15)'), 'no other serial command during the upgrade'
        ota = await page.evaluate('window.ota')
        assert ota == [0, 1] + [3] * packets + [4, 6], (len(ota), ota[:5], ota[-5:])
        if os.environ.get('NATIVE'):
            assert await page.evaluate('window.busy') == [True, False]
        await dialog.get_by_role('button', name='重新连接', exact=True).click()
        await expect(dialog).to_have_count(0)
        await expect(page.get_by_role('button', name='创作', exact=True)).to_be_enabled(timeout=30000)

        # Cancel during transfer, in English.
        await page.get_by_role('button', name='English', exact=True).click()
        await page.get_by_role('button', name='Connect', exact=True).click()
        await page.get_by_role('button', name='Open firmware update', exact=True).click()
        dialog = page.get_by_role('dialog', name='Firmware update', exact=True)
        await dialog.locator('input[type=file]').set_input_files(str(chosen))
        await page.evaluate('window.ota=[];window.otaDelay=60')
        await dialog.get_by_role('button', name='Start update', exact=True).click()
        await expect(dialog).to_contain_text('packets')
        await dialog.get_by_role('button', name='Cancel transfer', exact=True).click()
        await expect(dialog).to_contain_text('Transfer cancelled. The guitar had not started flashing.')
        assert (await page.evaluate('window.ota'))[-1] == 5
        assert not re.search(r'[\u4e00-\u9fff]', await dialog.inner_text()), await dialog.inner_text()
        await page.screenshot(path=str(out / '6-cancel-en.png'))
        await dialog.get_by_role('button', name='Close firmware update').click()
        await expect(dialog).to_have_count(0)
        assert not errors, errors
        print('PASS', 'native' if os.environ.get('NATIVE') else 'web', packets, 'packets')
        await browser.close()


asyncio.run(main())
