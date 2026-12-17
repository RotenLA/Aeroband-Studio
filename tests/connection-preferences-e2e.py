import asyncio,os
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/connection-preferences');ROOT.mkdir(parents=True,exist_ok=True)
expect.set_options(timeout=15000)
WEB=r'''window.__events=[];window.__midi=[];
const output=id=>({id,name:id==='o1'?'Output One':'Output Two',open:async()=>window.__events.push('open:'+id),close:async()=>window.__events.push('close:'+id),send:d=>window.__midi.push([...d])});
const a={outputs:new Map([['o1',output('o1')],['o2',output('o2')]]),inputs:new Map([['i1',{id:'i1',name:'Input One',onmidimessage:null}],['i2',{id:'i2',name:'Input Two',onmidimessage:null}]]),onstatechange:null};window.__access=a;navigator.requestMIDIAccess=async()=>a;'''
fixture={};exec(Path(__file__).with_name('live-sync-e2e.py').read_text().split('async def main():')[0],fixture)
NATIVE=fixture['MOCK'].replace('let stream, slot=1, mode=0;', 'const rx=[]; let stream, slot=1, mode=0; window.__events=[];window.__midi=[];').replace('start:c=>stream=c','start:c=>stream={enqueue:b=>rx.push(...b)}')
NATIVE=NATIVE.replace("Object.defineProperty(navigator,'serial'",r'''const listeners=new Map();const writer=port.writable.getWriter();let session=null,pump=null;
window.__JUCE__={backend:{addEventListener:(name,fn)=>listeners.set(name,fn),emitEvent:async(name,data)=>{
let result=true;const n=data.name;
if(n==='serialOpen'){session=data.params[2];pump??=setInterval(()=>{if(session!==null&&rx.length)listeners.get('serialData')?.({id:session,bytes:rx.splice(0,7)});},3);}
if(n==='serialClose')session=null;
if(n==='serialList')result=[{path:'s1',name:'Serial One'},{path:'s2',name:'Serial Two'}];
else if(n==='serialWrite')await writer.write(new Uint8Array(data.params[0]));
else if(n==='midiList')result=[{id:'i1',name:'Input One'},{id:'i2',name:'Input Two'}];
else if(n==='midiOutList')result=[{id:'o1',name:'Output One'},{id:'o2',name:'Output Two'}];
else if(n==='midiOutSend')window.__midi.push(data.params[0]);
else if(['midiOpen','midiClose','midiOutOpen','midiOutClose','serialOpen','serialClose'].includes(n))window.__events.push(n+':'+(data.params[0]||''));
listeners.get('__juce__complete')?.({promiseId:data.resultId,result});}}};
Object.defineProperty(navigator,'serial' ''')
async def pick(page,label,name):
 await page.get_by_role('combobox',name=label,exact=True).click()
 await page.get_by_role('option',name=name,exact=True).click()
