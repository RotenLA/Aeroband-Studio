import asyncio, re
from pathlib import Path
from playwright.async_api import async_playwright, expect

HERE = Path(__file__).parent
SHOTS = HERE / "screenshots"; SHOTS.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=15_000)
TXT = """{MIDI_PARAM       ,SET_TEMPO        ,NONE     ,NONE   ,0      ,535714},
{MIDI_PARAM       ,TIME_SIGNATURE   ,4        ,NONE   ,0      ,4     },
{NOTES            ,DN_STRUM         ,RHYTHM   ,91     ,2      ,120   },
{NOTES            ,HIT_RIM          ,RHYTHM   ,60     ,10     ,120   },
{NOTES            ,PL1              ,RHYTHM   ,70     ,482    ,600   },
{RHY_MARKER       ,END              ,NONE     ,NONE   ,1920   ,1920  },
"""

async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        context = await browser.new_context(viewport={"width": 1280, "height": 1800}, accept_downloads=True)
        page = await context.new_page()
        page.on("pageerror", lambda e: print("PAGEERROR:", e))
        page.on("console", lambda m: m.type == "error" and print("CONSOLE ERROR:", m.text))
        try:
            await page.goto("http://localhost:8080/", wait_until="domcontentloaded")
            await page.get_by_role("button", name="创作", exact=True).click()
            win = page.get_by_role("dialog", name="创作", exact=True)
            await expect(win).to_be_visible()
            await win.get_by_role("radiogroup", name="创作类型").get_by_role("radio", name="风格包").click()
            await win.get_by_role("button", name="声部 1 主歌 编辑", exact=True).click()
            locked = win.get_by_label("拨片噪音", exact=True)
            await expect(locked).to_be_visible()
            await expect(win.get_by_label("默认力度", exact=True)).to_have_value("80")
            await win.get_by_role("button", name="下扫 第 1 步", exact=True).click()
            await expect(locked.locator(".crt-step").nth(0)).to_have_text("59")
            print("check 1 ok: down strum at 80 adds pick noise 59")
            await win.get_by_label("默认力度", exact=True).fill("100")
            await win.get_by_role("button", name="上扫 第 3 步", exact=True).click()
            await expect(locked.locator(".crt-step").nth(2)).to_have_text("75")
            await win.get_by_role("button", name="制音下扫 第 5 步", exact=True).click()
            await win.get_by_role("button", name="拨 1 弦 第 7 步", exact=True).click()
            await expect(locked.locator(".crt-step.on")).to_have_count(2)
            print("check 2 ok: up strum at 100 adds 75; muted strum and pick add none")
            await win.get_by_role("button", name="下扫 第 1 步", exact=True).click()
            await expect(locked.locator(".crt-step.on")).to_have_count(1)
            await win.get_by_role("button", name="下扫 第 1 步", exact=True).click()
            print("check 3 ok: removing the strum removes its pick noise")
            async with page.expect_download() as dl:
                await win.get_by_role("button", name="导出 txt", exact=True).click()
            d = await dl.value
            text = Path(await d.path()).read_text()
            assert d.suggested_filename == "RHY_custom_44_100.txt", d.suggested_filename
            assert "DN_STRUM" in text and "UP_STRUM" in text and "DN_STROKE" in text and "PL1" in text and "PICKN" not in text, text
            assert "{RHY_MARKER   ,END              ,NONE     ,NONE   ,7680   ,7680  }," in text, text[-200:]
            print("check 4 ok: export txt holds the four techniques, no pick noise, 4 bars")
            await win.locator(".crt-edit-main").screenshot(path=str(SHOTS / "fret.png"))
            f = HERE / "in.txt"; f.write_text(TXT)
            await win.locator('input[type="file"]').set_input_files(str(f))
            await expect(page.get_by_text("已载入 in.txt")).to_be_visible()
            await expect(page.get_by_text("1 个未知技巧已跳过")).to_be_visible()
            await expect(win.get_by_role("button", name="下扫 第 1 步", exact=True)).to_have_attribute("aria-pressed", "true")
            await expect(win.get_by_role("button", name="拨 1 弦 第 5 步", exact=True)).to_have_attribute("aria-pressed", "true")
            await expect(win.get_by_role("button", name="上扫 第 3 步", exact=True)).to_have_attribute("aria-pressed", "false")
            await expect(locked.locator(".crt-step").nth(0)).to_have_text("68")
            print("check 5 ok: import replaces the section, snaps to steps, skips HIT_RIM, pick noise 68")
            await win.get_by_role("tablist", name="轨道").get_by_role("tab", name="鼓机").click()
            await expect(win.get_by_label("拨片噪音", exact=True)).to_have_count(0)
            await expect(win.get_by_role("button", name="导入 txt")).to_have_count(0)
            await expect(win.get_by_label("默认力度", exact=True)).to_have_value("96")
            await win.get_by_role("button", name="贝斯 · Sustain 第 1 步", exact=True).click()
            s = win.get_by_role("slider", name="力度 1", exact=True)
            await expect(s).to_have_attribute("aria-valuenow", "96")
            await expect(s).to_have_attribute("aria-valuemax", "110")
            box = await s.bounding_box()
            await page.mouse.click(box["x"] + box["width"] / 2, box["y"] + 1)
            await expect(s).to_have_attribute("aria-valuenow", "110")
            await page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] - 1)
            await expect(s).to_have_attribute("aria-valuenow", "49")
            print("check 6 ok: bass velocity edits stay within 49-110")
            await win.locator(".crt-edit-main").screenshot(path=str(SHOTS / "bass.png"))
        except Exception:
            print("FAILED at", page.url)
            print(await page.locator("body").aria_snapshot())
            await page.screenshot(path=str(HERE / "failure.png"))
            raise
        finally:
            await browser.close()
asyncio.run(main())
