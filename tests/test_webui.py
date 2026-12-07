#!/usr/bin/env python3
"""Headless mobile WebUI integration test using Playwright (Monet Pixel Clean OS + SVG icons + Duplicate Macro)."""

import http.server
import os
import re
import socketserver
import threading
from playwright.sync_api import sync_playwright

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEBROOT = os.path.join(ROOT_DIR, "module", "webroot")
GSPACES_MACRO = "/home/antigravity/upload/98bdd672-62bf-48f2-ba9b-a98ec6dd8771/gspaces_(2).macro"
SCREENSHOT_DIR = os.environ.get("WEBUI_SCREENSHOT_DIR", "")

EMOJI_RE = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEBROOT, **kwargs)

    def log_message(self, format, *args):
        pass


def assert_no_emojis(page, context_label):
    text = page.evaluate("document.body.innerText")
    m = EMOJI_RE.search(text or "")
    assert not m, f"Unexpected emoji '{m.group(0)}' found on {context_label}"


def main():
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()

    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(viewport={"width": 390, "height": 844}, color_scheme="dark")
            page.on("pageerror", lambda err: errors.append(f"PAGEERROR: {err}"))
            page.on("console", lambda msg: errors.append(f"CONSOLE_ERR: {msg.text}") if msg.type == "error" else None)

            page.goto(f"http://127.0.0.1:{port}/index.html", wait_until="networkidle")

            # 1. Verify initial render, SVG icons present, and zero emojis
            page.wait_for_selector(".macro-card")
            assert "Reset Gspace" in page.text_content("#macroList")
            svg_count = page.locator("svg.ic").count()
            assert svg_count >= 12, f"Expected vector SVG icons, found {svg_count}"
            assert_no_emojis(page, "Macros home")
            if SCREENSHOT_DIR:
                page.screenshot(path=os.path.join(SCREENSHOT_DIR, "webui_dark_home.png"))
            print(f"✓ Initial render & SVG icons ({svg_count} SVGs, 0 emojis) OK")

            # 2. Duplicate Macro feature
            page.click('.macro-card[data-id="gspaces"] [data-act="dupe"]')
            page.wait_for_selector('.macro-card[data-id="gspaces_copy"]')
            assert "Reset Gspace (Copy)" in page.text_content('.macro-card[data-id="gspaces_copy"]')
            assert "6 step" in page.text_content('.macro-card[data-id="gspaces_copy"]')
            print("✓ Duplicate macro OK")

            # 3. Run macro in WebUI
            page.click('.macro-card[data-id="gspaces"] [data-act="run"]')
            page.wait_for_selector("#consoleSheet.open")
            page.wait_for_function("document.querySelector('#consoleMeta').textContent.includes('Sukses')")
            assert "SUKSES" in page.text_content("#consoleOutput")
            assert_no_emojis(page, "Console output")
            page.click('#consoleSheet [data-close="consoleSheet"]')
            print("✓ Live run console sheet OK")

            # 4. Pin shortcut trigger
            page.click('.macro-card[data-id="gspaces"] [data-act="pin"]')
            page.wait_for_function("document.querySelector('#webToast').textContent.includes('shortcut')")
            print("✓ Pin shortcut trigger OK")

            # 5. Logs tab
            page.click('.nav-item[data-tab="logs"]')
            page.wait_for_selector(".log-card")
            assert_no_emojis(page, "Logs tab")
            page.click(".log-card")
            page.wait_for_selector("#consoleSheet.open")
            assert "KSU Macro Execution Log" in page.text_content("#consoleOutput")
            page.click('#consoleSheet [data-close="consoleSheet"]')
            print("✓ Logs tab & viewer OK")

            # 6. Create new macro with Background mode + preset steps + Duplicate Step
            page.click('.nav-item[data-tab="macros"]')
            page.click("#fabNew")
            page.wait_for_selector("#editorOverlay.open")
            page.fill("#edName", "Boost Gaming")
            page.click("#modeOptBg")
            page.click('.icon-chip[data-ic-key="gamepad"]')

            page.click("#btnAddStep")
            page.wait_for_selector("#presetSheet.open")
            assert_no_emojis(page, "Preset picker")
            page.click('.preset-tile[data-type="appops"]')
            page.wait_for_selector("#stepSheet.open")
            page.fill("#stPkg", "com.example.game")
            page.click('.op-chip[data-op="10022"]')
            assert "appops set" in page.text_content("#stCmdPreview")
            page.click("#btnSaveStep")

            # Duplicate the step
            page.click('.step-card[data-idx="0"] [data-sact="dupe"]')
            assert "Daftar Step (2)" in page.text_content("#edStepCountTitle")
            assert_no_emojis(page, "Macro editor")
            if SCREENSHOT_DIR:
                page.screenshot(path=os.path.join(SCREENSHOT_DIR, "webui_dark_editor.png"))

            # Preview compiled script
            page.click("#btnPreviewScript")
            page.wait_for_selector("#consoleSheet.open")
            assert "com.example.game" in page.text_content("#consoleOutput")
            page.click('#consoleSheet [data-close="consoleSheet"]')

            # Save macro
            page.click("#btnEditorSave")
            page.wait_for_selector('.macro-card[data-id="boost_gaming"]')
            assert "Background" in page.text_content('.macro-card[data-id="boost_gaming"]')
            print("✓ Visual macro builder + duplicate step + vector icon picker OK")

            # 7. Monet Theme & Palette switching in Settings + MacroDroid import
            page.click('.nav-item[data-tab="settings"]')
            assert_no_emojis(page, "Settings tab")
            page.click('.seg-btn[data-theme-val="light"]')
            page.click('.palette-chip[data-pal="sage"]')
            assert page.evaluate("document.documentElement.getAttribute('data-theme')") == "light"
            assert page.evaluate("document.documentElement.getAttribute('data-monet')") == "sage"
            if SCREENSHOT_DIR:
                page.screenshot(path=os.path.join(SCREENSHOT_DIR, "webui_light_sage_settings.png"))
                page.click('.nav-item[data-tab="macros"]')
                page.screenshot(path=os.path.join(SCREENSHOT_DIR, "webui_light_sage_home.png"))
                page.click('.nav-item[data-tab="settings"]')
            print("✓ Monet theme & palette switching OK")

            if os.path.exists(GSPACES_MACRO):
                raw_macro = open(GSPACES_MACRO, "r", encoding="utf-8").read()
                page.click("#btnImportPaste")
                page.wait_for_selector("#pasteSheet.open")
                page.fill("#pasteInput", raw_macro)
                page.click("#btnConfirmPaste")
                page.wait_for_selector("#editorOverlay.open")
                assert "Daftar Step (6)" in page.text_content("#edStepCountTitle")
                page.click("#btnEditorClose")
                print("✓ MacroDroid .macro import flow OK")

            browser.close()
    finally:
        httpd.shutdown()

    assert not errors, f"Browser errors detected: {errors}"
    print("ALL WEBUI TESTS PASSED (0 console/page errors, 0 emojis)!")


if __name__ == "__main__":
    main()