async def check(native=False):
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);page=await b.new_page(viewport={'width':1280,'height':1800});errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:m.type=='error' and print('CONSOLE:',m.text))
  await page.add_init_script(NATIVE if native else WEB)
  bundle=os.getenv('BUNDLE_DIR')
  if bundle:
   async def serve(route):
    from urllib.parse import urlparse
    f=Path(bundle)/urlparse(route.request.url).path.lstrip('/');f=f/'index.html' if f.is_dir() else f
    if f.is_file():await route.fulfill(path=str(f))
    else:await route.abort()
   await page.route('https://offline.aeroband.test/**',serve)
  try:
   await page.goto('https://offline.aeroband.test/' if bundle else 'http://localhost:8080/',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
   await page.get_by_role('button',name='连接',exact=True).click()
   await pick(page,'MIDI 输出口','Output One');await pick(page,'MIDI 输入口','Input One')
   if native:await pick(page,'串口','Serial Two')
   assert await page.evaluate('window.__events')==[], 'selection must not open anything'
   await page.get_by_role('button',name='连接 MIDI 输出',exact=True).click()
   await expect(page.get_by_role('button',name='断开 MIDI 输出',exact=True)).to_be_visible()
   expected=[[0xb0|ch,11,127] for ch in [0,1,2,3,4,5,7,14]]+[[0xb6,11,127],[0xb9,11,90]]
   assert await page.evaluate('window.__midi.filter(d=>d[1]===11)')==expected
   await pick(page,'MIDI 输出口','Output Two')
   await expect(page.get_by_role('button',name='断开 MIDI 输出',exact=True)).to_be_visible()
   await page.wait_for_function("window.__events.includes('midiOutOpen:o2')" if native else "window.__events.includes('open:o2')")
   await page.get_by_role('button',name='断开 MIDI 输出',exact=True).click()
   await expect(page.get_by_role('button',name='连接 MIDI 输出',exact=True)).to_be_visible()
   await expect(page.get_by_role('combobox',name='MIDI 输出口',exact=True)).to_contain_text('Output Two')
   await page.get_by_role('button',name='连接 MIDI 输入',exact=True).click()
   await expect(page.get_by_role('button',name='断开 MIDI 输入',exact=True)).to_be_visible()
   await pick(page,'MIDI 输入口','Input Two')
   if native:await page.wait_for_function("window.__events.includes('midiOpen:i2')")
   else:await page.wait_for_function("window.__access.inputs.get('i2').onmidimessage!==null && window.__access.inputs.get('i1').onmidimessage===null")
   await page.get_by_role('button',name='断开 MIDI 输入',exact=True).click()
   await expect(page.get_by_role('button',name='连接 MIDI 输入',exact=True)).to_be_visible()
   await page.reload(wait_until='domcontentloaded')
   await expect(page.locator('[data-language-ready]')).to_be_visible()
   await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible();await page.get_by_role('button',name='连接',exact=True).click()
   await expect(page.get_by_role('combobox',name='MIDI 输出口',exact=True)).to_contain_text('Output Two')
   await expect(page.get_by_role('combobox',name='MIDI 输入口',exact=True)).to_contain_text('Input Two')
   assert await page.evaluate('window.__events')==[], 'reload and scan must not reconnect'
   if native:
    await expect(page.get_by_role('combobox',name='串口',exact=True)).to_contain_text('Serial Two')
    card=page.get_by_role('dialog',name='连接设置',exact=True)
    await card.get_by_role('button',name='连接',exact=True).click()
    await expect(card.get_by_role('button',name='断开',exact=True)).to_be_visible()
    await expect(page.get_by_role('combobox',name='串口',exact=True)).to_be_enabled()
    await pick(page,'串口','Serial One')
    await page.wait_for_function("window.__events.includes('serialOpen:s1') && window.__events.includes('serialClose:')")
    await expect(card.get_by_role('button',name='断开',exact=True)).to_be_visible()
    await card.get_by_role('button',name='断开',exact=True).click()
    await expect(card.get_by_role('button',name='连接',exact=True)).to_be_visible()
   else:
    await page.get_by_role('button',name='连接 MIDI 输出',exact=True).click();await expect(page.get_by_role('button',name='断开 MIDI 输出',exact=True)).to_be_visible()
    await page.get_by_role('button',name='关闭连接设置',exact=True).click();await page.evaluate('window.__midi=[]')
    await page.get_by_role('button',name='播放选中碟片',exact=True).click()
    await page.wait_for_function('window.__midi.some(d=>d[0]===153&&d[2]>0)')
    assert await page.evaluate('window.__midi.filter(d=>d[1]===11)')==expected
   await page.screenshot(path=str(ROOT/('native.png' if native else 'web.png')))
   assert not errors,errors
   print('PASS', 'native serial + MIDI' if native else 'Web MIDI without clear','remember without auto connect; switch and disconnect; mixer preserved')
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  await b.close()
asyncio.run(check(False));asyncio.run(check(True))
