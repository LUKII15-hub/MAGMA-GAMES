"""Real browser smoke test on GitHub Actions, with temporary database only."""
import os, re, sqlite3, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
origin="http://127.0.0.1:8765"
with tempfile.TemporaryDirectory() as tmp:
    env={**os.environ,"MAGMA_DATA":tmp,"MAGMA_ORIGIN":origin,"MAGMA_REGISTRATION":"open"}
    server=subprocess.Popen([sys.executable,"-m","uvicorn","app:app","--host","127.0.0.1","--port","8765"],cwd=ROOT/"server",env=env)
    try:
        for i in range(60):
            try:
                urllib.request.urlopen(origin+"/api/me",timeout=1).close();break
            except OSError: time.sleep(.2)
        else: raise RuntimeError("Server did not start")
        with sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True, **({"executable_path":os.environ["MAGMA_TEST_CHROMIUM"]} if os.environ.get("MAGMA_TEST_CHROMIUM") else {}))
            ctx=browser.new_context(viewport={"width":1280,"height":820})
            page=ctx.new_page()
            errors=[]
            page.on("pageerror",lambda e: errors.append(str(e)))
            page.goto(origin+"/launcher.html")
            page.get_by_role("button",name="Konto erstellen",exact=True).click()
            page.locator("input[name=name]").fill("TestAdmin")
            page.locator("input[name=password]").fill("TestingOnlyPassword123!")
            page.get_by_role("button",name="Konto erstellen",exact=True).click()
            page.wait_for_url(origin+"/#home")
            page.get_by_role("heading",name="MAGMA GAMES",exact=True).wait_for()
            page.screenshot(path="qa-home.png")
            page.goto(origin+"/launcher.html")
            page.get_by_role("heading",name="Mit welchem Nutzer möchtest du dich anmelden?").wait_for()
            page.screenshot(path="qa-profiles.png")
            page.get_by_role("button",name=re.compile("Konto hinzufügen")).click()
            page.get_by_role("button",name="Konto erstellen",exact=True).click()
            page.locator("input[name=name]").fill("TestPlayer")
            page.locator("input[name=password]").fill("TestingOnlyPassword456!")
            page.get_by_role("button",name="Konto erstellen",exact=True).click()
            page.wait_for_url(origin+"/#home")
            page.goto(origin+"/launcher.html")
            page.get_by_role("button",name=re.compile("TestAdmin")).wait_for()
            page.get_by_role("button",name=re.compile("TestPlayer")).wait_for()
            with sqlite3.connect(Path(tmp)/"magma.db") as db:
                db.execute("UPDATE users SET admin=1 WHERE name='TestAdmin'")
            page.get_by_role("button",name=re.compile("TestAdmin")).click()
            page.locator("input[name=password]").fill("TestingOnlyPassword123!")
            page.get_by_role("button",name="Anmelden",exact=True).click()
            page.wait_for_url(origin+"/#home")
            page.get_by_role("button",name="Benutzerverwaltung").click()
            page.get_by_text("TestPlayer",exact=True).wait_for()
            page.get_by_role("button",name="Sperren",exact=True).click()
            page.get_by_placeholder("Grund der Sperrung").fill("QA Test")
            page.get_by_role("button",name="Konto sperren").click()
            page.get_by_role("button",name="Entsperren").wait_for()
            page.screenshot(path="qa-admin.png")
            page.get_by_role("button",name="Entsperren").click()
            page.get_by_role("button",name="Sperren",exact=True).wait_for()
            page.get_by_role("button",name="Wunschliste").click()
            page.get_by_role("heading",name="Meine Wunschliste").wait_for()
            assert page.title()=="MAGMA-GAMES"
            assert page.locator('link[rel="icon"]').get_attribute("href")=="/icon.png"
            page.get_by_role("button",name="Benutzerverwaltung").click()
            page.get_by_role("button",name="Admin hinzufügen").click()
            page.get_by_placeholder("ADMINNAME").fill("TestNewAdmin")
            page.get_by_placeholder("Temporäres Adminpasswort").fill("TemporaryTestPass123!")
            page.get_by_label("Passwort bestätigen",exact=True).fill("TemporaryTestPass123!")
            page.get_by_role("button",name="Admin erstellen").click()
            page.get_by_text("TestNewAdmin",exact=True).wait_for()
            page.goto(origin+"/launcher.html")
            page.get_by_role("button",name=re.compile("Konto hinzufügen")).click()
            page.locator("input[name=name]").fill("TestNewAdmin")
            page.locator("input[name=password]").fill("TemporaryTestPass123!")
            page.get_by_role("button",name="Anmelden",exact=True).click()
            page.wait_for_url(origin+"/#settings")
            page.get_by_role("heading",name="Temporäres Passwort ändern").wait_for()
            page.get_by_label("Aktuelles Passwort",exact=True).fill("TemporaryTestPass123!")
            page.get_by_label("Neues Passwort (mindestens 12 Zeichen)",exact=True).fill("ChangedTestPass123!")
            page.get_by_label("Neues Passwort wiederholen",exact=True).fill("ChangedTestPass123!")
            page.get_by_role("button",name="Passwort ändern",exact=True).click()
            page.get_by_text("Passwort geändert. Bitte erneut anmelden.",exact=True).wait_for()
            page.goto(origin+"/launcher.html")
            page.get_by_role("button",name=re.compile("TestNewAdmin")).click()
            page.locator("input[name=password]").fill("ChangedTestPass123!")
            page.get_by_role("button",name="Anmelden",exact=True).click()
            page.wait_for_url(origin+"/#home")
            page.get_by_role("button",name="Benutzerverwaltung").wait_for()
            assert not errors,errors
            browser.close()
            print("Browser smoke passed")
    finally:
        server.terminate()
        server.wait(timeout=10)
