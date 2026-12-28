import asyncio, os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect
root=Path(__file__).resolve().parent.parent
ns={};exec((root/'tests/live-sync-e2e.py').read_text().split('async def main():')[0],ns)
MOCK=ns['MOCK'].replace('inputs:new Map(),onstatechange:null','inputs:new Map(),outputs:new Map(),onstatechange:null').replace('let stream, slot=1, mode=0;', '''let stream, slot=1, mode=0;
window.rightValues=[8,67,1,...Array(6).fill([0,32,75,96,140,1]).flat(),...Array(11).fill(0)];
window.rhReads=0;
const rh=()=>[0,100,...window.rightValues.flatMap(v=>[v&255,v>>8]),...Array(28).fill(0)];''')
MOCK=MOCK.replace('if(cmd===235)', '''if(op===14&&cmd===28){window.rhReads++;r=window.badRead?[0]:rh();if(window.holdRead){window.releaseRead=()=>stream.enqueue(frame(op,cmd,idx,r));return;}}
else if(op===14&&cmd===27){window.rightValues=Array.from({length:50},(_,i)=>p[2+i*2]+p[3+i*2]*256);r=[0];}
else if(cmd===235)''')
if os.environ.get('NATIVE'):
 MOCK=MOCK.replace('let stream, slot=1, mode=0;', 'const rx=[]; let stream, slot=1, mode=0;').replace('start:c=>stream=c','start:c=>stream={enqueue:b=>rx.push(...b)}')
 import ast
 tree=ast.parse((root/'tests/native-live-sync-e2e.py').read_text())
 bridge=next(ast.literal_eval(node.value.args[1]) for node in tree.body if isinstance(node,ast.Assign) and isinstance(node.value,ast.Call) and len(node.value.args)==2 and isinstance(node.value.args[0],ast.Constant) and node.value.args[0].value=="Object.defineProperty(navigator,'serial'")
 bridge=bridge.replace("let result=true;","let result=null;").replace("else if(data.name==='midiList')result=[];", "else if(['midiList','midiOutList','discsRead','favoritesRead','sceneRead'].includes(data.name))result=[];")
 MOCK=MOCK.replace("Object.defineProperty(navigator,'serial'",bridge)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  for width,height in [(1280,1800),(1400,900),(1536,760),(1202,1176),(1024,650)]:
   context=await browser.new_context(viewport={'width':width,'height':height},device_scale_factor=1.25)
   bundle=os.environ.get('BUNDLE_DIR')
   if bundle:
    async def serve(route):
     path=urlparse(route.request.url).path
     target=Path(bundle)/('index.html' if path=='/' else path.lstrip('/'))
     if target.is_file():await route.fulfill(path=str(target))
     else:await route.abort()
    await context.route('http://localhost:8080/**',serve)
   page=await context.new_page(); errors=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   await page.add_init_script(MOCK)
   try:
    await page.goto('http://localhost:8080/',wait_until='domcontentloaded')
    await expect(page.get_by_role('slider',name='表情踏板',exact=True)).to_be_visible()
    await page.get_by_role('button',name='连接',exact=True).click()
    if os.environ.get('NATIVE'):await page.get_by_role('button',name='扫描串口',exact=True).click()
    await page.get_by_role('dialog',name='连接设置',exact=True).get_by_role('button',name='连接',exact=True).click()
    await expect(page.get_by_role('button',name='创作',exact=True)).to_be_enabled()
    connection=page.get_by_role('dialog',name='连接设置',exact=True)
    await expect(connection).to_be_in_viewport(ratio=1)
    await page.wait_for_function("() => {const e=document.querySelector('.conn-card');return e && e.scrollHeight<=e.clientHeight}")
    await page.get_by_role('button',name='关闭连接设置',exact=True).click()
    assert not await page.evaluate('window.sent.some(b=>b[6]===3&&b[7]===220)')
    for button,title,close in [('风格','选择风格','关闭风格选择'),('贝斯输出设置','贝斯输出设置','关闭贝斯设置'),('通讯日志','通讯日志','关闭日志')]:
     await page.get_by_role('button',name=button,exact=True).click()
     card=page.get_by_role('dialog',name=title,exact=True)
     await expect(card).to_be_visible();await expect(card).to_be_in_viewport(ratio=1)
     if title != '通讯日志':
      await page.wait_for_function("title => {const e=[...document.querySelectorAll('[role=dialog]')].find(e=>e.getAttribute('aria-label')===title);return e && e.scrollHeight<=e.clientHeight}",arg=title)
      if title=='选择风格':
       await expect(card.get_by_role('button',name='电子',exact=False)).to_be_in_viewport(ratio=1)
       await page.screenshot(path=f'/tmp/browser/viewport-1914/style-{width}-{height}.png')
      print(f'NO SCROLL {width}x{height}: {title}')
     await card.get_by_role('button',name=close,exact=True).click();await expect(card).not_to_be_visible()
    await page.get_by_role('button',name='打开贝斯',exact=True).click()
    await expect(page.get_by_role('button',name='拍号 4/4',exact=True)).to_be_enabled()
    for button,title,close in [('拍号 4/4','拍号','关闭拍号选择'),('调 C','选择调','关闭调选择')]:
     await page.get_by_role('button',name=button,exact=True).click()
     card=page.get_by_role('dialog',name=title,exact=True)
     await expect(card).to_be_visible();await expect(card).to_be_in_viewport(ratio=1)
     await page.wait_for_function("title => {const e=[...document.querySelectorAll('[role=dialog]')].find(e=>e.getAttribute('aria-label')===title);return e && e.scrollHeight<=e.clientHeight}",arg=title)
     await card.get_by_role('button',name=close,exact=True).click();await expect(card).not_to_be_visible()
    await page.get_by_role('button',name='关闭贝斯',exact=True).click()
    # All physical cards and controls remain inside the viewport at scale 1.
    for name,role in [('表情踏板','slider'),('创作','button'),('Aeroband','button')]:
     el=page.get_by_role(role,name=name,exact=True); await expect(el).to_be_in_viewport(ratio=1)
    assert await page.evaluate('window.visualViewport.scale')==1
    await page.screenshot(path=f'/tmp/browser/viewport-1914/home-{width}-{height}.png')
    for name in ['琴弦调整','指板调整','MIDI 模式','敲击区 1','声部音量']:
     await page.get_by_role('button',name=name,exact=True).click()
     panel=page.get_by_role('dialog',name='敲击区 1 · 发送至吉他' if name=='敲击区 1' else name,exact=True)
     await expect(panel).to_be_visible()
     if name=='琴弦调整':
      await expect(panel.get_by_role('slider',name='拍弦灵敏度',exact=True)).to_have_value('67')
      await expect(panel.get_by_role('slider',name='拍弦灵敏度',exact=True)).to_have_attribute('min','1')
      await expect(panel.get_by_role('radiogroup',name='止音丝',exact=True)).to_have_count(0)
      await panel.get_by_role('radio',name='简易模式',exact=True).click()
      await panel.get_by_role('radio',name='进阶模式',exact=True).click()
      await expect(panel.get_by_role('slider',name='传感器灵敏度',exact=True)).to_be_visible()
     await expect(panel).to_be_in_viewport(ratio=1)
     await page.wait_for_function("title => {const e=[...document.querySelectorAll('[role=dialog]')].find(e=>e.getAttribute('aria-label')===title);return e && e.scrollHeight<=e.clientHeight}",arg='敲击区 1 · 发送至吉他' if name=='敲击区 1' else name)
     print(f'NO SCROLL {width}x{height}: {name}')
     if name=='琴弦调整' and width==1400:
      await page.set_viewport_size({'width':1000,'height':400})
      await expect(panel).to_be_in_viewport(ratio=1)
      await page.wait_for_function("() => {const e=document.querySelector('.hp-curve');return e && e.scrollHeight>e.clientHeight && e.getBoundingClientRect().top>=11}")
      await page.set_viewport_size({'width':width,'height':height})
      await page.wait_for_function("() => {const e=document.querySelector('.hp-curve');return e && e.scrollHeight<=e.clientHeight}")
     await page.wait_for_function("() => [...document.querySelectorAll('.hp-panel')].every(e => {const r=e.getBoundingClientRect();return r.top>=11 && r.bottom<=innerHeight-10 && r.left>=11 && r.right<=innerWidth-10})")
     close=panel.get_by_role('button',name='关闭'+('敲击区 1 · 发送至吉他' if name=='敲击区 1' else name),exact=True)
     await expect(close).to_be_in_viewport(ratio=1)
     if name=='琴弦调整':await page.screenshot(path=f'/tmp/browser/viewport-1914/curve-{width}-{height}.png')
     await close.click();await expect(panel).not_to_be_visible()
    # Effects and pedal are separate expanding windows.
    for card,name in [('.fx-preview:not(.pdl-preview)','效果器'),('.pdl-preview','控制')]:
     await page.locator(card).get_by_role('button',name='展开',exact=True).click()
     panel=page.get_by_role('dialog',name=name,exact=True)
     await expect(panel).to_be_visible();await expect(panel).to_be_in_viewport(ratio=1)
     if name=='效果器':
      for button,title,close in [('音质','选择音质','关闭音质'),('写入','写入琴','关闭写入')]:
       await panel.get_by_role('button',name=button,exact=True).click()
       popup=page.get_by_role('dialog',name=title,exact=True)
       await expect(popup).to_be_visible();await expect(popup).to_be_in_viewport(ratio=1)
       await page.wait_for_function("title => {const e=[...document.querySelectorAll('[role=dialog]')].find(e=>e.getAttribute('aria-label')===title);return e && e.scrollHeight<=e.clientHeight}",arg=title)
       await popup.get_by_role('button',name=close,exact=True).click();await expect(popup).not_to_be_visible()
     await panel.get_by_role('button',name='收回'+name,exact=True).click();await expect(panel).not_to_be_visible()
    await page.get_by_role('button',name='创作',exact=True).click()
    panel=page.get_by_role('dialog',name='创作',exact=True)
    await expect(panel).to_be_visible();await expect(panel).to_be_in_viewport(ratio=1)
    await panel.get_by_role('button',name='写入硬件',exact=True).click()
    popup=page.get_by_role('dialog',name='写入硬件',exact=True)
    await expect(popup).to_be_visible();await expect(popup).to_be_in_viewport(ratio=1)
    await page.wait_for_function("() => {const e=document.querySelector('.crt-write');return e && e.scrollHeight<=e.clientHeight}")
    await popup.get_by_role('button',name='关闭写入硬件',exact=True).click()
    await panel.get_by_role('button',name='收回创作',exact=True).click();await expect(panel).not_to_be_visible()
    await page.get_by_role('button',name='Aeroband',exact=True).click(click_count=3)
    panel=page.get_by_role('dialog',name='像素小蜜蜂',exact=True)
    await expect(panel).to_be_visible();await expect(panel).to_be_in_viewport(ratio=1)
    await panel.get_by_role('button',name='关闭游戏',exact=True).click();await expect(panel).not_to_be_visible()
    blocked=await page.evaluate("""() => {const w=new WheelEvent('wheel',{ctrlKey:true,deltaY:-100,cancelable:true,bubbles:true});document.body.dispatchEvent(w);const k=new KeyboardEvent('keydown',{ctrlKey:true,key:'+',cancelable:true,bubbles:true});document.body.dispatchEvent(k);return w.defaultPrevented&&k.defaultPrevented;}""")
    assert blocked
    assert not errors,errors
    print(f'PASS {width}x{height}: home, five portals, effects/pedal/creation/game, 100% gestures, no errors')
   except Exception:
    print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path='/tmp/browser/viewport-1914/failure.png');raise
   await context.close()
  await browser.close()
asyncio.run(main())
