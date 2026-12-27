import asyncio, os
from pathlib import Path
from playwright.async_api import async_playwright, expect
ROOT=Path(os.environ.get('CREATION_ROOT',str(Path(__file__).resolve().parents[1]) if Path(__file__).parent.name=='tests' else '/dev-server'))
MOCK=(ROOT/'tests/creation-e2e.py').read_text().split("MOCK = r'''",1)[1].split("'''",1)[0]
SHOTS=Path(os.environ.get('CREATION_SHOTS','/tmp/browser/v1910/shots'));SHOTS.mkdir(parents=True,exist_ok=True)
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(headless=True)
  page=await (await browser.new_context(viewport={'width':1280,'height':1800})).new_page()
  await page.add_init_script(MOCK)
  errors=[]
  page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGEERROR:',e)))
  page.on('console',lambda m:m.type=='error' and (errors.append(m.text),print('CONSOLE ERROR:',m.text)))
  await page.route('**/favicon.ico',lambda route:route.fulfill(status=204))
  try:
   await page.goto(os.environ.get('CREATION_URL','http://localhost:8080/'),wait_until='domcontentloaded')
   create=page.get_by_role('button',name='创作',exact=True)
   await expect(create).to_be_disabled()
   await page.get_by_role('button',name='连接',exact=True).click()
   dialog=page.get_by_role('dialog',name='连接设置',exact=True)
   await dialog.get_by_role('button',name='连接',exact=True).click()
   await dialog.get_by_role('button',name='扫描 MIDI 输出',exact=True).click()
   await dialog.get_by_role('combobox',name='MIDI 输出口',exact=True).click()
   await page.get_by_role('option',name='Test Synth',exact=True).click()
   await dialog.get_by_role('button',name='连接 MIDI 输出',exact=True).click()
   await expect(dialog.get_by_role('button',name='断开 MIDI 输出',exact=True)).to_be_visible()
   await page.get_by_role('button',name='关闭连接设置',exact=True).click()
   await expect(create).to_be_enabled()
   async def select_disc():
    record=page.get_by_role('button',name='选中碟片 1',exact=True)
    await expect(record).to_be_visible()
    box=await record.bounding_box()
    await record.click(position={'x':box['width']*.25,'y':box['height']*.5})
   await page.get_by_role('button',name='碟片',exact=True).click()
   await select_disc()
   await expect(page.get_by_test_id('vinyl-player')).to_have_attribute('data-selected','150001')
   await create.click()
   win=page.get_by_role('dialog',name='创作',exact=True)
   await expect(win.get_by_role('textbox',name='名称',exact=True)).to_have_value('流行01')
   print('check 1 ok: selected drum disc opens with its actual name')
   async def check_tail(label):
    await win.get_by_role('button',name='鼓机 尾奏 编辑',exact=True).click()
    await win.get_by_role('tab',name='第 2 小节',exact=True).click()
    grid=win.locator('.crt-grid')
    await expect(grid.get_by_role('button',name='底鼓 第 1 步',exact=True)).to_have_attribute('aria-pressed','true')
    pressed=grid.get_by_role('button',pressed=True).filter(has_text='')
    # Ignore optional bass steps: this requirement is the drum closing pair.
    names=await pressed.evaluate_all('(els)=>els.map(e=>e.getAttribute("aria-label"))')
    drum=[n for n in names if not n.startswith('贝斯')]
    assert len(drum)==2,drum
    assert all(n.endswith('第 1 步') for n in drum),drum
    await win.screenshot(path=str(SHOTS/(label+'.png')))
    print('check tail ok:',label,drum)
   await check_tail('loaded-disc')
   await win.get_by_role('button',name='生成本小节',exact=True).click()
   grid=win.locator('.crt-grid')
   await expect(grid.get_by_role('button',name='底鼓 第 1 步',exact=True)).to_have_attribute('aria-pressed','true')
   names=await grid.get_by_role('button',pressed=True).evaluate_all('(els)=>els.map(e=>e.getAttribute("aria-label"))')
   drum=[n for n in names if not n.startswith('贝斯')]
   assert len(drum)==2 and all(n.endswith('第 1 步') for n in drum),drum
   print('check tail ok: single-bar generation',drum)
   await win.get_by_role('button',name='整体生成',exact=True).click()
   await expect(grid.get_by_role('button',name='底鼓 第 1 步',exact=True)).to_have_attribute('aria-pressed','true')
   names=await grid.get_by_role('button',pressed=True).evaluate_all('(els)=>els.map(e=>e.getAttribute("aria-label"))')
   drum=[n for n in names if not n.startswith('贝斯')]
   assert len(drum)==2 and all(n.endswith('第 1 步') for n in drum),drum
   await win.screenshot(path=str(SHOTS/'whole-generated.png'))
   print('check tail ok: whole generation',drum)
   assert not errors,errors
  except Exception:
   print('FAILED at',page.url)
   print(await page.locator('body').aria_snapshot())
   await page.screenshot(path=str(SHOTS/'failure.png'))
   raise
  await browser.close()
asyncio.run(main())
