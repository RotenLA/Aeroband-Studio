"""Creation window in the running app, against a mocked guitar (serial) and a mocked MIDI output."""
import asyncio, os, re
from pathlib import Path
from playwright.async_api import async_playwright, expect

SHOTS = Path(os.environ.get("CREATION_SHOTS", "/tmp/browser/creation/shots")); SHOTS.mkdir(parents=True, exist_ok=True)
URL = os.environ.get("CREATION_URL", "http://localhost:8080/")
expect.set_options(timeout=15_000)
MOCK = r'''(() => {
let stream, mode=0, bpm=120; window.sent=[]; window.__midi=[];
const crc=a=>{let c=0;for(let b of a){c^=b;for(let i=0;i<8;i++)c=((c<<1)^((c&128)?7:0))&255;}return c;};
const frame=(op,cmd,idx,p,flags=128)=>{let b=[90,90,0,2,11,flags,op,cmd,idx,p.length&255,p.length>>8,crc(p),...p];b[2]=crc(b.slice(3,12));return new Uint8Array(b);};
window.notify=(op,cmd,p,flags=0)=>{stream.enqueue(frame(op,cmd,99,p,flags));};
const open=()=>new ReadableStream({start:c=>stream=c});
const port={getInfo:()=>({usbVendorId:1,usbProductId:2}),open:async()=>{port.readable=open();},close:async()=>{},readable:null,writable:new WritableStream({write:b=>{
window.sent.push(Array.from(b));if(b[5]&128)return;
const op=b[6],cmd=b[7],idx=b[8],p=Array.from(b.slice(12));let r=[0];
if(cmd===238)r=[0,...new TextEncoder().encode('Tone'),0];
else if(op===18&&cmd===85)r=[0,...new TextEncoder().encode('Tone'),0];
else if(op===3&&cmd===145)r=[bpm];else if(op===3&&cmd===148)r=[0];else if(op===3&&cmd===157)r=[mode];
else if(op===3&&cmd===156){mode=p[0];r=[0];}
else if(op===3&&[17,177].includes(cmd))r=[0,0];
else if(op===3&&cmd===33)r=[0,71,65,48,48,48];
else if(op===3&&[170,172].includes(cmd))r=[0,p[1],1];
else if(op===3&&[174,201,223].includes(cmd))r=[0,1];
setTimeout(()=>stream.enqueue(frame(op,cmd,idx,r)),1);
}})};
Object.defineProperty(navigator,'serial',{value:{requestPort:async()=>port,getPorts:async()=>[port]}});
const out={id:'o1',name:'Test Synth',open:async()=>{},close:async()=>{},clear(){},send(d){window.__midi.push([...d])}};
navigator.requestMIDIAccess=async()=>({outputs:new Map([['o1',out]]),inputs:new Map(),onstatechange:null});
})();'''

# Frames: op at byte 6, cmd at byte 7, payload from byte 12.
SETS = "(cmd) => window.sent.filter(f => f[6] === 3 && f[7] === cmd).map(f => f.slice(12))"
TOOLTIP = "请先连接串口"

