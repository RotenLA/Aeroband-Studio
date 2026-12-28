"""Bundled fonts and real connection reveal through a simulated JUCE host; not a Mac performance claim."""
import asyncio, os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect
fixture=Path(__file__).with_name('native-live-sync-e2e.py')
ns={'__file__':str(fixture.resolve())}
exec(fixture.read_text().split('async def main(bundle=None):')[0],ns)
OUT=Path('/tmp/browser/font-sync');OUT.mkdir(parents=True,exist_ok=True)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':1400,'height':882})
  errors=[];external=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR:',m.text))
  bundle=os.getenv('BUNDLE_DIR')
  if bundle:
   async def serve(route):
    url=urlparse(route.request.url)
    if url.netloc!='localhost:8080':external.append(route.request.url);await route.abort();return
    f=Path(bundle)/('index.html' if url.path=='/' else url.path.lstrip('/'))
    if f.is_file():await route.fulfill(path=str(f))
    else:await route.abort()
   await page.route('**/*',serve)
  await page.add_init_script(ns['MOCK'])
  try:
   await page.goto('http://localhost:8080/',wait_until='domcontentloaded')
   await expect(page.locator('[data-language-ready]')).to_be_visible()
   loaded=await page.evaluate('''async()=>{
    const a=await document.fonts.load('400 14px "Noto Sans SC Variable"','连接音色库 MIDI');
    const b=await document.fonts.load('600 12px "Roboto Mono Variable"','0123456789ABCDEF');
    return [a.length,b.length,getComputedStyle(document.body).fontFamily];}''')
   assert loaded[0]>0 and loaded[1]>0 and 'Noto Sans SC Variable' in loaded[2],loaded
   print('check 1: bundled Chinese/Latin and monospace fonts loaded',loaded)
   await page.get_by_role('button',name='连接',exact=True).click()
   card=page.get_by_role('dialog',name='连接设置',exact=True)
   await card.get_by_role('button',name='连接',exact=True).click()
   line=page.locator('.guitar-line')
   await expect(line).to_have_attribute('data-sync-active','true')
   state=await line.evaluate('''e=>{const ink=getComputedStyle(e.querySelector('.guitar-line-ink'));const reveal=getComputedStyle(e.querySelector('.guitar-line-reveal'));return [ink.filter,ink.maskImage,reveal.transitionProperty,reveal.overflow,reveal.clipPath,getComputedStyle(e).filter]}''')
   assert state[0]=='none' and 'guitar-line-lite' in state[1] and state[2]=='transform' and state[3]=='hidden' and state[4]=='none' and state[5]=='none',state
   print('check 2: real connection uses cached chalk mask and transform reveal',state)
   await page.screenshot(path=str(OUT/'connecting.png'))
   await expect(line).to_have_attribute('data-sync-active','false',timeout=30000)
   await expect(card.get_by_role('button',name='断开',exact=True)).to_be_visible()
   await page.get_by_role('button',name='关闭连接设置',exact=True).click()
   await page.screenshot(path=str(OUT/'connected.png'))
   print('check 3: sync completes through simulated serial replies')
   # Measure reveal geometry at fixed phases without waiting for arbitrary timers.
   geom=await line.evaluate('''async e=>{
    e.classList.remove('sync-done');e.dataset.syncActive='true';
    e.querySelectorAll('.guitar-line-reveal,.guitar-line-surface').forEach(x=>x.style.transition='none');
    const rows=[];for(const n of [0,.25,.5,1]){e.style.setProperty('--sync',n);const r=e.querySelector('.guitar-line-reveal').getBoundingClientRect();const i=e.querySelector('.guitar-line-ink').getBoundingClientRect();const b=e.getBoundingClientRect();rows.push([n,r.x-b.x,i.x-b.x,i.width/b.width]);}return rows;}''')
   assert all(abs(row[2])<1 and abs(row[3]-1)<.01 for row in geom),geom
   assert geom[0][1]<geom[1][1]<geom[2][1]<geom[3][1]+.01,geom
   print('check 4: colour image stays aligned and full size at every progress phase',geom)
   await page.screenshot(path=str(OUT/'full.png'))
   await page.get_by_role('button',name='English',exact=True).click()
   await expect(page.get_by_role('button',name='Connect',exact=True)).to_be_visible()
   await expect(page.get_by_text('Valid device settings synced; unread items kept unchanged',exact=True)).not_to_be_visible()
   await page.screenshot(path=str(OUT/'english.png'))
   await page.get_by_role('button',name='中文',exact=True).click()
   await expect(page.get_by_role('button',name='琴弦调整',exact=True)).to_be_visible()
   await page.get_by_role('button',name='琴弦调整',exact=True).click()
   await expect(page.get_by_role('radiogroup',name='拍弦杂音屏蔽',exact=True)).to_be_visible()
   await expect(page.get_by_role('dialog',name='琴弦调整',exact=True)).to_have_css('opacity','1')
   await page.screenshot(path=str(OUT/'settings.png'))
   await page.get_by_role('button',name='关闭琴弦调整',exact=True).click()
   await page.evaluate('window.notify(3,158,[1]);window.notify(3,131,[0,0]);')
   basic=page.get_by_role('button',name='一键和弦模式：基础，点击切换',exact=True)
   await expect(basic).to_be_visible()
   await expect(page.locator('.chord-drawer-inner')).to_have_css('transform','none')
   await expect(page.get_by_text('右手参数读取失败，请重新打开',exact=True)).not_to_be_visible()
   await page.screenshot(path=str(OUT/'basic.png'))
   await page.evaluate('window.notify(3,131,[0,1]);')
   await expect(page.get_by_role('button',name='一键和弦模式：高级，点击切换',exact=True)).to_be_visible()
   await page.screenshot(path=str(OUT/'advanced.png'))
   fit=await page.locator('.chord-cell').evaluate_all('''es=>es.map(e=>{const s=e.querySelector('b span');const r=s.getBoundingClientRect(),b=e.getBoundingClientRect();return [r.width,b.width]})''')
   assert all(x<=y for x,y in fit),fit
   longfit=await page.locator('.chord-cell').evaluate_all('''es=>es.map(e=>{const s=e.querySelector('b span');s.textContent='♯VIImMaj7';s.style.fontSize='min(1em,10cqw)';const r=s.getBoundingClientRect(),b=e.getBoundingClientRect();return [r.width,b.width]})''')
   assert all(x<=y for x,y in longfit),longfit
   print('check 5: basic/advanced compact labels and long chord names fit their cells',fit)
   assert not errors,errors
   assert not external,external
   print('PASS font and connection reveal', 'offline bundle' if bundle else 'preview')
  except Exception:
   print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  await browser.close()
asyncio.run(main())
