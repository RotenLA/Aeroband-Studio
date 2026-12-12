import asyncio
from pathlib import Path
from playwright.async_api import async_playwright
MOCK=r'''(() => {
let stream, slot=1, mode=0; window.sent=[];
const crc=a=>{let c=0;for(let b of a){c^=b;for(let i=0;i<8;i++)c=((c<<1)^((c&128)?7:0))&255;}return c;};
const frame=(op,cmd,idx,p,flags=128)=>{let b=[90,90,0,2,11,flags,op,cmd,idx,p.length&255,p.length>>8,crc(p),...p];b[2]=crc(b.slice(3,12));return new Uint8Array(b);};
window.notify=(op,cmd,p,flags=0)=>{if(op===3&&cmd===236)slot=p[0];stream.enqueue(frame(op,cmd,99,p,flags));};
const port={getInfo:()=>({usbVendorId:1,usbProductId:2}),open:async()=>{},close:async()=>{},readable:new ReadableStream({start:c=>stream=c}),writable:new WritableStream({write:b=>{
window.sent.push(Array.from(b));if(b[5]&128)return;
const op=b[6],cmd=b[7],idx=b[8],p=Array.from(b.slice(12));let r=[0];
if(cmd===235){slot=p[0];r=[0];}else if(cmd===238)r=[0,...new TextEncoder().encode('音色'+slot),0];
else if(op===18&&cmd===85)r=[0,...new TextEncoder().encode('Tone'+slot),0];
else if(op===3&&cmd===145)r=[120];else if(op===3&&cmd===148)r=[0];else if(op===3&&cmd===157)r=[mode];
else if(op===3&&cmd===156){mode=p[0];r=[0];}
else if(op===3&&[17,177].includes(cmd))r=[0,0];
else if(op===3&&cmd===33)r=[0,71,65,48,48,48];
else if(op===3&&[170,172].includes(cmd))r=[0,p[1],1];
else if(op===3&&[174,201,223].includes(cmd))r=[0,1];
setTimeout(()=>stream.enqueue(frame(op,cmd,idx,r)),1);
}})};
Object.defineProperty(navigator,'serial',{value:{requestPort:async()=>port,getPorts:async()=>[port]}});
navigator.requestMIDIAccess=async()=>({inputs:new Map(),onstatechange:null});
})();'''
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':1531,'height':1336})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  await page.add_init_script(MOCK)
  await page.goto('http://localhost:8080',wait_until='networkidle')
  await page.get_by_role('button',name='连接',exact=True).first.click()
  print(await page.get_by_role('dialog',name='连接设置').inner_text())
  print(await page.get_by_role('dialog',name='连接设置').get_by_role('button').evaluate_all('(els)=>els.map(e=>({text:e.textContent,aria:e.getAttribute("aria-label")}))'))
  await page.get_by_role('dialog',name='连接设置').get_by_role('button',name='连接',exact=True).click()
  await page.wait_for_timeout(12000)
  await page.mouse.click(1500,1200)
  await page.evaluate('window.notify(17,17,[44,1]);window.notify(3,149,[254]);window.notify(3,158,[2]);window.notify(18,5,[0,1,1],64);window.notify(3,236,[7,1,2,3,4,...new TextEncoder().encode("测试音色"),0]);')
  await page.wait_for_timeout(3000)
  print('PEDALS',await page.locator('.pdl-display').all_text_contents())
  assert await page.get_by_text('音色7',exact=True).count()>0
  print('MODE',await page.locator('.mode-badge').inner_text())
  print('BODY', (await page.locator('body').inner_text())[-1500:])
  assert await page.locator('.pdl-display').filter(has_text='300 BPM').count()>0
  assert await page.locator('.pdl-display').filter(has_text='移调 -2').count()>0
  assert await page.locator('.pdl-display').filter(has_text='鼓机 开').count()>0
  assert await page.locator('.pdl-display').filter(has_text='T 07').count()>0
  await page.locator('.home-view').screenshot(path='/tmp/browser/live-sync/hardware.png')
  foot=page.locator('.pdl-foot').filter(has_text='')
  # Preview board C executes mode changes, unlike the editor board which selects controls.
  c=page.locator('.pdl-unit').filter(has=page.locator('.pdl-display-id',has_text='C')).first
  await c.locator('.pdl-foot').click()
  await page.wait_for_timeout(200)
  assert await page.locator('.mode-badge').inner_text()=='手动'
  print('pedal mode ->',await page.locator('.mode-badge').inner_text())
  await page.locator('.home-view').screenshot(path='/tmp/browser/live-sync/pedal.png')
  await page.wait_for_timeout(400)
  before=await page.evaluate('window.sent.length')
  await page.get_by_role('button',name='English',exact=True).click()
  await page.wait_for_timeout(1000)
  assert await page.evaluate('window.sent.length')==before, 'Language change sends no hardware commands'
  assert await page.locator('.pdl-display').filter(has_text='300 BPM').count()>0
  assert await page.locator('.pdl-display').filter(has_text='Transpose -2').count()>0
  assert await page.locator('.pdl-display').filter(has_text='Drum Machine ON').count()>0
  assert await page.locator('.mode-badge').inner_text()=='Manual'
  await page.evaluate('window.notify(17,17,[200,0]);window.notify(3,149,[3]);window.notify(3,158,[1]);window.notify(18,5,[0,1,0],64);')
  await page.wait_for_timeout(400)
  assert await page.locator('.pdl-display').filter(has_text='200 BPM').count()>0
  assert await page.locator('.pdl-display').filter(has_text='Transpose +3').count()>0
  assert await page.locator('.pdl-display').filter(has_text='Drum Machine OFF').count()>0
  assert await page.locator('.mode-badge').inner_text()=='Semi-auto'
  await page.get_by_role('button',name='中文',exact=True).click()
  await page.wait_for_timeout(1000)
  assert await page.locator('.pdl-display').filter(has_text='200 BPM').count()>0
  assert await page.locator('.pdl-display').filter(has_text='移调 +3').count()>0
  assert await page.locator('.mode-badge').inner_text()=='半自动'
  print('ERRORS',errors);assert not errors
  await browser.close()
asyncio.run(main())