async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        page = await (await browser.new_context(viewport={"width": 1500, "height": 1300})).new_page()
        await page.add_init_script(MOCK)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        try:
            await page.goto(URL, wait_until="domcontentloaded")
            create = page.get_by_role("button", name="创作", exact=True)
            await expect(create).to_be_disabled()
            await expect(page.locator(".pdl-preview .fx-open")).to_be_disabled()
            await expect(page.locator(".fx-preview:not(.pdl-preview) .fx-open")).to_be_disabled()
            await page.get_by_role("button", name="琴弦调整", exact=True).click(force=True)
            await expect(page.get_by_text(TOOLTIP, exact=True)).to_be_visible()
            await expect(page.locator(".hp-curve")).to_have_count(0)
            print("check 1 ok: offline, nothing serial-related opens")

            await page.get_by_role("button", name="连接", exact=True).click()
            dialog = page.get_by_role("dialog", name="连接设置")
            await dialog.get_by_role("button", name="连接", exact=True).click()
            await dialog.get_by_role("button", name="扫描 MIDI 输出").click()
            await dialog.get_by_role("combobox", name="MIDI 输出口", exact=True).click()
            await page.get_by_role("option", name="Test Synth", exact=True).click()
            await dialog.get_by_role("button", name="连接 MIDI 输出").click()
            await expect(dialog.get_by_role("button", name="断开 MIDI 输出")).to_be_visible()
            await page.get_by_role("button", name="关闭连接设置").click()
            await expect(create).to_be_enabled()
            await expect(page.locator(".mode-badge")).to_have_attribute("data-mode", "0", timeout=30_000)
            await expect(page.locator(".guitar-wrap")).to_have_attribute("data-hints-ready", "true", timeout=30_000)
            await expect(page.locator(".pdl-preview .fx-preview-head")).to_contain_text("控制")
            assert await page.evaluate(SETS, 0x90) == [], "connecting must not send a tempo to the guitar"
            print("check 2 ok: connected; the pedal card is now 控制; no tempo pushed on connect")

            await create.click()
            win = page.get_by_role("dialog", name="创作", exact=True)
            kind = win.get_by_role("radiogroup", name="创作类型")
            drum, style = kind.get_by_role("radio", name="鼓机"), kind.get_by_role("radio", name="风格包")
            await expect(drum).to_be_checked()
            await expect(win.get_by_role("status")).to_have_text("自由模式没有贝斯声音")
            await expect(win).not_to_contain_text("DA000")
            await win.screenshot(path=str(SHOTS / "drum-overview.png"))
            box = await win.bounding_box(); assert box["height"] < 520, box
            await style.click()
            await expect(style).to_be_checked()
            await expect(page.locator(".mode-badge")).to_have_attribute("data-mode", "2")
            await drum.click()
            await expect(page.locator(".mode-badge")).to_have_attribute("data-mode", "0")
            await page.evaluate("window.notify(3,158,[1])")
            await expect(page.locator(".mode-badge")).to_have_attribute("data-mode", "1")
            await expect(win.get_by_role("status")).to_have_count(0)
            await style.click(); await expect(style).to_be_checked()
            await drum.click()
            await expect(page.locator(".mode-badge")).to_have_attribute("data-mode", "1")
            await page.evaluate("window.notify(3,158,[2])")
            await expect(style).to_be_checked()
            assert [p[0] for p in await page.evaluate(SETS, 0x9C)] == [2, 0, 2, 1], await page.evaluate(SETS, 0x9C)
            print("check 3 ok: the switch follows and sets the guitar mode, returning to free / intermediate")

            # Empty tones are locked in 1.9.9; select both voices before the full-editor regression.
            await win.get_by_role("combobox", name="声部 1 音色", exact=True).click()
            await page.get_by_role("option", name="拨片木吉他", exact=True).click()
            await win.get_by_role("combobox", name="声部 2 扫弦音质", exact=True).click()
            await page.get_by_role("option", name="原声钢琴", exact=True).click()
            await win.get_by_role("button", name="整体生成", exact=True).click()
            await expect(win.locator(".crt-cell")).to_have_count(11)
            await expect(win.locator(".crt-cell.empty")).to_have_count(0)
            await expect(win).not_to_contain_text("音符")
            await win.screenshot(path=str(SHOTS / "style-overview.png"))
            print("check 4 ok: two patterns per part and seven drum sections are filled")

            await page.evaluate("window.__midi.length=0")
            one = win.get_by_role("button", name="试听 声部 1 拨弦节奏型", exact=True)
            await one.click()
            await page.wait_for_function("window.__midi.some(m=>m[0]===0x9F&&m[1]===108) && window.__midi.some(m=>m[0]>=0x90&&m[0]<=0x95)")
            await one.click()
            await expect(one).to_have_attribute("aria-pressed", "false")
            sent = await page.evaluate("window.__midi")
            assert [0x8F, 10, 0] in sent[-12:] and [0x8C, 10, 0] in sent[-12:], sent[-12:]
            assert not any(m[0] in (0x99, 0x9A) for m in sent), "a part cell plays that part only"
            print("check 5 ok: one cell auditions alone and stopping releases the mute")

            await page.evaluate("window.__midi.length=0")
            await win.get_by_role("button", name="整体试听", exact=True).click()
            await page.wait_for_function("window.__midi.some(m=>m[0]===0x9F&&m[1]===115)", timeout=20_000)
            await expect(win.get_by_role("button", name="整体试听", exact=True)).to_be_visible(timeout=30_000)
            sent = await page.evaluate("window.__midi")
            taps = [m[1] for m in sent if m[0] == 0x9F and m[1] >= 108]
            assert taps == [108, 115, 108], taps
            print("check 6 ok: whole audition runs C, G, C and ends by itself")

            tempo = win.get_by_role("spinbutton", name="BPM")
            await expect(tempo).to_have_text("120")
            b = await tempo.bounding_box(); x, y = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2
            await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 40, steps=5)
            await expect(tempo).to_have_text("140")
            assert await page.evaluate(SETS, 0x90) == [], "nothing is sent while dragging"
            await page.mouse.up()
            await page.wait_for_function("window.sent.some(f=>f[6]===3&&f[7]===0x90)")
            assert await page.evaluate(SETS, 0x90) == [[140, 0]]
            await tempo.dblclick()
            field = win.get_by_role("textbox", name="BPM")
            await field.fill("96"); await field.press("Enter")
            await expect(tempo).to_have_text("96")
            await page.wait_for_function("window.sent.filter(f=>f[6]===3&&f[7]===0x90).length===2")
            await page.evaluate("window.notify(17,17,[150,0])")
            await expect(tempo).to_have_text("150")
            await expect(page.locator(".pdl-preview")).to_contain_text("150")
            assert await page.evaluate(SETS, 0x90) == [[140, 0], [96, 0]], "a tempo reported by the guitar is not echoed back"
            print("check 7 ok: tempo is sent on release or Enter, and follows the guitar")

            await win.get_by_role("button", name="声部 1 拨弦节奏型 编辑", exact=True).click()
            await expect(win.locator(".crt-tech")).to_have_count(32)
            grid = win.get_by_role("radiogroup", name="步进精度")
            await grid.get_by_role("radio", name="1/8").click(); await expect(win.locator(".crt-tech")).to_have_count(16)
            await grid.get_by_role("radio", name="1/4").click(); await expect(win.locator(".crt-tech")).to_have_count(8)
            await grid.get_by_role("radio", name="1/16").click()
            await win.get_by_role("radiogroup", name="小节数").get_by_role("radio", name="4 小节").click()
            await expect(win.locator(".crt-tech")).to_have_count(64)
            await win.get_by_role("radiogroup", name="小节数").get_by_role("radio", name="2 小节").click()
            await expect(win.locator(".crt-tech")).to_have_count(32)
            await expect(win.get_by_role("button", name="导入 MIDI 开发中")).to_be_disabled()
            await expect(win.get_by_role("button", name="导出文件")).to_be_enabled()
            await page.evaluate("window.__midi.length=0")
            strip = win.get_by_role("button", name="试听本条", exact=True)
            await strip.click()
            await page.wait_for_function("window.__midi.some(m=>m[0]>=0x90&&m[0]<=0x95)")
            await expect(win.locator(".crt-tech.now")).to_have_count(1)
            await win.screenshot(path=str(SHOTS / "fret-editor.png"))
            await win.locator(".crt-side").get_by_role("button", name="停止", exact=True).click()
            print("check 8 ok: grid step, 2/4 bars, strip audition and renamed file buttons")

            await win.get_by_role("tablist", name="轨道").get_by_role("tab", name="鼓机").click()
            await expect(win.locator(".crt-grid .crt-lane:not(.crt-ruler)").first.locator(".crt-step")).to_have_count(16)
            await win.get_by_role("button", name="清空整段", exact=True).click()
            await win.get_by_role("button", name="闭镲 第 2 步", exact=True).click()
            await win.get_by_role("radiogroup", name="步进精度").get_by_role("radio", name="1/8").click()
            await expect(win.locator(".crt-grid .crt-lane:not(.crt-ruler)").first.locator(".crt-step")).to_have_count(8)
            await expect(win.locator(".crt-step.on.more")).to_have_count(1)
            await win.screenshot(path=str(SHOTS / "drum-editor.png"))
            await page.get_by_role("button", name="English", exact=True).click()
            english = page.locator(".crt-window")
            await expect(english.get_by_role("button", name="HH Open 46", exact=True)).to_be_visible()
            await expect(english.get_by_role("button", name="HH Closed 42", exact=True)).to_be_visible()
            await english.screenshot(path=str(SHOTS / "english.png"))
            await page.get_by_role("button", name="中文", exact=True).click()
            print("check 9 ok: drum grid follows the step setting; English hat names")

            await page.get_by_role("button", name="连接", exact=True).click()
            await dialog.get_by_role("button", name="断开", exact=True).click()
            await expect(win).to_have_count(0)
            await expect(create).to_be_disabled()
            assert not errors, errors
            print("check 10 ok: disconnecting closes the window; no page errors")
        except Exception:
            print("FAILED at", page.url, errors)
            await page.screenshot(path=str(SHOTS / "failure.png"))
            print((await page.locator("body").aria_snapshot())[:6000])
            raise
        finally:
            await browser.close()
asyncio.run(main())
