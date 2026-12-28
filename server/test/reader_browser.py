"""Run via npm run test:reader-browser against the disposable local server only."""
import io
import os
import wave
from playwright.sync_api import sync_playwright, expect

BASE = "http://127.0.0.1:18799/"
PASSWORD = os.environ["READER_TEST_PASSWORD"]


def login(page, user):
    page.locator("#play").click()
    expect(page.locator("#login")).to_be_visible()
    page.locator("[name=email]").fill(user + "@example.invalid")
    page.locator("[name=password]").fill(PASSWORD)
    page.locator("#login-form [type=submit]").click()
    expect(page.locator("#signout")).to_be_visible()


def audio(route):
    # Exercise the actual queue with silence. Do not invoke the GPU service in tests.
    request = route.request
    assert request.headers.get("x-reader") == "1"
    if request.url.endswith("/voices"):
        data = {"voices": [{"name": "Thử đọc", "id": "test"}]}
    elif request.url.endswith("/jobs/batch"):
        data = [{"status": "ready", "audio_url": "/tts/audio/" + "a"*64}
                for _ in request.post_data_json["texts"]]
    elif "/audio/" in request.url:
        out = io.BytesIO()
        with wave.open(out, "wb") as wav:
            wav.setparams((1, 2, 8000, 0, "NONE", ""))
            wav.writeframes(bytes(32000))
        route.fulfill(body=out.getvalue(), content_type="audio/wav")
        return
    else:
        route.continue_()
        return
    route.fulfill(json={"success": True, "data": data})


def run(browser):
    ctx = browser.new_context(viewport={"width": 393, "height": 851})
    ctx.set_default_timeout(7000)
    errors = []
    page = ctx.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if "Content Security Policy" in msg.text else None)
    page.goto(BASE)
    expect(page.locator("#latest .card")).to_have_count(3)
    expect(page.locator("aside .row")).to_have_count(3)
    expect(page.locator("#hero h1")).to_have_text("Bến gió mùa")
    page.wait_for_function("document.querySelector('.default-cover')?.naturalWidth > 0")
    page.locator("input[type=search]").fill("Bến gió")
    page.locator("input[type=search]").press("Enter")
    expect(page.locator(".card")).to_have_count(1)
    page.locator(".card").click()
    expect(page.locator(".chapter")).to_have_count(100)
    page.locator("#save").click()
    page.locator(".chapter").first.click()
    expect(page.locator("article h1")).to_have_text("Chương 1: Ngày 1")
    page.locator("#larger").click()
    page.locator("#night").click()
    page.keyboard.press("ArrowRight")
    expect(page.locator("article h1")).to_have_text("Chương 2: Ngày 2")
    expect(page.locator("html")).to_have_class("night")
    expect(page.locator("#text")).to_have_css("font-size", "20px")
    page.screenshot(path="runtime/reader-night.png")
    page.locator("#play").click()
    expect(page.locator("#login")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator("#login")).to_be_hidden()
    login(page, "inactive")
    expect(page.locator("#message-body")).to_contain_text("8434333196")
    page.locator("#dismiss").click()
    assert page.evaluate("document.cookie==='' && sessionStorage.getItem('voice-session')===null")
    for width in (320, 360, 393, 768, 921, 1024, 1280):
        page.set_viewport_size({"width":width, "height":850})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
    page.reload()
    expect(page.locator("#signout")).to_be_visible()
    page.locator("#signout").click()
    expect(page.locator("#signout")).to_be_hidden()
    page.route("**/api/tts/**", audio)
    login(page, "active")
    expect(page.locator("#play")).to_have_text("Tạm dừng")
    page.locator("#play").click()
    expect(page.locator("#play")).to_have_text("Tiếp tục")
    page.locator("#play").click()
    expect(page.locator("#play")).to_have_text("Tạm dừng")
    other = ctx.new_page()
    other.goto(BASE)
    other.locator("#signout").click()
    expect(page.locator("#signout")).to_be_hidden()
    expect(page.locator("#play")).to_have_text("Nghe truyện")
    page.locator(".library").click()
    expect(page.locator(".card")).to_have_count(2)
    page.locator(".card").first.click()
    expect(page.locator(".chapter[aria-current]")).to_contain_text("Chương 2")
    page.locator("#toc select").select_option("2")
    expect(page.locator(".chapter")).to_have_count(2)
    page.locator(".chapter").last.click()
    expect(page.locator("article h1")).to_contain_text("Chương 102")
    expect(page.locator("[rel=next]")).to_have_count(0)
    page.evaluate("localStorage.books='bad data'")
    page.reload()
    expect(page.locator("#text p").first).to_be_visible()
    blocked = ctx.new_page()
    blocked.add_init_script("Object.defineProperty(window,'localStorage',{get(){throw Error('blocked')}})")
    blocked.goto(BASE+"#read/19/1")
    expect(blocked.locator("article h1")).to_have_text("Chương 2: Ngày 2")
    assert not errors, errors
    ctx.close()
    print("PASS catalog, search, fallback cover, chapters, theme, shelf, restricted storage, real web login, activation, playback controls and cross-tab logout")


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=os.environ.get("READER_BROWSER","msedge"))
    try:
        run(browser)
    finally:
        browser.close()
