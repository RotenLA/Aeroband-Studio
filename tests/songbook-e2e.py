import asyncio, re, os
from pathlib import Path
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).parent
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);page=await b.new_page(viewport={'width':1280,'height':1800});errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE:',m.text))
  await page.add_init_script("window.__sent=[];navigator.requestMIDIAccess=async()=>({outputs:new Map([['o',{id:'o',name:'Test Synth',open:async()=>{},close:async()=>{},clear(){},send(d){window.__sent.push([...d])}}]]),inputs:new Map(),onstatechange:null})")
  bundle=os.getenv('BUNDLE_DIR')
  if bundle:
   async def serve(route):
    from urllib.parse import urlparse
    f=Path(bundle)/urlparse(route.request.url).path.lstrip('/')
    if f.is_dir():f=f/'index.html'
    if f.is_file():await route.fulfill(path=str(f))
    else:await route.abort()
   await page.route('https://offline.aeroband.test/**',serve)
  try:
   await page.goto('https://offline.aeroband.test/' if bundle else 'http://localhost:8080/',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible()
   await page.get_by_role('button',name='连接',exact=True).click()
   await expect(page.get_by_role('dialog',name='连接设置',exact=True)).to_be_visible()
   await page.get_by_role('button',name='扫描 MIDI 输出',exact=True).click()
   await page.get_by_role('combobox',name='MIDI 输出口',exact=True).click();await page.get_by_role('option',name='Test Synth',exact=True).click()
   await page.get_by_role('button',name='声部音量',exact=True).click()
   panel=page.get_by_role('dialog',name='声部音量',exact=True);await expect(panel).to_be_visible()
   await expect(panel.get_by_text('MIDI OUT · CC11',exact=True)).to_have_count(0)
   await expect(panel.get_by_role('button',name=re.compile('独奏'))).to_have_count(0)
   g=panel.get_by_role('slider',name='吉他',exact=True);await g.focus();await g.press('ArrowRight');await expect(g).to_have_value('101')
   mute=panel.get_by_role('button',name='吉他 静音',exact=True);await mute.click();await expect(g).to_be_disabled();assert (await page.evaluate('window.__sent'))[-1]==[184,11,0]
   await expect(panel.get_by_role('slider',name='鼓',exact=True)).to_be_enabled()
   await mute.click();await expect(g).to_be_enabled();assert (await page.evaluate('window.__sent'))[-1]==[184,11,101]
   await panel.screenshot(path=str(ROOT/'mixer.png'));await panel.get_by_role('button',name='关闭声部音量',exact=True).click();await expect(panel).not_to_be_visible()
   ring=page.get_by_role('button',name='敲击区 3',exact=True);await ring.hover();assert await ring.evaluate("e=>getComputedStyle(e).borderStyle")=='dashed'
   await page.get_by_role('button',name='打开贝斯',exact=True).click();track=page.get_by_label('和弦轨',exact=True)
   await expect(track.get_by_role('button',name='轨道模式',exact=True)).to_be_visible()
   await expect(track.get_by_role('tab',name='主歌',exact=True)).to_be_visible();await expect(track.get_by_role('tab')).to_have_count(3)
   await track.get_by_role('textbox',name='名称',exact=True).fill('Funk 八小节');await track.get_by_role('button',name='保存',exact=True).click()
   await expect(track.get_by_role('combobox',name='和弦预设',exact=True)).to_contain_text('Funk 八小节')
   await track.screenshot(path=str(ROOT/'track.png'))
   await track.get_by_role('button',name='歌本模式',exact=True).click();song=page.get_by_role('dialog',name='歌本模式',exact=True);await expect(song).to_be_visible()
   await song.get_by_role('textbox',name='名称',exact=True).fill('我的 Funk');await song.get_by_role('spinbutton',name='段落小节数 1',exact=True).fill('2')
   await song.get_by_role('button',name='添加段落',exact=True).click();await expect(song.get_by_role('textbox',name='段落名称 2',exact=True)).to_be_visible()
   await song.get_by_role('spinbutton',name='段落小节数 2',exact=True).fill('1')
   await song.get_by_role('combobox',name='段落类型 2',exact=True).click();await page.get_by_role('option',name='副歌',exact=True).click()
   await song.get_by_role('combobox',name='段落 1 小节 1 加花骤停',exact=True).click();await page.get_by_role('option',name='加花 · 3',exact=True).click()
   await song.get_by_role('combobox',name='段落 1 小节 2 加花骤停',exact=True).click();await page.get_by_role('option',name='骤停 · 2',exact=True).click()
   await song.get_by_role('button',name='保存',exact=True).click();await expect(song.get_by_role('combobox',name='歌曲选择',exact=True)).to_contain_text('我的 Funk')
   await song.screenshot(path=str(ROOT/'song.png'))
   box=await song.bounding_box();assert abs(box['width']/box['height']-9/16)<.015,box
   await page.get_by_role('button',name='English',exact=True).click();song=page.get_by_role('dialog',name='Songbook mode',exact=True);await expect(song).to_be_visible();await expect(song.get_by_role('button',name='Play song',exact=True)).to_be_visible()
   await page.get_by_role('button',name='中文',exact=True).click();song=page.get_by_role('dialog',name='歌本模式',exact=True);await expect(song).to_be_visible()
   await song.get_by_role('button',name='播放歌曲',exact=True).click();await expect(song.get_by_role('button',name='停止',exact=True)).to_be_visible();await expect(song.get_by_role('spinbutton',name='段落小节数 1',exact=True)).to_be_disabled()
   await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','fill')
   await expect(page.locator('.vinyl-player')).to_have_attribute('data-section','chorus')
   await expect(song.get_by_role('button',name='播放歌曲',exact=True)).to_be_visible()
   await page.reload(wait_until='domcontentloaded');await expect(page.get_by_role('button',name='打开贝斯',exact=True)).to_be_visible();await page.get_by_role('button',name='打开贝斯',exact=True).click()
   track=page.get_by_label('和弦轨',exact=True);await track.get_by_role('combobox',name='和弦预设',exact=True).click();await expect(page.get_by_role('option',name='Funk 八小节',exact=True)).to_be_visible();await page.get_by_role('option',name='Funk 八小节',exact=True).click()
   await track.get_by_role('button',name='歌本模式',exact=True).click();song=page.get_by_role('dialog',name='歌本模式',exact=True);await expect(song).to_be_visible();await song.get_by_role('combobox',name='歌曲选择',exact=True).click();await page.get_by_role('option',name='我的 Funk',exact=True).click();await expect(song.get_by_role('spinbutton',name='段落小节数 1',exact=True)).to_have_value('2')
   async with page.expect_download() as dl:
    await song.get_by_role('button',name='导出',exact=True).click()
   download=await dl.value;await download.save_as(str(ROOT/'saved-song.json'))
   await song.get_by_role('button',name='删除',exact=True).click();await expect(song.get_by_role('combobox',name='歌曲选择',exact=True)).to_contain_text('歌曲选择')
   async with page.expect_file_chooser() as fc:
    await song.get_by_role('button',name='导入',exact=True).click()
   chooser=await fc.value;await chooser.set_files(str(ROOT/'saved-song.json'))
   await expect(song.get_by_role('combobox',name='歌曲选择',exact=True)).to_contain_text('我的 Funk')
   await expect(song.get_by_role('spinbutton',name='段落小节数 1',exact=True)).to_have_value('2')
   assert not errors,errors
   print('PASS mute, dash, three independent eight-bar tracks, save/reload, song editing, 9:16, bilingual, auto Fill/Chorus/end, export/delete/import', 'offline' if bundle else 'preview')
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  await b.close()
asyncio.run(main())
