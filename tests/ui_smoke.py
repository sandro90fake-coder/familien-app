#!/usr/bin/env python3
"""UI-Rauchtest (Playwright). Aufruf: python3 tests/ui_smoke.py
Spätere Tasks hängen Testfunktionen an TESTS an; jede läuft mit frischer Seite
in beiden Viewports (iPhone 390x844, iPad 1180x820)."""
import re, functools, http.server, os, socket, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VIEWPORTS = {"phone": (390, 844), "ipad": (1180, 820)}
BASE = None
SELECT = [k for k in os.environ.get("SMOKE_K", "").split(",") if k]   # nur Tests, deren Name einen dieser Teile enthält


def start_server():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a, **k): pass
    handler = functools.partial(H, directory=ROOT)
    class Q(http.server.ThreadingHTTPServer):
        daemon_threads = True
    srv = Q(("127.0.0.1", port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{port}/"


# ---- Helfer (auch für spätere Tasks) ----
def login(page, email="familie@example.com", password="geheim"):
    page.fill('input[type=email]', email)
    page.fill('input[type=password]', password)
    page.click('button:has-text("Anmelden")')


def pick_person(page, key):
    page.click(f'[data-pick="{key}"]')


def open_app(page, seed=None):
    """Seite laden, anmelden, Person S wählen. seed = {collection: [docs]}."""
    if seed is not None:
        import json
        page.add_init_script(f"window.__FAMILY_FB_FAKE_SEED__ = {json.dumps(seed)}")
    page.goto(BASE + "index.html")
    login(page)
    page.wait_for_selector('h1:has-text("Wer bist du?")')
    pick_person(page, "S")


# ---- Tests ----
def test_login_shown(page, vp):
    page.goto(BASE + "index.html")
    page.wait_for_selector('input[type=email]')
    assert page.is_visible('input[type=password]')
    assert page.is_visible('button:has-text("Anmelden")')


def test_login_error(page, vp):
    page.goto(BASE + "index.html")
    login(page, password="falsch")
    page.wait_for_selector('text=Anmeldung fehlgeschlagen. Bitte E-Mail und Passwort prüfen.')


def test_picker_and_shell(page, vp):
    page.goto(BASE + "index.html")
    login(page)
    page.wait_for_selector('h1:has-text("Wer bist du?")')
    assert page.locator('[data-pick]').count() == 4
    pick_person(page, "S")
    page.wait_for_selector('[data-view="heute"]')
    assert page.evaluate("location.hash") == "#/heute"
    assert page.locator('[data-view="heute"] h1').inner_text().strip() != ""
    assert page.evaluate("localStorage.getItem('familie.me')") == "S"
    rail = page.locator('nav[data-nav="rail"]'); bar = page.locator('nav[data-nav="bar"]')
    if vp == "phone":
        assert bar.is_visible() and not rail.is_visible()
        box = bar.bounding_box(); assert box["y"] > 600
    else:
        assert rail.is_visible() and not bar.is_visible()
        assert abs(rail.bounding_box()["width"] - 92) < 2
    nav = rail if vp == "ipad" else bar
    assert nav.locator("a").count() == 5
    nav.locator('a:has-text("Woche")').click()
    page.wait_for_selector('[data-view="woche"]')
    assert page.evaluate("location.hash") == "#/woche"


def test_me_persists_and_switch(page, vp):
    open_app(page)
    page.reload()  # Attrappe vergisst die Anmeldung, die Personenwahl bleibt (localStorage)
    login(page)
    page.wait_for_selector('[data-view="heute"]')
    page.click('[data-action="switch-person"]')
    page.wait_for_selector('h1:has-text("Wer bist du?")')
    assert page.evaluate("localStorage.getItem('familie.me')") is None


def test_unknown_hash(page, vp):
    page.goto(BASE + "index.html#/quatsch")
    login(page); page.wait_for_selector('h1:has-text("Wer bist du?")'); pick_person(page, "C")
    page.wait_for_selector('[data-view="heute"]')
    assert page.evaluate("location.hash") == "#/heute"


TALL = """async () => {
  const m = await import('/js/ui/shell.js');
  m.registerView('woche', () => {
    const d = document.createElement('div'); d.setAttribute('data-view','woche');
    d.innerHTML = '<div style="height:3000px">hoch</div><input id="t" type="text">';
    return d;
  });
}"""


def test_scroll_preserved(page, vp):
    open_app(page)
    page.evaluate(TALL)
    page.evaluate("location.hash = '#/woche'")
    page.wait_for_selector('#t')
    page.evaluate("document.querySelector('.main').scrollTop = 500")
    page.evaluate("window.__fakeFb.set('shopping', 'x1', {name: 'Milch', done: false})")
    page.wait_for_timeout(300)
    top = page.evaluate("document.querySelector('.main').scrollTop")
    assert top == 500, f"scrollTop {top}"


def test_typing_survives_data_change(page, vp):
    open_app(page)
    page.evaluate(TALL)
    page.evaluate("location.hash = '#/woche'")
    page.wait_for_selector('#t')
    page.click('#t'); page.keyboard.type("Hallo")
    page.evaluate("window.__fakeFb.set('shopping', 'x2', {name: 'Brot', done: false})")
    page.wait_for_timeout(300)
    assert page.input_value('#t') == "Hallo"
    assert page.evaluate("document.activeElement.id") == "t"
    page.evaluate("document.activeElement.blur()")  # Redraw nach Blur
    page.wait_for_timeout(300)
    assert page.is_visible('[data-view="woche"]')


def test_route_change_while_focused(page, vp):
    open_app(page)
    page.evaluate(TALL)
    page.evaluate("location.hash = '#/woche'")
    page.wait_for_selector('#t')
    page.click('#t')
    page.evaluate("location.hash = '#/einkauf'")
    page.wait_for_selector('[data-view="einkauf"]')


def test_dialog_defers_then_flushes(page, vp):
    open_app(page)
    page.evaluate("""() => { const d = document.createElement('dialog'); d.id='dlg';
      d.innerHTML='<p>Hallo</p>'; document.body.append(d); d.showModal(); }""")
    page.evaluate("window.__fakeFb.set('shopping', 'x3', {name: 'Käse', done: false})")
    page.wait_for_timeout(200)
    page.evaluate("document.getElementById('dlg').close()")
    page.wait_for_timeout(300)
    assert page.is_visible('[data-view="heute"]')


def test_login_not_rebuilt_on_hashchange(page, vp):
    page.goto(BASE + "index.html")
    page.fill('input[type=email]', "a@b.ch")
    page.evaluate("location.hash = '#/woche'")
    page.wait_for_timeout(300)
    assert page.input_value('input[type=email]') == "a@b.ch"


def test_view_error_fallback(page, vp):
    open_app(page)
    page.evaluate("""async () => { const m = await import('/js/ui/shell.js');
      m.registerView('woche', () => { throw new Error('x'); }); location.hash = '#/woche'; }""")
    page.wait_for_selector('text=Da ist etwas schiefgegangen.')


# ---- Task 6: Heute, Pop-up, Ohne Person, Termin ----
import datetime as _dt


def _iso(days, hh, mm=0):
    d = _dt.datetime.now().replace(hour=hh, minute=mm, second=0, microsecond=0) + _dt.timedelta(days=days)
    return d.isoformat()


def _t6_seed(unassigned=3):
    ev = [
        {"id": "e1", "title": "Zahnarzt", "start": _iso(0, 14), "end": _iso(0, 15), "people": ["N"],
         "source": "invite", "invitedBy": "Sandro", "subject": "Nino: Zahnarzt", "prompted": True, "manual": False},
        {"id": "e2", "title": "Elternabend", "start": _iso(0, 19, 30), "end": _iso(0, 21), "people": ["C", "S"], "prompted": True},
    ]
    names = [("u1", "Fotograf im Kindergarten", 0, 16), ("u2", "Hausarzt", 5, 10), ("u3", "Geburtstag Lea", 6, 14)]
    for i, (id_, t, d, hh) in enumerate(names[:unassigned]):
        ev.append({"id": id_, "title": t, "start": _iso(d, hh), "end": _iso(d, hh + 1), "people": [],
                   "prompted": i != 0, "source": "invite", "invitedBy": "Claudia", "subject": t,
                   "updatedAt": _iso(-1 - i, 8)})
    todos = [{"id": "t1", "title": "Zähne putzen", "people": ["M"], "repeat": {"type": "daily"}, "stars": 1}]
    return {"events": ev, "todos": todos, "shopping": [
        {"id": "s1", "name": "Milch", "done": False}, {"id": "s2", "name": "Brot", "done": False},
        {"id": "s3", "name": "Eier", "done": True}]}


def test_heute_columns_and_banner(page, vp):
    open_app(page, seed=_t6_seed())
    page.wait_for_selector('[data-view="heute"] section[data-person]')
    page.keyboard.press("Escape")  # Pop-up weg (Fotograf ist unaufgefordert)
    page.wait_for_timeout(200)
    cols = page.locator('[data-view="heute"] section[data-person]')
    assert cols.count() == 4
    boxes = [cols.nth(i).bounding_box() for i in range(4)]
    if vp == "ipad":
        assert len({round(b["y"]) for b in boxes}) == 1, boxes
        assert boxes[3]["x"] + boxes[3]["width"] <= 1180
    else:
        assert abs(boxes[0]["width"] - 176) < 4
        assert page.evaluate("(() => { const s = document.querySelector('[data-view=heute] [data-cols]'); return s.scrollWidth > s.clientWidth })()")
    assert page.locator('[data-view="heute"] a[href="#/ohne-person"]:has-text("3 Termine ohne Person")').count() >= 1
    assert page.locator('[data-person="N"]').inner_text().count("Zahnarzt") == 1
    assert page.is_visible('[data-view="heute"] a[href="#/einkauf"]:has-text("Einkauf · 2 offen")')


def test_heute_banner_singular_and_hidden(page, vp):
    open_app(page, seed=_t6_seed(1))
    page.wait_for_selector('dialog[open]')
    page.click('dialog [data-later]')
    page.wait_for_selector('[data-view="ohne-person"]')
    page.evaluate("location.hash = '#/heute'")
    page.wait_for_selector('[data-view="heute"] a:has-text("1 Termin ohne Person")')
    page.evaluate("window.__fakeFb.set('events', 'u1', {people: ['C']}, {merge: true})")
    page.wait_for_timeout(300)
    assert page.locator('[data-view="heute"] a[href="#/ohne-person"]').count() == 0


def test_heute_todo_toggle(page, vp):
    open_app(page, seed=_t6_seed(0))
    page.wait_for_selector('[data-person="M"]')
    item = page.locator('[data-person="M"] [data-todo]:has-text("Zähne putzen")')
    assert item.get_attribute("aria-pressed") == "false"
    item.click()
    page.wait_for_selector('[data-person="M"] [data-todo][aria-pressed="true"]')


def test_popup_assign_nino(page, vp):
    open_app(page, seed=_t6_seed())
    page.wait_for_selector('dialog[open]')
    dlg = page.locator('dialog[open]')
    assert "Fotograf im Kindergarten" in dlg.inner_text()
    assert "Einladung von Claudia" in dlg.inner_text()
    if vp == "phone":
        b = dlg.bounding_box(); assert b["y"] + b["height"] > 800  # Blatt unten
    else:
        b = dlg.bounding_box(); assert 200 < b["x"] < 700 and b["y"] > 50
    dlg.locator('[data-pick="N"]').click()
    page.wait_for_selector('dialog[open]', state="detached")
    page.wait_for_selector('[data-person="N"]:has-text("Fotograf im Kindergarten")')
    assert page.locator('[data-person="C"]').inner_text().count("Fotograf") == 0
    page.wait_for_selector('a:has-text("2 Termine ohne Person")')


def test_popup_later_and_undo(page, vp):
    open_app(page, seed=_t6_seed())
    page.wait_for_selector('dialog[open]')
    page.click('dialog [data-later]')
    page.wait_for_selector('dialog[open]', state="detached")
    page.wait_for_selector('[data-view="ohne-person"]')
    assert page.evaluate("location.hash") == "#/ohne-person"
    assert page.locator('[data-view="ohne-person"] [data-unassigned]').count() == 3
    assert "Tipp: Steht der Name am Anfang des Betreffs" in page.inner_text('[data-view="ohne-person"]')
    card = page.locator('[data-unassigned="u1"]')
    card.locator('[data-pick="M"]').click()
    page.wait_for_selector('[data-assigned="u1"]')
    assert page.locator('[data-view="ohne-person"] [data-unassigned]').count() == 2
    page.click('[data-assigned="u1"] button:has-text("Rückgängig")')
    page.wait_for_selector('[data-unassigned="u1"]')
    assert page.locator('[data-assigned="u1"]').count() == 0
    # Rückgängig stellt people:[] her; prompted bleibt true, also kein neues Pop-up
    page.wait_for_timeout(300)
    assert page.locator('dialog[open]').count() == 0


def test_ohne_person_empty(page, vp):
    open_app(page, seed=_t6_seed(0))
    page.evaluate("location.hash = '#/ohne-person'")
    page.wait_for_selector('text=Alles zugewiesen')


def test_termin_detail_toggles(page, vp):
    open_app(page, seed=_t6_seed())
    page.wait_for_selector('dialog[open]')          # Pop-up erscheint nach dem ersten Snapshot
    page.keyboard.press("Escape")
    page.wait_for_selector('dialog[open]', state="detached")
    page.evaluate("location.hash = '#/termin/e1'")
    page.wait_for_selector('[data-view="termin"] h1:has-text("Zahnarzt")')
    txt = page.inner_text('[data-view="termin"]')
    assert "Aus Einladung von Sandro" in txt and "Betreff «Nino: Zahnarzt»" in txt
    assert "Was du hier einstellst, hat Vorrang vor dem Betreff." in txt
    assert page.get_attribute('[data-view="termin"] [data-toggle="N"]', "aria-pressed") == "true"
    page.click('[data-view="termin"] [data-toggle="M"]')
    page.wait_for_selector('[data-toggle="M"][aria-pressed="true"]')
    page.click('[data-view="termin"] [data-toggle="N"]')
    page.wait_for_selector('[data-toggle="N"][aria-pressed="false"]')
    page.click('[data-view="termin"] [data-all]')
    page.wait_for_selector('[data-toggle="C"][aria-pressed="true"]')
    for k in "CSMN":
        assert page.get_attribute(f'[data-toggle="{k}"]', "aria-pressed") == "true"
    page.click('[data-view="termin"] a:has-text("Heute")')
    page.wait_for_selector('[data-view="heute"]')


def test_termin_unknown(page, vp):
    open_app(page, seed=_t6_seed(0))
    page.evaluate("location.hash = '#/termin/nix'")
    page.wait_for_selector('text=Termin nicht gefunden')


def test_all_todo_toggle_across_columns(page, vp):
    seed = _t6_seed(0)
    seed["todos"] = [{"id": "ta", "title": "Aufräumen", "people": ["ALL"], "repeat": {"type": "daily"}, "stars": 1}]
    open_app(page, seed=seed)
    page.wait_for_selector('[data-person="N"] [data-todo="ta"]')
    page.click('[data-person="N"] [data-todo="ta"]')
    for k in "CSMN":
        page.wait_for_selector(f'[data-person="{k}"] [data-todo="ta"][aria-pressed="true"]')
    page.click('[data-person="C"] [data-todo="ta"]')
    for k in "CSMN":
        page.wait_for_selector(f'[data-person="{k}"] [data-todo="ta"][aria-pressed="false"]')
    assert page.evaluate("window.__fakeFb.snapshot('todoDone').length") == 0


# ---- Task 7: Woche + Stundenpläne ----
def _day(days):
    return (_dt.date.today() + _dt.timedelta(days=days)).isoformat()


def _t7_seed():
    seed = _t6_seed(0)
    seed["events"] = [
        {"id": "e1", "title": "Zahnarzt", "start": _iso(0, 14), "end": _iso(0, 15), "people": ["N"], "prompted": True},
        {"id": "e2", "title": "Familienessen", "start": _iso(0, 18), "end": _iso(0, 20), "people": ["C", "S", "M", "N"], "prompted": True},
    ]
    seed["todos"] = []
    seed["schedules"] = [
        {"id": "p1", "kid": "M", "name": "Herbst", "from": _day(-60), "to": _day(30),
         "blocks": {"mo": [{"start": "08:00", "end": "11:45", "label": "Schule"}], "di": [], "mi": [], "do": [], "fr": []}},
        {"id": "p0", "kid": "M", "name": "Sommer", "from": _day(-300), "to": _day(-61), "blocks": {"mo": [], "di": [], "mi": [], "do": [], "fr": []}},
    ]
    return seed


def _local(v):
    d = v if isinstance(v, _dt.datetime) else _dt.datetime.fromisoformat(v.replace("Z", "+00:00"))
    return d.astimezone()


def _goto(page, hash_):
    page.evaluate(f"location.hash = '{hash_}'")


def test_woche_layout(page, vp):
    open_app(page, seed=_t7_seed())
    _goto(page, "#/woche")
    page.wait_for_selector('[data-view="woche"]')
    head = page.inner_text('[data-view="woche"] h1')
    assert re.search(r"\d+\. – \d+\. \w+|\d+\. \w+ – \d+\. \w+", head), head
    if vp == "ipad":
        assert page.locator('[data-view="woche"] table[data-week] tbody tr').count() == 5
        assert [page.get_attribute(f'[data-row="{k}"]', "data-row") for k in ("ALL", "C", "S", "M", "N")] == ["ALL", "C", "S", "M", "N"]
        assert page.locator('table[data-week] thead th').count() == 8
        assert page.locator('table[data-week] th[data-today]').count() == 1
        assert page.locator('[data-row="N"] a:has-text("Zahnarzt")').count() == 1
        assert page.locator('[data-row="ALL"] a:has-text("Familienessen")').count() == 1
        assert page.locator('table[data-week] td[data-today]').count() == 5
    else:
        assert page.locator('table[data-week]').count() == 0
        assert page.locator('[data-view="woche"] [data-weeklist] [data-day]').count() == 7
        assert page.locator('[data-weeklist] [data-day][data-today]').count() == 1
        assert page.locator('[data-weeklist] [data-day][data-today] a:has-text("Zahnarzt")').count() == 1
    # Wochen wechseln
    page.click('[data-week-next]')
    page.wait_for_function("h => document.querySelector('[data-view=woche] h1').innerText !== h", arg=head)
    assert page.locator('[data-today]').count() == 0
    assert page.locator('a:has-text("Zahnarzt")').count() == 0
    page.click('[data-week-today]')
    page.wait_for_selector('a:has-text("Zahnarzt")')
    assert page.inner_text('[data-view="woche"] h1') == head
    page.click('[data-week-prev]')
    page.wait_for_function("h => document.querySelector('[data-view=woche] h1').innerText !== h", arg=head)
    page.click('[data-week-today]')
    page.click('a:has-text("Zahnarzt")')
    page.wait_for_selector('[data-view="termin"] h1:has-text("Zahnarzt")')
    assert page.evaluate("location.hash") == "#/termin/e1"


def _open_plan(page, kid="M"):
    _goto(page, "#/woche")
    page.click('[data-view="woche"] a:has-text("Stundenpläne")')
    page.wait_for_selector('[data-view="plan"]')
    page.click(f'[data-kid="{kid}"]')
    page.wait_for_selector(f'[data-kid="{kid}"][aria-pressed="true"]')


def test_plan_list_and_status(page, vp):
    open_app(page, seed=_t7_seed())
    _open_plan(page)
    txt = page.inner_text('[data-plan="p1"]')
    assert "Herbst" in txt and "Aktiv" in txt, txt
    assert "Abgelaufen" in page.inner_text('[data-plan="p0"]')
    assert page.locator('[data-plan]').count() == 2
    assert page.input_value('[data-f="name"]') == "Herbst"
    assert page.locator('[data-block-day]').count() == 5
    assert page.locator('[data-block-day="mo"] [data-block]:has-text("Schule")').count() == 1
    page.click('[data-kid="N"]')
    page.wait_for_selector('[data-kid="N"][aria-pressed="true"]')
    assert page.locator('[data-plan]').count() == 0


def test_plan_add_block_shows_in_week(page, vp):
    open_app(page, seed=_t7_seed())
    _open_plan(page)
    page.click('[data-block-day="di"] [data-add-block]')
    page.fill('[data-block-day="di"] [data-b="start"]', "14:00")
    page.fill('[data-block-day="di"] [data-b="end"]', "15:30")
    page.fill('[data-block-day="di"] [data-b="label"]', "Turnen")
    page.click('[data-block-day="di"] [data-block-save]')
    page.wait_for_selector('[data-block-day="di"] [data-block]:has-text("Turnen")')
    plans = page.evaluate("window.__fakeFb.snapshot('schedules')")
    p1 = [p for p in plans if p["id"] == "p1"][0]
    assert p1["blocks"]["di"] == [{"start": "14:00", "end": "15:30", "label": "Turnen"}], p1
    _goto(page, "#/woche")
    page.wait_for_selector('[data-view="woche"]')
    assert "Turnen" in page.inner_text('[data-view="woche"]')
    assert "Schule" in page.inner_text('[data-view="woche"]')
    # entfernen
    page.click('a:has-text("Stundenpläne")')
    page.click('[data-kid="M"]')
    page.click('[data-block-day="di"] [data-block]:has-text("Turnen") [data-remove]')
    page.wait_for_selector('[data-block-day="di"] [data-block]', state="detached")


def test_plan_block_validation(page, vp):
    open_app(page, seed=_t7_seed())
    _open_plan(page)
    d = '[data-block-day="mi"]'
    page.click(f'{d} [data-add-block]')
    page.fill(f'{d} [data-b="start"]', "10:00"); page.fill(f'{d} [data-b="end"]', "09:00"); page.fill(f'{d} [data-b="label"]', "X")
    page.click(f'{d} [data-block-save]')
    page.wait_for_selector(f'{d} :text("Ende muss nach dem Start liegen")')
    page.fill(f'{d} [data-b="end"]', "11:00"); page.fill(f'{d} [data-b="label"]', "  ")
    page.click(f'{d} [data-block-save]')
    page.wait_for_selector(f'{d} :text("Bitte Bezeichnung eingeben")')
    plans = page.evaluate("window.__fakeFb.snapshot('schedules')")
    assert [p for p in plans if p["id"] == "p1"][0]["blocks"]["mi"] == []


def test_plan_range_validation(page, vp):
    open_app(page, seed=_t7_seed())
    _open_plan(page)
    page.fill('[data-f="from"]', _day(60)); page.press('[data-f="from"]', "Tab")
    page.wait_for_selector('text=Ende muss nach dem Start liegen')
    plans = page.evaluate("window.__fakeFb.snapshot('schedules')")
    assert [p for p in plans if p["id"] == "p1"][0]["from"] == _day(-60)
    page.fill('[data-f="name"]', "Herbst 2026"); page.press('[data-f="name"]', "Tab")
    page.wait_for_function("window.__fakeFb.snapshot('schedules').some(p => p.name === 'Herbst 2026')")


def test_plan_new_semester(page, vp):
    open_app(page, seed=_t7_seed())
    _open_plan(page)
    page.click('[data-new-plan]')
    page.wait_for_selector('[data-plan]:has-text("Neues Semester")')
    assert "Entwurf · startet automatisch" in page.inner_text('[data-plan]:has-text("Neues Semester")')
    assert page.locator('[data-plan]').count() == 3
    assert page.input_value('[data-f="name"]') == "Neues Semester"
    assert page.input_value('[data-f="from"]') == _day(31)
    to = page.input_value('[data-f="to"]'); assert to > _day(31)
    assert page.locator('[data-block-day="mo"] [data-block]:has-text("Schule")').count() == 1
    new = [p for p in page.evaluate("window.__fakeFb.snapshot('schedules')") if p["name"] == "Neues Semester"]
    assert len(new) == 1 and new[0]["kid"] == "M" and new[0]["blocks"]["mo"][0]["label"] == "Schule"
    # kopierte Blöcke sind unabhängig vom Original
    page.click('[data-block-day="mo"] [data-block] [data-remove]')
    page.wait_for_selector('[data-block-day="mo"] [data-block]', state="detached")
    orig = [p for p in page.evaluate("window.__fakeFb.snapshot('schedules')") if p["id"] == "p1"][0]
    assert len(orig["blocks"]["mo"]) == 1


def test_plan_new_semester_empty(page, vp):
    open_app(page, seed=_t7_seed())
    _open_plan(page, "N")
    page.click('[data-new-plan]')
    page.wait_for_selector('[data-plan]:has-text("Neues Semester")')
    assert page.input_value('[data-f="from"]') == _day(0)
    assert page.locator('[data-block]').count() == 0


def _new_event(page, title, who, allday=False, frm=None, to=None):
    page.click('[data-new-event]')
    page.wait_for_selector('dialog[open] [data-f="title"]')
    page.fill('dialog [data-f="title"]', title)
    if allday:
        page.check('dialog [data-f="allday"]')
    if frm: page.fill('dialog [data-f="from"]', frm)
    if to: page.fill('dialog [data-f="to"]', to)
    for k in who:
        page.click(f'dialog [data-who="{k}"]')


def test_new_event_dialog_creates(page, vp):
    open_app(page, seed=_t7_seed())
    _goto(page, "#/woche")
    page.wait_for_selector('[data-view="woche"]')
    _new_event(page, "Schwimmen", "")
    assert page.input_value('dialog [data-f="from"]') == "09:00" and page.input_value('dialog [data-f="to"]') == "10:00"
    assert page.input_value('dialog [data-f="date"]') == _day(0)
    page.click('dialog [data-save]')
    page.wait_for_selector('text=Bitte mindestens eine Person wählen')
    page.fill('dialog [data-f="to"]', "08:00"); page.click('dialog [data-who="M"]')
    page.click('dialog [data-save]')
    page.wait_for_selector('text=Ende muss nach dem Start liegen')
    page.fill('dialog [data-f="to"]', "10:30")
    page.click('dialog [data-save]')
    page.wait_for_selector('dialog', state="detached")
    page.wait_for_selector('[data-view="woche"] a:has-text("Schwimmen")')
    ev = [e for e in page.evaluate("window.__fakeFb.snapshot('events')") if e["title"] == "Schwimmen"][0]
    assert ev["people"] == ["M"] and ev["source"] == "app" and ev["manual"] is True and ev["prompted"] is True and ev["deleted"] is False and ev["allDay"] is False
    assert _local(ev["start"]).strftime("%H:%M") == "09:00" and _local(ev["end"]).strftime("%H:%M") == "10:30"


def test_new_event_cancel_and_all_people(page, vp):
    open_app(page, seed=_t7_seed())
    _goto(page, "#/woche")
    _new_event(page, "Abbruch", "")
    page.click('dialog [data-cancel]')
    page.wait_for_selector('dialog', state="detached")
    page.click('[data-new-event]')
    page.click('dialog [data-who="ALL"]')
    for k in "CSMN":
        assert page.get_attribute(f'dialog [data-who="{k}"]', "aria-pressed") == "true"
    page.fill('dialog [data-f="title"]', "Ausflug"); page.click('dialog [data-save]')
    page.wait_for_selector('dialog', state="detached")
    ev = [e for e in page.evaluate("window.__fakeFb.snapshot('events')") if e["title"] == "Ausflug"][0]
    assert sorted(ev["people"]) == ["C", "M", "N", "S"]
    assert not [e for e in page.evaluate("window.__fakeFb.snapshot('events')") if e["title"] == "Abbruch"]


def test_new_event_allday_spans_only_its_day(page, vp):
    open_app(page, seed=_t7_seed())
    _goto(page, "#/woche")
    _new_event(page, "Schulreise", "N", allday=True)
    assert not page.is_visible('dialog [data-f="from"]')
    page.click('dialog [data-save]')
    page.wait_for_selector('dialog', state="detached")
    page.wait_for_selector('a:has-text("Schulreise")')
    assert page.locator('a:has-text("Schulreise")').count() == 1
    ev = [e for e in page.evaluate("window.__fakeFb.snapshot('events')") if e["title"] == "Schulreise"][0]
    s, e = _local(ev["start"]), _local(ev["end"])
    assert ev["allDay"] is True and (s.hour, s.minute) == (0, 0) and (e.hour, e.minute) == (0, 0)
    assert e.date() == s.date() + _dt.timedelta(days=1)
    assert page.locator('[data-view="woche"] a:has-text("Schulreise")').count() == 1


def _shop_seed():
    return {"shopping": [
        {"id": "a", "name": "Milch", "done": False, "by": "C", "createdAt": _dt.datetime(2026, 12, 1, 8, 0).isoformat()},
        {"id": "b", "name": "Brot", "done": False, "by": "S", "createdAt": _dt.datetime(2026, 12, 2, 8, 0).isoformat()},
        {"id": "c", "name": "Eier", "done": True, "by": "S", "createdAt": _dt.datetime(2026, 12, 1, 7, 0).isoformat(), "updatedAt": _dt.datetime(2026, 12, 3, 9, 0).isoformat()},
        {"id": "d", "name": "Kaffee", "done": True, "by": "Q", "createdAt": _dt.datetime(2026, 12, 1, 7, 5).isoformat(), "updatedAt": _dt.datetime(2026, 12, 4, 9, 0).isoformat()},
    ]}


def _open_names(page):
    return page.locator('[data-open] [data-item] .sh-n').all_inner_texts()


def _basket_names(page):
    return page.locator('[data-basket] [data-item] .sh-n').all_inner_texts()


def test_einkauf_list_and_avatars(page, vp):
    open_app(page, seed=_shop_seed())
    _goto(page, "#/einkauf")
    page.wait_for_selector('[data-view="einkauf"]')
    assert page.inner_text('[data-view="einkauf"] h1') == "Einkauf"
    assert "2 offen · für alle sichtbar" in page.inner_text('[data-view="einkauf"] .kicker')
    assert page.get_attribute('[data-f="new"]', "placeholder") == "Artikel hinzufügen …"
    assert page.locator('label:has-text("Neuer Artikel")').count() == 1
    assert _open_names(page) == ["Milch", "Brot"]
    assert page.locator('[data-open] [data-item]:has-text("Milch") .avatar').get_attribute("aria-label") == "Claudia"
    assert _basket_names(page) == ["Kaffee", "Eier"]
    assert page.locator('[data-basket] [data-item]:has-text("Kaffee") .avatar').count() == 0
    assert page.is_visible('[data-clear]')


def test_einkauf_add_enter_plus_empty_focus(page, vp):
    open_app(page, seed=_shop_seed())
    _goto(page, "#/einkauf")
    page.wait_for_selector('[data-f="new"]')
    page.click('[data-f="new"]'); page.keyboard.type("   "); page.keyboard.press("Enter")
    page.click('button[aria-label="Hinzufügen"]')
    page.wait_for_timeout(200)
    assert [x for x in page.evaluate("window.__fakeFb.snapshot('shopping')")].__len__() == 4
    page.fill('[data-f="new"]', "  Bananen  "); page.keyboard.press("Enter")
    page.wait_for_function("document.querySelectorAll('[data-open] [data-item]').length === 3")
    assert _open_names(page)[-1] == "Bananen"
    page.wait_for_function("document.activeElement && document.activeElement.dataset.f === 'new'")
    assert page.input_value('[data-f="new"]') == ""
    page.keyboard.type("Äpfel"); page.keyboard.press("Enter")
    page.wait_for_function("document.querySelectorAll('[data-open] [data-item]').length === 4")
    page.wait_for_function("document.activeElement && document.activeElement.dataset.f === 'new'")
    page.fill('[data-f="new"]', "Käse"); page.click('button[aria-label="Hinzufügen"]')
    page.wait_for_function("document.querySelectorAll('[data-open] [data-item]').length === 5")
    new = [d for d in page.evaluate("window.__fakeFb.snapshot('shopping')") if d["name"] == "Bananen"][0]
    assert new["by"] == "S" and new["done"] is False and new.get("createdAt")
    assert "5 offen" in page.inner_text('[data-view="einkauf"] .kicker')


def test_einkauf_toggle_and_clear(page, vp):
    open_app(page, seed=_shop_seed())
    _goto(page, "#/einkauf")
    page.click('[data-open] [data-item]:has-text("Milch")')
    page.wait_for_function("document.querySelectorAll('[data-basket] [data-item]').length === 3")
    assert _basket_names(page)[0] == "Milch" and _open_names(page) == ["Brot"]
    page.click('[data-basket] [data-item]:has-text("Milch")')
    page.wait_for_function("document.querySelectorAll('[data-open] [data-item]').length === 2")
    assert _open_names(page) == ["Milch", "Brot"]
    page.click('[data-clear]')
    page.wait_for_function("document.querySelectorAll('[data-basket] [data-item]').length === 0")
    assert sorted(d["name"] for d in page.evaluate("window.__fakeFb.snapshot('shopping')")) == ["Brot", "Milch"]
    assert not page.is_visible('[data-clear]')


def test_einkauf_empty_and_xss(page, vp):
    open_app(page, seed={"shopping": [{"id": "x", "name": "<b>fett</b>", "done": False, "by": "S", "createdAt": _dt.datetime(2026, 12, 1).isoformat()}]})
    _goto(page, "#/einkauf")
    page.wait_for_selector('[data-open] [data-item]')
    assert page.inner_text('[data-open] .sh-n') == "<b>fett</b>" and page.locator('[data-open] b').count() == 0
    page.click('[data-open] [data-item]')
    page.wait_for_selector('[data-empty]:has-text("Alles eingekauft")')


# ---- Task 9: To-dos ----
def _todos(page):
    return page.evaluate("window.__fakeFb.snapshot('todos')")


def _t9_seed():
    today = _dt.date.today().isoformat()
    return {"todos": [
        {"id": "g1", "title": "Wohnung aufräumen", "people": ["ALL"], "repeat": {"type": "weekly", "weekdays": [6]}, "stars": 0},
        {"id": "e1", "title": "Kita-Rechnung", "people": ["C"], "repeat": {"type": "monthly", "dayOfMonth": 25}, "stars": 0},
        {"id": "e2", "title": "Altpapier", "people": ["S", "C"], "repeat": {"type": "daily"}, "stars": 0},
        {"id": "e3", "title": "Geschenk", "people": ["C"], "repeat": {"type": "none"}, "due": "2099-12-20", "stars": 0},
        {"id": "k1", "title": "Zähne putzen", "people": ["M", "N"], "repeat": {"type": "daily"}, "stars": 1, "icon": "zaehne"},
        {"id": "k2", "title": "Tisch decken", "people": ["N"], "repeat": {"type": "weekly", "weekdays": [1, 3]}, "stars": 2},
        {"id": "z1", "title": "Archiviert", "people": ["C"], "repeat": {"type": "daily"}, "stars": 0, "archived": True},
    ]}


def _open_todos(page, seed=None):
    open_app(page, seed=seed if seed is not None else {})
    _goto(page, "#/todos")
    page.wait_for_selector('[data-view="todos"]')


def _new_todo(page):
    page.click('[data-new-todo]')
    page.wait_for_selector('dialog.todo-ed[open]')


def test_todos_groups_and_rows(page, vp):
    _open_todos(page, _t9_seed())
    assert page.inner_text('[data-view="todos"] h1') == "To-dos"
    groups = page.locator('[data-group]').evaluate_all("els => els.map(e => e.dataset.group)")
    assert groups == ["Für alle", "Eltern", "Kinder"], groups
    names = lambda g: page.locator(f'[data-group="{g}"] [data-todo-row] .td-t').all_inner_texts()
    assert names("Für alle") == ["Wohnung aufräumen"]
    assert names("Eltern") == ["Altpapier", "Geschenk", "Kita-Rechnung"]
    assert names("Kinder") == ["Tisch decken", "Zähne putzen"]
    assert page.locator('text=Archiviert').count() == 0
    txt = lambda i: page.inner_text(f'[data-todo-row="{i}"] .td-s')
    assert txt("g1") == "Jeden Sa"
    assert txt("e1") == "Jeden Monat am 25."
    assert txt("e2") == "Täglich"
    assert txt("e3") == "Einmal · bis 20. Dezember"
    assert txt("k2") == "Jeden Mo, Mi"
    assert page.locator('[data-todo-row="g1"] .td-all').inner_text() == "Alle"
    assert page.locator('[data-todo-row="k1"] .td-stars').inner_text() == "1 ★"
    assert page.locator('[data-todo-row="e1"] .td-stars').count() == 0
    assert page.locator('[data-todo-row="k1"] .avatar').count() == 2


def test_todos_check_today(page, vp):
    _open_todos(page, _t9_seed())
    assert page.locator('[data-todo-row="e1"] [data-todo-check]').count() == 0   # nicht fällig
    assert page.locator('[data-todo-row="e3"] [data-todo-check]').count() == 1   # einmalig mit «Bis»: ab Anlage fällig
    page.click('[data-todo-row="e2"] [data-todo-check]')
    page.wait_for_selector('[data-todo-row="e2"] [data-todo-check][aria-pressed="true"]')
    done = page.evaluate("window.__fakeFb.snapshot('todoDone')")
    assert len(done) == 1 and done[0]["todoId"] == "e2" and done[0]["person"] == "S"   # me = S
    assert page.locator('dialog[open]').count() == 0                                   # kein Editor
    page.click('[data-todo-row="e2"] [data-todo-check]')
    page.wait_for_selector('[data-todo-row="e2"] [data-todo-check][aria-pressed="false"]')
    assert page.evaluate("window.__fakeFb.snapshot('todoDone').length") == 0
    page.click('[data-todo-row="k1"] [data-todo-check]')       # me=S nicht dabei, M und N: Auswahl
    page.wait_for_selector('dialog.td-choose[open]')
    page.click('dialog.td-choose [data-choose="M"]')
    page.wait_for_selector('dialog.td-choose', state="detached")
    assert page.evaluate("window.__fakeFb.snapshot('todoDone')")[0]["person"] == "M"


def _fill_title(page, t):
    page.fill('dialog.todo-ed [data-f="title"]', t)


def _who(page, k):
    page.click(f'dialog.todo-ed [data-who="{k}"]')


def test_todo_create_monthly_with_kid_stars_icon(page, vp):
    _open_todos(page)
    _new_todo(page)
    assert page.locator('dialog.todo-ed [data-stars]').count() == 0      # keine Person
    _fill_title(page, "Krankenkasse bezahlen")
    _who(page, "C")
    assert page.locator('dialog.todo-ed [data-stars]').count() == 0      # nur Erwachsene
    assert page.locator('dialog.todo-ed [data-icons]').count() == 0
    page.click('dialog.todo-ed [data-rep="monthly"]')
    page.fill('dialog.todo-ed [data-f="dom"]', "1")
    assert "Jeden Monat am 1." in page.inner_text('dialog.todo-ed')
    _who(page, "N")
    page.wait_for_selector('dialog.todo-ed [data-stars]')
    page.click('dialog.todo-ed [data-star="3"]')
    assert page.locator('dialog.todo-ed [data-icon]').count() == 10
    page.click('dialog.todo-ed [data-icon="zaehne"]')
    page.click('dialog.todo-ed [data-save]')
    page.wait_for_selector('dialog.todo-ed', state="detached")
    t = _todos(page)
    assert len(t) == 1
    t = t[0]
    assert t["title"] == "Krankenkasse bezahlen" and t["people"] == ["C", "N"]
    assert t["repeat"]["type"] == "monthly" and t["repeat"]["dayOfMonth"] == 1
    assert t["stars"] == 3 and t["icon"] == "zaehne" and not t.get("archived") and t["createdAt"]
    page.wait_for_selector('[data-group="Kinder"] [data-todo-row]:has-text("Krankenkasse bezahlen")')


def test_todo_validation_and_weekly(page, vp):
    _open_todos(page)
    _new_todo(page)
    page.click('dialog.todo-ed [data-save]')
    assert page.inner_text('dialog.todo-ed [data-f="error"]') == "Bitte Titel eingeben"
    _fill_title(page, "Blumen")
    page.click('dialog.todo-ed [data-save]')
    assert page.inner_text('dialog.todo-ed [data-f="error"]') == "Bitte mindestens eine Person wählen"
    _who(page, "S")
    page.click('dialog.todo-ed [data-rep="weekly"]')
    page.click('dialog.todo-ed [data-save]')
    assert page.inner_text('dialog.todo-ed [data-f="error"]') == "Bitte mindestens einen Wochentag wählen"
    page.click('dialog.todo-ed [data-wd="2"]')
    page.click('dialog.todo-ed [data-wd="5"]')
    page.click('dialog.todo-ed [data-save]')
    page.wait_for_selector('dialog.todo-ed', state="detached")
    t = _todos(page)[0]
    assert t["repeat"] == {"type": "weekly", "weekdays": [2, 5]} and t["stars"] == 0


def test_todo_monthly_day_validation(page, vp):
    _open_todos(page)
    _new_todo(page)
    _fill_title(page, "Miete"); _who(page, "S")
    page.click('dialog.todo-ed [data-rep="monthly"]')
    page.fill('dialog.todo-ed [data-f="dom"]', "")
    page.click('dialog.todo-ed [data-save]')
    assert "Tag" in page.inner_text('dialog.todo-ed [data-f="error"]')
    page.fill('dialog.todo-ed [data-f="dom"]', "32")
    page.click('dialog.todo-ed [data-save]')
    assert "Tag" in page.inner_text('dialog.todo-ed [data-f="error"]')
    assert _todos(page) == []


def test_todo_all_and_stars_rules(page, vp):
    _open_todos(page)
    _new_todo(page)
    _fill_title(page, "Alle zusammen")
    _who(page, "M")
    page.wait_for_selector('dialog.todo-ed [data-stars]')
    page.click('dialog.todo-ed [data-star="2"]')
    _who(page, "ALL")                                   # Alle löscht die anderen
    assert page.locator('dialog.todo-ed [data-who="M"][aria-pressed="true"]').count() == 0
    assert page.locator('dialog.todo-ed [data-who="ALL"][aria-pressed="true"]').count() == 1
    assert page.locator('dialog.todo-ed [data-stars]').count() == 0
    _who(page, "C")                                     # Person löscht Alle
    assert page.locator('dialog.todo-ed [data-who="ALL"][aria-pressed="true"]').count() == 0
    _who(page, "ALL")
    page.click('dialog.todo-ed [data-save]')
    page.wait_for_selector('dialog.todo-ed', state="detached")
    t = _todos(page)[0]
    assert t["people"] == ["ALL"] and t["stars"] == 0
    page.wait_for_selector('[data-group="Für alle"] [data-todo-row]:has-text("Alle zusammen")')


def test_todo_once_with_due(page, vp):
    _open_todos(page)
    _new_todo(page)
    _fill_title(page, "Geschenk"); _who(page, "C")
    page.fill('dialog.todo-ed [data-f="due"]', "2099-12-20")
    page.click('dialog.todo-ed [data-save]')
    page.wait_for_selector('dialog.todo-ed', state="detached")
    t = _todos(page)[0]
    assert t["repeat"]["type"] == "none" and t["due"] == "2099-12-20"
    page.wait_for_selector('[data-todo-row] .td-s:has-text("Einmal · bis 20. Dezember")')


def test_todo_cancel(page, vp):
    _open_todos(page)
    _new_todo(page)
    _fill_title(page, "Nichts"); _who(page, "C")
    page.click('dialog.todo-ed [data-cancel]')
    page.wait_for_selector('dialog.todo-ed', state="detached")
    assert _todos(page) == []


def test_todo_edit_and_delete(page, vp):
    _open_todos(page, _t9_seed())
    page.click('[data-todo-row="k2"] .td-t')
    page.wait_for_selector('dialog.todo-ed[open]')
    assert page.input_value('dialog.todo-ed [data-f="title"]') == "Tisch decken"
    assert page.locator('dialog.todo-ed [data-who="N"][aria-pressed="true"]').count() == 1
    assert page.locator('dialog.todo-ed [data-rep="weekly"][aria-pressed="true"]').count() == 1
    assert page.locator('dialog.todo-ed [data-wd="3"][aria-pressed="true"]').count() == 1
    assert page.locator('dialog.todo-ed [data-star="2"][aria-pressed="true"]').count() == 1
    _fill_title(page, "Tisch abräumen")
    page.click('dialog.todo-ed [data-rep="daily"]')
    page.click('dialog.todo-ed [data-save]')
    page.wait_for_selector('dialog.todo-ed', state="detached")
    t = [x for x in _todos(page) if x["id"] == "k2"][0]
    assert t["title"] == "Tisch abräumen" and t["repeat"]["type"] == "daily" and t["stars"] == 2
    assert len(_todos(page)) == 7
    page.wait_for_selector('[data-todo-row="k2"] .td-s:has-text("Täglich")')
    # Löschen mit Bestätigung im Dialog
    page.click('[data-todo-row="k2"] .td-t')
    page.wait_for_selector('dialog.todo-ed[open]')
    page.click('dialog.todo-ed [data-delete]')
    assert "To-do löschen?" in page.inner_text('dialog.todo-ed')
    page.click('dialog.todo-ed [data-confirm-no]')
    assert page.locator('dialog.todo-ed[open]').count() == 1
    assert [x for x in _todos(page) if x["id"] == "k2"][0].get("archived") is not True
    page.click('dialog.todo-ed [data-delete]')
    page.click('dialog.todo-ed [data-confirm-yes]')
    page.wait_for_selector('dialog.todo-ed', state="detached")
    assert [x for x in _todos(page) if x["id"] == "k2"][0]["archived"] is True
    page.wait_for_selector('[data-todo-row="k2"]', state="detached")


def test_todo_no_delete_when_new_and_xss(page, vp):
    _open_todos(page, {"todos": [{"id": "x", "title": "<b>fett</b>", "people": ["C"], "repeat": {"type": "daily"}, "stars": 0}]})
    assert page.inner_text('[data-todo-row="x"] .td-t') == "<b>fett</b>" and page.locator('[data-view="todos"] b').count() == 0
    _new_todo(page)
    assert page.locator('dialog.todo-ed [data-delete]').count() == 0

# ---- Task 10: Kinder-Modus, Schatztruhen, Truhen einrichten ----
OFFLINE_MSG = "Dafür braucht es Internet"


def _t10_seed(m_stars=0, n_stars=4, chests_n=None):
    kids = [{"id": "M", "stars": m_stars}, {"id": "N", "stars": n_stars}]
    if chests_n:
        kids[1]["chests"] = chests_n
    return {"kids": kids, "todos": [
        {"id": "k1", "title": "Zähne putzen", "people": ["M", "N"], "repeat": {"type": "daily"}, "stars": 1, "icon": "zaehne"},
        {"id": "k2", "title": "Spezialaufgabe", "people": ["N"], "repeat": {"type": "daily"}, "stars": 2},
        {"id": "k3", "title": "Nur Mauro", "people": ["M"], "repeat": {"type": "daily"}, "stars": 1, "icon": "bett"},
        {"id": "e1", "title": "Erwachsenen-Ding", "people": ["C"], "repeat": {"type": "daily"}, "stars": 0},
    ]}


def _kid_doc(page, kid):
    return page.evaluate(f"window.__fakeFb.snapshot('kids').find(k => k.id === '{kid}')")


def _hold(page, selector, ms):
    box = page.locator(selector).bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down(); page.wait_for_timeout(ms); page.mouse.up()


def _open_kinder(page, seed, kid="N"):
    open_app(page, seed=seed)
    page.evaluate(f"localStorage.setItem('familie.kid', '{kid}')")
    _goto(page, "#/kinder")
    page.wait_for_selector('[data-view="kinder"]')


def test_kinder_fullscreen_switch_tiles(page, vp):
    _open_kinder(page, _t10_seed(), kid="N")
    assert page.locator("nav").count() == 0
    assert page.locator('[data-action="switch-person"]').count() == 0
    assert page.inner_text('[data-view="kinder"] h1').strip() == "Hallo Nino!"
    assert page.locator('[data-tile]').count() == 2
    assert page.locator('[data-tile="k1"] svg').count() >= 1
    assert "Zähne putzen" in page.inner_text('[data-tile="k1"]')
    assert "Spezialaufgabe" in page.inner_text('[data-tile="k2"]')
    cols = page.evaluate("getComputedStyle(document.querySelector('[data-tiles]')).gridTemplateColumns.split(' ').length")
    assert cols == (2 if vp == "phone" else 4), cols
    page.click('[data-kid="M"]')
    page.wait_for_selector('h1:has-text("Hallo Mauro!")')
    assert page.evaluate("localStorage.getItem('familie.kid')") == "M"
    assert page.locator('[data-tile]').count() == 2
    assert page.locator('[data-tile="k3"]').count() == 1
    page.reload(); login(page)
    page.wait_for_selector('[data-view="kinder"] h1:has-text("Hallo Mauro!")')
    assert page.inner_text('[data-stars]').startswith("0 Sterne")


def test_kinder_default_kid_and_empty(page, vp):
    seed = _t10_seed(); seed["todos"] = []
    open_app(page, seed=seed)          # Person S ist kein Kind -> Nino
    _goto(page, "#/kinder")
    page.wait_for_selector('h1:has-text("Hallo Nino!")')
    assert "Heute gibt es nichts zu tun" in page.inner_text('[data-view="kinder"]')
    assert "4 Sterne" in page.inner_text('[data-stars]')
    assert "Sammle Sterne für eine Schatztruhe" in page.inner_text('[data-view="kinder"]')


def test_kinder_tile_toggles_stars(page, vp):
    _open_kinder(page, _t10_seed(n_stars=4))
    page.click('[data-tile="k2"]')
    page.wait_for_selector('[data-tile="k2"][aria-pressed="true"]')
    page.wait_for_selector('[data-stars]:has-text("6 Sterne")')
    assert _kid_doc(page, "N")["stars"] == 6
    assert page.locator('[data-tile="k2"] [data-check]').count() == 1
    page.click('[data-tile="k2"]')
    page.wait_for_selector('[data-tile="k2"][aria-pressed="false"]')
    page.wait_for_selector('[data-stars]:has-text("4 Sterne")')
    assert _kid_doc(page, "N")["stars"] == 4
    assert page.evaluate("window.__fakeFb.snapshot('todoDone').length") == 0


def test_kinder_no_double_stars_on_double_tap(page, vp):
    _open_kinder(page, _t10_seed(n_stars=4))
    page.evaluate("(() => { const t = document.querySelector('[data-tile=\"k1\"]'); t.click(); t.click(); })()")
    page.wait_for_selector('[data-tile="k1"][aria-pressed="true"]')
    page.wait_for_timeout(300)
    assert page.evaluate("window.__fakeFb.snapshot('todoDone').length") == 1
    assert _kid_doc(page, "N")["stars"] == 5


def test_kinder_offline_message(page, vp):
    _open_kinder(page, _t10_seed(n_stars=4))
    page.evaluate("window.__fakeFb.setOnline(false)")
    page.click('[data-tile="k2"]')
    page.wait_for_selector(f'text={OFFLINE_MSG}')
    assert page.get_attribute('[data-tile="k2"]', "aria-pressed") == "false"
    assert _kid_doc(page, "N")["stars"] == 4
    assert page.evaluate("window.__fakeFb.snapshot('todoDone').length") == 0
    page.evaluate("window.__fakeFb.setOnline(true)")
    page.click('[data-tile="k2"]')
    page.wait_for_selector('[data-tile="k2"][aria-pressed="true"]')
    assert _kid_doc(page, "N")["stars"] == 6


def test_kinder_zero_star_todo_works_offline(page, vp):
    seed = _t10_seed()
    seed["todos"] = [{"id": "z0", "title": "Ohne Sterne", "people": ["N"], "repeat": {"type": "daily"}, "stars": 0}]
    _open_kinder(page, seed)
    page.evaluate("window.__fakeFb.setOnline(false)")
    page.click('[data-tile="z0"]')
    page.wait_for_selector('[data-tile="z0"][aria-pressed="true"]')
    assert page.locator(f'text={OFFLINE_MSG}').count() == 0


def test_kinder_hold_to_leave(page, vp):
    _open_kinder(page, _t10_seed())
    page.click('[data-hold="eltern"]')          # kurzes Tippen
    page.wait_for_selector('text=Gedrückt halten')
    page.wait_for_timeout(2300)
    assert page.evaluate("location.hash") == "#/kinder"
    _hold(page, '[data-hold="eltern"]', 800)    # zu kurz
    page.wait_for_timeout(2300)
    assert page.evaluate("location.hash") == "#/kinder"
    box = page.locator('[data-hold="eltern"]').bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down(); page.wait_for_timeout(1000)
    w = page.evaluate("document.querySelector('[data-hold=\"eltern\"] .hold-fill').getBoundingClientRect().width")
    assert w > 4, w                              # Fortschritt sichtbar
    page.wait_for_timeout(1400)
    page.mouse.up()
    page.wait_for_selector('[data-view="heute"]')
    assert page.evaluate("location.hash") == "#/heute"


def test_kinder_to_schatz_and_chrome(page, vp):
    _open_kinder(page, _t10_seed())
    page.click('[data-chests-link]')
    page.wait_for_selector('[data-view="schatz"]')
    assert page.locator("nav").count() == 0
    page.click('a:has-text("Aufgaben")')
    page.wait_for_selector('[data-view="kinder"]')


def _open_schatz(page, seed, kid="N"):
    open_app(page, seed=seed)
    page.evaluate(f"localStorage.setItem('familie.kid', '{kid}')")
    _goto(page, "#/schatz")
    page.wait_for_selector('[data-view="schatz"]')


def test_schatz_open_and_not_enough(page, vp):
    chests = [{"name": "Kleine Truhe", "content": "Glace", "image": None, "cost": 5},
              {"name": "Mittlere Truhe", "content": "", "image": None, "cost": 10},
              {"name": "Grosse Truhe", "content": "Zoo", "image": None, "cost": 20}]
    _open_schatz(page, _t10_seed(n_stars=7, chests_n=chests))
    assert "7" in page.inner_text('[data-balance]')
    assert page.locator('[data-chest]').count() == 3
    assert page.inner_text('[data-open-chest="0"]').strip() == "Öffnen für 5 ★"
    assert page.is_enabled('[data-open-chest="0"]')
    assert page.inner_text('[data-open-chest="1"]').strip() == "Noch 3 ★ sammeln"
    assert page.is_disabled('[data-open-chest="1"]')
    assert page.inner_text('[data-open-chest="2"]').strip() == "Noch 13 ★ sammeln"
    assert "Glace" not in page.inner_text('[data-view="schatz"]')
    page.click('[data-open-chest="0"]')
    page.wait_for_selector('[data-chest="0"] :text("Geöffnet!")')
    assert "Glace" in page.inner_text('[data-chest="0"]')
    assert _kid_doc(page, "N")["stars"] == 2
    reds = page.evaluate("window.__fakeFb.snapshot('redemptions')")
    assert len(reds) == 1 and reds[0]["kid"] == "N" and reds[0]["chest"] == 0 and reds[0]["cost"] == 5 and reds[0]["content"] == "Glace"
    assert page.inner_text('[data-open-chest="1"]').strip() == "Noch 8 ★ sammeln"


def test_schatz_defaults_and_surprise(page, vp):
    _open_schatz(page, {"todos": []}, kid="M")          # kein kids-Dokument
    assert "Kleine Truhe" in page.inner_text('[data-chest="0"]')
    assert page.inner_text('[data-open-chest="0"]').strip() == "Noch 3 ★ sammeln"
    assert page.inner_text('[data-open-chest="2"]').strip() == "Noch 12 ★ sammeln"
    page.evaluate("window.__fakeFb.set('kids', 'M', {stars: 3}, {merge: true})")
    page.wait_for_selector('[data-open-chest="0"]:has-text("Öffnen für 3 ★")')
    page.click('[data-open-chest="0"]')
    page.wait_for_selector('[data-chest="0"] :text("Überraschung!")')
    assert _kid_doc(page, "M")["stars"] == 0


def test_schatz_offline_redeem(page, vp):
    _open_schatz(page, _t10_seed(n_stars=9))
    page.evaluate("window.__fakeFb.setOnline(false)")
    page.click('[data-open-chest="0"]')
    page.wait_for_selector(f'text={OFFLINE_MSG}')
    assert _kid_doc(page, "N")["stars"] == 9
    assert page.evaluate("window.__fakeFb.snapshot('redemptions').length") == 0
    assert page.locator('[data-chest="0"] :text("Geöffnet!")').count() == 0


def test_schatz_hold_to_setup(page, vp):
    _open_schatz(page, _t10_seed())
    page.click('[data-hold="truhen"]')
    page.wait_for_selector('text=Gedrückt halten')
    assert page.evaluate("location.hash") == "#/schatz"
    _hold(page, '[data-hold="truhen"]', 2300)
    page.wait_for_selector('[data-view="truhen"]')
    assert page.locator("nav").count() >= 1 and page.locator('nav a:visible').count() == 5


def _open_truhen(page, seed):
    open_app(page, seed=seed)
    _goto(page, "#/truhen")
    page.wait_for_selector('[data-view="truhen"]')


def _tab(page, kid):
    page.click(f'[data-tab="{kid}"]')
    page.wait_for_selector(f'[data-tab="{kid}"][aria-pressed="true"]')


def _ed(page, i):
    return page.locator(f'[data-chest-ed="{i}"]')


def test_truhen_edit_price_and_save(page, vp):
    _open_truhen(page, _t10_seed())
    assert _ed(page, 0).locator('input[data-f="content"]').get_attribute("placeholder") == "z.B. Glace"
    assert _ed(page, 1).locator('input[data-f="content"]').get_attribute("placeholder") == "z.B. Spielplatz-Ausflug"
    assert _ed(page, 2).locator('input[data-f="content"]').get_attribute("placeholder") == "z.B. Zoo-Besuch"
    _tab(page, "M")
    assert _ed(page, 0).locator("[data-cost]").inner_text().strip() == "3 ★"
    _ed(page, 0).locator("[data-plus]").click()
    _ed(page, 0).locator("[data-plus]").click()
    _ed(page, 1).locator("[data-minus]").click()
    _ed(page, 0).locator('input[data-f="content"]').fill("Eis")
    # Entwurf überlebt Tab-Wechsel
    _tab(page, "N")
    assert _ed(page, 0).locator("[data-cost]").inner_text().strip() == "5 ★"
    _tab(page, "M")
    assert _ed(page, 0).locator("[data-cost]").inner_text().strip() == "5 ★"
    assert _ed(page, 0).locator('input[data-f="content"]').input_value() == "Eis"
    page.click('[data-save]')
    page.wait_for_selector('text=Gespeichert')
    ch = _kid_doc(page, "M")["chests"]
    assert [c["cost"] for c in ch] == [5, 5, 12] and ch[0]["content"] == "Eis" and ch[0]["name"] == "Kleine Truhe"
    assert _kid_doc(page, "M")["stars"] == 0
    assert _kid_doc(page, "N").get("chests") is None


def test_truhen_price_bounds(page, vp):
    _open_truhen(page, _t10_seed())
    for _ in range(4):
        _ed(page, 0).locator("[data-minus]").click()
    assert _ed(page, 0).locator("[data-cost]").inner_text().strip() == "1 ★"
    for _ in range(100):
        _ed(page, 0).locator("[data-plus]").click()
    assert _ed(page, 0).locator("[data-cost]").inner_text().strip() == "99 ★"


MAKE_FILE = """([sel, kind]) => {
  const input = document.querySelector(sel);
  const mk = (w, h, block) => {
    const small = document.createElement('canvas'); small.width = Math.ceil(w / block); small.height = Math.ceil(h / block);
    const sc = small.getContext('2d'), id = sc.createImageData(small.width, small.height);
    for (let i = 0; i < id.data.length; i += 4) { id.data[i] = Math.random() * 256; id.data[i+1] = Math.random() * 256; id.data[i+2] = Math.random() * 256; id.data[i+3] = 255; }
    sc.putImageData(id, 0, 0);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const cx = c.getContext('2d'); cx.imageSmoothingEnabled = false; cx.drawImage(small, 0, 0, w, h);
    return c;
  };
  const c = kind === 'noise' ? mk(600, 600, 1) : mk(1800, 1350, 6);
  return new Promise((res) => c.toBlob((b) => {
    const f = new File([b], 'bild.png', { type: 'image/png' });
    const dt = new DataTransfer(); dt.items.add(f); input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true })); res(b.size);
  }, 'image/png'));
}"""


def test_truhen_image_upload_and_show(page, vp):
    _open_truhen(page, _t10_seed(n_stars=50))
    _tab(page, "N")
    assert _ed(page, 0).locator('input[type=file]').get_attribute("accept") == "image/*"
    size = page.evaluate(MAKE_FILE, ['[data-chest-ed="0"] input[type=file]', "blocks"])
    assert size > 100_000, size
    page.wait_for_selector('[data-chest-ed="0"] img[data-preview]', timeout=20000)
    page.click('[data-save]')
    page.wait_for_selector('text=Gespeichert')
    img = _kid_doc(page, "N")["chests"][0]["image"]
    assert img.startswith("data:image/jpeg"), img[:30]
    assert len(img) < 150 * 1024, len(img)
    _goto(page, "#/schatz")
    page.wait_for_selector('[data-view="schatz"]')
    page.click('[data-open-chest="0"]')
    page.wait_for_selector('[data-chest="0"] img[data-chest-image]')
    assert page.get_attribute('[data-chest="0"] img[data-chest-image]', "src") == img


def test_truhen_image_too_large(page, vp):
    _open_truhen(page, _t10_seed())
    # Kodierer liefert immer > 150 KB (Rauschen komprimiert im Testbrowser zu gut)
    page.evaluate("HTMLCanvasElement.prototype.toDataURL = () => 'data:image/jpeg;base64,' + 'A'.repeat(200 * 1024)")
    page.evaluate(MAKE_FILE, ['[data-chest-ed="0"] input[type=file]', "blocks"])
    page.wait_for_selector('text=Das Bild ist zu gross')
    assert page.locator('[data-chest-ed="0"] img[data-preview]').count() == 0


def test_truhen_image_unreadable(page, vp):
    import tempfile
    path = os.path.join(tempfile.mkdtemp(), "kaputt.txt")
    open(path, "wb").write(b"kein Bild")
    _open_truhen(page, _t10_seed())
    _ed(page, 0).locator('input[type=file]').set_input_files(path)
    page.wait_for_selector('text=Das Bild konnte nicht gelesen werden')
    assert page.locator('[data-chest-ed="0"] img[data-preview]').count() == 0


def test_truhen_save_offline(page, vp):
    _open_truhen(page, _t10_seed())
    page.evaluate("window.__fakeFb.setOnline(false)")
    _ed(page, 0).locator("[data-plus]").click()
    page.click('[data-save]')
    page.wait_for_selector(f'text={OFFLINE_MSG}')
    assert _kid_doc(page, "N").get("chests") is None
    assert page.locator('[data-saved]:has-text("Gespeichert")').count() == 0


def test_kinder_star_refund_after_stars_edited_to_zero(page, vp):
    _open_kinder(page, _t10_seed(n_stars=4))
    page.click('[data-tile="k2"]')
    page.wait_for_selector('[data-stars]:has-text("6 Sterne")')
    page.evaluate("window.__fakeFb.set('todos', 'k2', {stars: 0}, {merge: true})")
    page.wait_for_timeout(200)
    page.click('[data-tile="k2"]')
    page.wait_for_selector('[data-tile="k2"][aria-pressed="false"]')
    page.wait_for_selector('[data-stars]:has-text("4 Sterne")')
    assert _kid_doc(page, "N")["stars"] == 4
    assert page.evaluate("window.__fakeFb.snapshot('todoDone').length") == 0


def test_popup_not_in_kid_mode(page, vp):
    open_app(page, seed=_t6_seed())
    page.wait_for_selector('dialog[open]')
    page.evaluate("location.hash = '#/kinder'")
    page.wait_for_selector('[data-view="kinder"]')
    page.wait_for_selector('dialog[open]', state="detached")
    page.wait_for_timeout(500)
    assert page.locator('dialog[open]').count() == 0
    assert page.evaluate("location.hash") == "#/kinder"
    page.evaluate("location.hash = '#/schatz'")
    page.wait_for_selector('[data-view="schatz"]')
    page.wait_for_timeout(300)
    assert page.locator('dialog[open]').count() == 0
    page.evaluate("location.hash = '#/heute'")
    page.wait_for_selector('dialog[open]')


def test_popup_not_opened_when_loading_kid_mode(page, vp):
    open_app(page, seed=_t6_seed())
    page.wait_for_selector('dialog[open]')
    page.keyboard.press("Escape")       # sauberer Zustand, dann ein frisches Laden im Kinder-Modus
    page.evaluate("localStorage.setItem('familie.kid','N')")
    page.evaluate("location.hash = '#/kinder'")
    page.reload(); login(page)
    page.wait_for_selector('[data-view="kinder"]')
    page.wait_for_timeout(500)
    assert page.locator('dialog[open]').count() == 0


def test_pwa_offline_start(page, vp):
    page.context.route(re.compile(r"https://fonts\.(googleapis|gstatic)\.com/.*"),
                       lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    page.add_init_script("window.__ENABLE_SW__ = true")
    page.goto(BASE + "index.html")
    page.wait_for_selector('input[type=email]')
    page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=8000)
    # Manifest und Icons erreichbar
    href = page.evaluate("document.querySelector('link[rel=manifest]').href")
    r = page.request.get(href); assert r.status == 200
    manifest = r.json(); assert manifest["short_name"] == "Familie"
    assert page.request.get(page.evaluate("document.querySelector('link[rel=apple-touch-icon]').href")).status == 200
    for i in manifest["icons"]:
        assert page.request.get(BASE + i["src"]).status == 200
    # zweiter Aufruf (online) füllt den Cache mit allem, was die Seite nutzt
    page.reload(); page.wait_for_selector('input[type=email]')
    page.context.set_offline(True)
    try:
        page.reload()
        page.wait_for_selector('input[type=email]')
        assert page.is_visible('button:has-text("Anmelden")')
    finally:
        page.context.set_offline(False)


def test_sw_serves_updated_file_fresh(page, vp):
    tmp = os.path.join(ROOT, "tests", "_sw_fresh.txt")
    try:
        open(tmp, "w").write("alt")
        page.context.route(re.compile(r"https://fonts\.(googleapis|gstatic)\.com/.*"),
                           lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        page.add_init_script("window.__ENABLE_SW__ = true")
        page.goto(BASE + "index.html"); page.wait_for_selector('input[type=email]')
        page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=8000)
        get = "fetch('tests/_sw_fresh.txt').then(r => r.text())"
        assert page.evaluate(get) == "alt"
        open(tmp, "w").write("neu")
        assert page.evaluate(get) == "neu"      # online: sofort die neue Version
        page.context.set_offline(True)
        try:
            assert page.evaluate(get) == "neu"  # offline: gespeicherte Kopie
        finally:
            page.context.set_offline(False)
    finally:
        if os.path.exists(tmp): os.remove(tmp)


def test_sw_caches_fonts_css_with_cors(page, vp):
    page.context.route(re.compile(r"https://fonts\.(googleapis|gstatic)\.com/.*"),
                       lambda r: r.fulfill(status=200, content_type="text/css", body="/* font */",
                                           headers={"Access-Control-Allow-Origin": "*"}))
    page.add_init_script("window.__ENABLE_SW__ = true")
    page.goto(BASE + "index.html"); page.wait_for_selector('input[type=email]')
    page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=8000)
    page.reload(); page.wait_for_selector('input[type=email]')
    page.wait_for_timeout(300)
    urls = page.evaluate("caches.open('familie-v4').then(c => c.keys()).then(k => k.map(r => r.url))")
    assert any(u.startswith("https://fonts.googleapis.com/css2") for u in urls), urls


def test_sw_stalled_network_falls_back_to_cache(page, vp):
    tmp = os.path.join(ROOT, "tests", "_sw_slow.txt")
    try:
        open(tmp, "w").write("kopie")
        page.context.route(re.compile(r"https://fonts\.(googleapis|gstatic)\.com/.*"),
                           lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        page.add_init_script("window.__ENABLE_SW__ = true")
        page.goto(BASE + "index.html"); page.wait_for_selector('input[type=email]')
        page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=8000)
        get = "fetch('tests/_sw_slow.txt').then(r => r.text())"
        assert page.evaluate(get) == "kopie"
        page.wait_for_timeout(200)
        page.context.route("**/tests/_sw_slow.txt", lambda r: None)  # hängt: Netz stockt
        import time; t0 = time.time()
        assert page.evaluate(get) == "kopie"
        dt = time.time() - t0
        assert 3 < dt < 8, dt
    finally:
        if os.path.exists(tmp): os.remove(tmp)


def test_no_sw_without_opt_in(page, vp):
    page.goto(BASE + "index.html"); page.wait_for_selector('input[type=email]')
    assert page.evaluate("navigator.serviceWorker.getRegistrations().then(r => r.length)") == 0


# ---- Abschlussprüfung: Quote, Fehleranzeige, Korrekturen ----
def _state(page, expr):
    return page.evaluate("import('/js/store.js').then(m => (" + expr + ")(m.store.state))")


def _ev_seed(id_, off, **kw):
    d = {"id": id_, "title": id_, "start": _iso(off, 9), "end": _iso(off, 10), "people": ["C"], "prompted": True}
    d.update(kw); return d


def test_listeners_are_bounded(page, vp):
    seed = {"events": [_ev_seed("old", -60), _ev_seed("edge", -29), _ev_seed("today", 0), _ev_seed("future", 200)],
            "todoDone": [{"id": f"d{i}", "todoId": "t", "date": _day(-i), "person": "C"} for i in (0, 13, 14, 15, 30)],
            "redemptions": [{"id": f"r{i:02d}", "kid": "N", "chest": 0, "name": "x", "content": "y", "cost": 1, "at": _iso(-i, 12)} for i in range(60)]}
    open_app(page, seed=seed)
    page.wait_for_selector('[data-view="heute"]')
    page.wait_for_function("import('/js/store.js').then(m => m.store.state.redemptions.length > 0)")
    st = _state(page, "s => ({e: s.events.map(x => x.id).sort(), d: s.done.map(x => x.id).sort(), r: s.redemptions.map(x => x.id)})")
    assert st["e"] == ["edge", "future", "today"], st["e"]
    assert st["d"] == ["d0", "d13", "d14"], st["d"]
    assert len(st["r"]) == 50 and st["r"][0] == "r00" and st["r"][-1] == "r49", st["r"][:3]


def test_once_todo_archived_when_done_and_restored(page, vp):
    seed = {"todos": [{"id": "o1", "title": "Einmal", "people": ["S"], "repeat": {"type": "none"}, "stars": 0, "createdAt": _iso(-3, 8)}]}
    open_app(page, seed=seed)
    page.wait_for_selector('[data-todo="o1"]')
    page.click('[data-todo="o1"]')
    page.wait_for_selector('[data-todo="o1"][aria-pressed="true"]')      # bleibt heute abgehakt sichtbar
    t = _todos(page)[0]
    assert t["archived"] is True and t["completedDate"] == _day(0)
    assert page.evaluate("window.__fakeFb.snapshot('todoDone').length") == 1
    _goto(page, "#/todos")
    page.wait_for_selector('[data-view="todos"] [data-empty]')           # M1: nicht mehr offen in der Liste
    _goto(page, "#/heute")
    page.click('[data-todo="o1"]')
    page.wait_for_selector('[data-todo="o1"][aria-pressed="false"]')
    t = _todos(page)[0]
    assert t["archived"] is False and t["completedDate"] is None
    assert page.evaluate("window.__fakeFb.snapshot('todoDone').length") == 0
    _goto(page, "#/todos")
    page.wait_for_selector('[data-todo-row="o1"]')


def test_once_todo_with_stars_and_several_people_archive(page, vp):
    seed = _t10_seed()
    seed["todos"] = [{"id": "ko", "title": "Zimmer", "people": ["M", "N"], "repeat": {"type": "none"}, "stars": 2, "createdAt": _iso(-2, 8)}]
    _open_kinder(page, seed, kid="N")
    page.click('[data-tile="ko"]')
    page.wait_for_selector('[data-tile="ko"][aria-pressed="true"]')
    assert _todos(page)[0].get("archived") in (None, False)               # Mauro fehlt noch
    page.click('[data-kid="M"]')
    page.wait_for_selector('[data-tile="ko"][aria-pressed="false"]')
    page.click('[data-tile="ko"]')
    page.wait_for_selector('[data-tile="ko"][aria-pressed="true"]')
    t = _todos(page)[0]
    assert t["archived"] is True and t["completedDate"] == _day(0)
    page.click('[data-tile="ko"]')                                        # zurücknehmen
    page.wait_for_selector('[data-tile="ko"][aria-pressed="false"]')
    assert _todos(page)[0]["archived"] is False
    assert _kid_doc(page, "M")["stars"] == 0 and _kid_doc(page, "N")["stars"] == 6


def test_redemption_does_not_copy_image(page, vp):
    img = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
    chests = [{"name": "Kleine Truhe", "content": "Glace", "image": img, "cost": 1},
              {"name": "Mittlere Truhe", "content": "", "image": None, "cost": 10},
              {"name": "Grosse Truhe", "content": "Zoo", "image": None, "cost": 20}]
    _open_schatz(page, _t10_seed(n_stars=3, chests_n=chests))
    page.click('[data-open-chest="0"]')
    page.wait_for_selector('[data-chest-image]')                          # Bild kommt aus der Truhe, nicht aus der Einlösung
    r = page.evaluate("window.__fakeFb.snapshot('redemptions')")
    assert len(r) == 1 and "image" not in r[0] and r[0]["content"] == "Glace"


def test_listener_errors_show_banner(page, vp):
    open_app(page)
    page.wait_for_selector('[data-view="heute"]')
    assert page.locator('[data-banner]').count() == 0
    page.evaluate("window.__fakeFb.failListen('events', 'permission-denied')")
    page.wait_for_selector('[data-banner="denied"]:has-text("Keine Verbindung zu den Daten – bitte Anmeldung und Regeln prüfen.")')
    page.evaluate("window.__fakeFb.failListen('todos', 'resource-exhausted')")
    page.wait_for_selector('[data-banner="quota"]:has-text("Zu viele Zugriffe heute – Daten werden morgen wieder aktualisiert.")')
    assert page.locator('[data-banner]').count() == 1
    assert page.get_attribute('[data-banner]', "role") == "alert"


def test_offline_chip(page, vp):
    open_app(page)
    page.wait_for_selector('[data-view="heute"]')
    assert page.locator('[data-chip="offline"]').count() == 0
    page.evaluate("window.__fakeFb.setOnline(false)")
    page.wait_for_selector('[data-chip="offline"]:has-text("Offline – wird später abgeglichen")')
    page.evaluate("window.__fakeFb.setOnline(true)")
    page.wait_for_selector('[data-chip="offline"]', state="detached")
    page.evaluate("window.__fakeFb.setFromCache(true)")                    # Snapshots nur aus dem Zwischenspeicher
    assert page.locator('[data-chip="offline"]').count() == 0              # kurze Schonfrist beim Start
    page.wait_for_selector('[data-chip="offline"]', timeout=6000)
    page.evaluate("window.__fakeFb.setFromCache(false)")
    page.wait_for_selector('[data-chip="offline"]', state="detached")


def test_invited_by_shows_name_everywhere(page, vp):
    seed = _t6_seed()
    seed["events"][0]["invitedBy"] = "S"
    seed["events"][2]["invitedBy"] = "C"
    seed["events"][3]["invitedBy"] = "x@y.ch"
    open_app(page, seed=seed)
    dlg = page.wait_for_selector('dialog[open]')
    assert "Einladung von Claudia" in dlg.inner_text() and "von C." not in dlg.inner_text()
    page.keyboard.press("Escape")
    _goto(page, "#/ohne-person")
    page.wait_for_selector('[data-unassigned="u1"]')
    assert "Einladung von Claudia" in page.inner_text('[data-unassigned="u1"]')
    assert "Einladung von x@y.ch" in page.inner_text('[data-unassigned="u2"]')
    _goto(page, "#/termin/e1")
    page.wait_for_selector('[data-view="termin"] h1:has-text("Zahnarzt")')
    assert "Aus Einladung von Sandro" in page.inner_text('[data-view="termin"]')


def test_overdue_todo_hint(page, vp):
    seed = {"todos": [
        {"id": "a", "title": "Rechnung", "people": ["S"], "repeat": {"type": "none"}, "due": _day(-2), "stars": 0, "createdAt": _iso(-5, 8)},
        {"id": "b", "title": "Geschenk", "people": ["S"], "repeat": {"type": "none"}, "due": _day(3), "stars": 0, "createdAt": _iso(-5, 8)}]}
    open_app(page, seed=seed)
    page.wait_for_selector('[data-todo="a"]')
    assert page.locator('[data-todo="a"] [data-overdue]').inner_text() == "überfällig"
    assert page.locator('[data-todo="b"]').count() == 1                    # vor dem Datum schon sichtbar
    assert page.locator('[data-todo="b"] [data-overdue]').count() == 0
    _goto(page, "#/todos")
    page.wait_for_selector('[data-todo-row="a"]')
    assert page.locator('[data-todo-row="a"] [data-overdue]').count() == 1
    assert page.locator('[data-todo-row="b"] [data-overdue]').count() == 0


def _app_event_seed(**kw):
    ev = {"id": "ae", "title": "Schwimmen", "start": _iso(0, 14), "end": _iso(0, 15), "people": ["N"], "source": "app",
          "manual": True, "prompted": True, "deleted": False}
    ev.update(kw)
    return {"events": [ev, {"id": "ie", "title": "Einladung", "start": _iso(0, 16), "end": _iso(0, 17), "people": ["C"],
                            "source": "invite", "prompted": True, "location": "Praxis Dr. Meier"}]}


def _ev(page, id_):
    return page.evaluate(f"window.__fakeFb.snapshot('events').find(e => e.id === '{id_}')")


def test_app_event_edit(page, vp):
    open_app(page, seed=_app_event_seed())
    _goto(page, "#/termin/ae")
    page.wait_for_selector('[data-edit-event]')
    page.click('[data-edit-event]')
    page.wait_for_selector('dialog.newev[open] h2:has-text("Termin bearbeiten")')
    assert page.input_value('dialog [data-f="title"]') == "Schwimmen"
    assert page.input_value('dialog [data-f="from"]') == "14:00" and page.input_value('dialog [data-f="to"]') == "15:00"
    assert page.get_attribute('dialog [data-who="N"]', "aria-pressed") == "true"
    assert page.get_attribute('dialog [data-who="C"]', "aria-pressed") == "false"
    page.fill('dialog [data-f="title"]', "Schwimmkurs")
    page.fill('dialog [data-f="from"]', "13:30")
    page.click('dialog [data-who="C"]')
    page.click('dialog [data-save]')
    page.wait_for_selector('dialog', state="detached")
    page.wait_for_selector('[data-view="termin"] h1:has-text("Schwimmkurs")')
    e = _ev(page, "ae")
    assert e["people"] == ["C", "N"] and _local(e["start"]).strftime("%H:%M") == "13:30" and e["source"] == "app" and not e["deleted"]
    assert "13:30" in page.inner_text('[data-view="termin"] .t-when')
    assert len(page.evaluate("window.__fakeFb.snapshot('events')")) == 2         # nichts doppelt angelegt


def _title_seed(**kw):
    ev = {"id": "it", "title": "Zahnarzt", "subject": "Nino: Zahnarzt", "start": _iso(0, 16), "end": _iso(0, 17), "people": ["N"],
          "source": "invite", "prompted": True, "invitedBy": "C", "deleted": False}
    ev.update(kw)
    return {"events": [ev]}


def test_app_event_has_no_title_edit_button(page, vp):
    open_app(page, seed={"events": [_ev_seed("ap", 1, source="app", manual=True)]})
    _goto(page, "#/termin/ap")
    page.wait_for_selector('[data-edit-event]')
    assert page.locator('[data-edit-title]').count() == 0


def test_invite_title_edit_persists(page, vp):
    open_app(page, seed=_title_seed())
    _goto(page, "#/termin/it")
    page.wait_for_selector('[data-edit-title]')
    assert "Zahnarzt" in page.inner_text('[data-view="termin"] .src')       # Betreff bleibt sichtbar
    assert page.locator('[data-edit-event]').count() == 0
    page.click('[data-edit-title]')
    assert page.input_value('[data-title-input]') == "Zahnarzt"
    page.fill('[data-title-input]', "")
    page.click('[data-title-save]')
    page.wait_for_selector('[data-title-error]:has-text("Bitte Titel eingeben")')
    assert _ev(page, "it")["title"] == "Zahnarzt"
    page.fill('[data-title-input]', "Zahnkontrolle Nino")
    page.click('[data-title-save]')
    page.wait_for_selector('[data-view="termin"] h1:has-text("Zahnkontrolle Nino")')
    e = _ev(page, "it")
    assert e["title"] == "Zahnkontrolle Nino" and e["titleManual"] is True and e["source"] == "invite" and e["subject"] == "Nino: Zahnarzt"
    assert page.locator('[data-title-input]').count() == 0
    assert "Nino: Zahnarzt" in page.inner_text('[data-view="termin"] .src')
    _goto(page, "#/heute")
    page.wait_for_selector('[data-view="heute"]')
    page.wait_for_selector('[data-view="heute"] :text("Zahnkontrolle Nino")')
    # Abbrechen verwirft
    _goto(page, "#/termin/it")
    page.click('[data-edit-title]')
    page.fill('[data-title-input]', "Anders")
    page.click('[data-title-cancel]')
    page.wait_for_selector('[data-view="termin"] h1:has-text("Zahnkontrolle Nino")')
    assert _ev(page, "it")["title"] == "Zahnkontrolle Nino"
    for sel in ('[data-edit-title]', '[data-title-save]'):
        if sel == '[data-title-save]':
            page.click('[data-edit-title]')
        assert page.locator(sel).first.bounding_box()["height"] >= 44


def test_event_without_title_and_unreadable_source(page, vp):
    open_app(page, seed=_title_seed(title="", subject="", invitedBy=""))
    _goto(page, "#/termin/it")
    page.wait_for_selector('[data-view="termin"] h1:has-text("Ohne Titel")')
    assert "Aus Einladung (Betreff und Absender nicht lesbar)" in page.inner_text('[data-view="termin"] .src')
    _goto(page, "#/heute")
    page.wait_for_selector('[data-view="heute"] :text("Ohne Titel")')
    _goto(page, "#/woche")
    page.wait_for_selector('[data-view="woche"] :text("Ohne Titel")')


def test_untitled_unassigned_in_list_and_popup(page, vp):
    seed = _title_seed(title="", subject="", people=[], prompted=False)
    open_app(page, seed=seed)
    page.wait_for_selector('dialog.popup[open] h2:has-text("Ohne Titel")')
    page.click('dialog.popup [data-later]')
    page.wait_for_selector('[data-view="ohne-person"] .u-title:has-text("Ohne Titel")')


def test_app_event_delete_with_confirm(page, vp):
    open_app(page, seed=_app_event_seed())
    _goto(page, "#/termin/ae")
    page.click('[data-delete-event]')
    page.wait_for_selector('dialog [data-confirm-yes]')
    assert "Termin löschen?" in page.inner_text('dialog')
    page.click('dialog [data-confirm-no]')                                   # zurück zum Bearbeiten
    page.wait_for_selector('dialog [data-save]')
    page.click('dialog [data-delete]')
    page.wait_for_selector('dialog [data-confirm-yes]')
    assert _ev(page, "ae")["deleted"] is False
    page.click('dialog [data-confirm-yes]')
    page.wait_for_selector('[data-view="heute"]')
    e = _ev(page, "ae")
    assert e["deleted"] is True and e["deletedBy"] == "app"
    assert page.locator('[data-view="heute"] a:has-text("Schwimmen")').count() == 0


def test_invite_event_not_editable_but_shows_location(page, vp):
    open_app(page, seed=_app_event_seed())
    _goto(page, "#/termin/ie")
    page.wait_for_selector('[data-view="termin"] h1:has-text("Einladung")')
    assert page.locator('[data-edit-event]').count() == 0 and page.locator('[data-delete-event]').count() == 0
    assert page.inner_text('[data-location]') == "Ort: Praxis Dr. Meier"
    _goto(page, "#/termin/ae")
    page.wait_for_selector('[data-edit-event]')
    assert page.locator('[data-location]').count() == 0


def test_popup_closes_when_assigned_elsewhere(page, vp):
    open_app(page, seed=_t6_seed())
    dlg = page.wait_for_selector('dialog[open]')
    eid = dlg.get_attribute("data-id")
    page.evaluate(f"window.__fakeFb.set('events', '{eid}', {{people: ['N'], manual: true}}, {{merge: true}})")
    page.wait_for_selector('dialog[open]', state="detached")
    page.wait_for_timeout(300)
    assert page.locator('dialog[open]').count() == 0                         # kein anderer Kandidat
    assert page.evaluate("window.__fakeFb.snapshot('events').find(e => e.id === '%s').people" % eid) == ["N"]


def test_einkauf_input_stays_focused_and_stable(page, vp):
    open_app(page, seed=_shop_seed())
    _goto(page, "#/einkauf")
    page.wait_for_selector('[data-f="new"]')
    page.click('[data-f="new"]')
    page.evaluate("window.__inp = document.querySelector('[data-f=\"new\"]')")
    page.keyboard.type("Äpfel"); page.keyboard.press("Enter")
    page.wait_for_function("document.querySelectorAll('[data-open] [data-item]').length === 3")
    assert page.evaluate("document.querySelector('[data-f=\"new\"]') === window.__inp && document.activeElement === window.__inp")
    page.keyboard.type("Käse")                                               # Eingabe geht ohne neues Antippen weiter
    assert page.input_value('[data-f="new"]') == "Käse"
    page.evaluate("window.__fakeFb.set('shopping', 'zz', {name: 'Butter', done: false, by: 'C', createdAt: new Date()})")
    page.wait_for_function("document.querySelectorAll('[data-open] [data-item]').length === 4")   # Fremdänderung live
    assert page.evaluate("document.activeElement === window.__inp && window.__inp.value === 'Käse'")
    page.click('[data-open] [data-item]:has-text("Butter")')                 # Abhaken während des Schreibens
    page.wait_for_function("document.querySelectorAll('[data-basket] [data-item]').length === 3")
    assert "3 offen" in page.inner_text('[data-view="einkauf"] .kicker')


def test_redraw_on_visibility_and_midnight(page, vp):
    open_app(page)
    page.wait_for_selector('[data-view="heute"]')
    page.evaluate("document.querySelector('[data-view=\"heute\"] h1').dataset.mark = '1'")
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_function("!document.querySelector('[data-view=\"heute\"] h1').dataset.mark")
    # Mitternacht: Uhr kurz vor 00:00 anhalten und weiterlaufen lassen
    page2 = page.context.new_page()
    errs = []
    page2.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    page2.route(re.compile(r"https://fonts\.(googleapis|gstatic)\.com/.*"),
                lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    page2.clock.install(time=_dt.datetime(2026, 12, 18, 23, 59, 50))
    page2.add_init_script("window.__FAMILY_FB_FAKE__ = true")
    page2.goto(BASE + "index.html")
    login(page2)                                  # Personenwahl «S» ist im gleichen Browserkontext schon gespeichert
    page2.wait_for_selector('[data-view="heute"]')
    assert "18. Dezember" in page2.inner_text('[data-view="heute"] h1')
    page2.clock.run_for(15000)
    page2.wait_for_function("document.querySelector('[data-view=\"heute\"] h1').textContent.includes('19. Dezember')")
    assert not errs, errs
    page2.close()


def test_kid_mode_persists_across_restart(page, vp):
    _open_kinder(page, _t10_seed())
    assert page.evaluate("localStorage.getItem('familie.route')") == "kinder"
    page.goto(BASE + "index.html"); login(page)                             # Start vom Home-Bildschirm: ohne Adresse
    page.wait_for_selector('[data-view="kinder"]')
    assert page.evaluate("location.hash") == "#/kinder"
    page.click('[data-kid="M"]')
    page.click('[data-chests-link]')
    page.wait_for_selector('[data-view="schatz"]')
    assert page.evaluate("localStorage.getItem('familie.route')") == "schatz"
    page.goto(BASE + "index.html"); login(page)
    page.wait_for_selector('[data-view="schatz"]')
    _goto(page, "#/heute")                                                  # Eltern-Bereich: nicht mehr merken
    page.wait_for_selector('[data-view="heute"]')
    assert page.evaluate("localStorage.getItem('familie.route')") is None
    page.goto(BASE + "index.html"); login(page)
    page.wait_for_selector('[data-view="heute"]')


def test_kid_touch_css(page, vp):
    _open_kinder(page, _t10_seed())
    st = page.evaluate("(() => { const c = getComputedStyle(document.querySelector('[data-tile]')); return [c.touchAction, c.userSelect || c.webkitUserSelect]; })()")
    assert st == ["manipulation", "none"], st
    assert page.evaluate("getComputedStyle(document.querySelector('.kid-pick')).touchAction") == "manipulation"
    css = page.evaluate("[...document.styleSheets].flatMap(s => [...s.cssRules]).filter(r => r.selectorText === 'dialog.popup').map(r => r.cssText).join(' ')")
    assert "safe-area-inset-bottom" in css


def test_plan_new_semester_double_tap_and_client_id(page, vp):
    open_app(page, seed=_t7_seed())
    _open_plan(page, "M")
    before = page.evaluate("window.__fakeFb.snapshot('schedules').length")
    page.evaluate("(() => { const b = document.querySelector('[data-new-plan]'); b.click(); b.click(); })()")
    page.wait_for_function(f"window.__fakeFb.snapshot('schedules').length === {before + 1}")
    page.wait_for_timeout(800)
    plans = page.evaluate("window.__fakeFb.snapshot('schedules')")
    assert len(plans) == before + 1
    new = [p for p in plans if p["name"] == "Neues Semester"][0]
    assert new["id"].startswith("p_")
    page.wait_for_selector(f'[data-editor="{new["id"]}"]')


def test_new_event_defaults_to_viewed_week(page, vp):
    open_app(page, seed=_t7_seed())
    _goto(page, "#/woche")
    page.wait_for_selector('[data-new-event]')
    page.click('[data-new-event]')
    assert page.input_value('dialog [data-f="date"]') == _day(0)
    page.click('dialog [data-cancel]')
    page.click('[data-week-next]')
    page.click('[data-new-event]')
    mon = _dt.date.today() - _dt.timedelta(days=_dt.date.today().weekday()) + _dt.timedelta(days=7)
    assert page.input_value('dialog [data-f="date"]') == mon.isoformat()
    page.click('dialog [data-cancel]')


def test_todo_chooser_for_parent_with_several_kids(page, vp):
    _open_todos(page, _t9_seed())
    page.click('[data-todo-row="k1"] [data-todo-check]')
    page.wait_for_selector('dialog.td-choose[open]')
    assert page.locator('dialog.td-choose [data-choose]').count() == 2
    page.click('dialog.td-choose [data-choose="N"]')
    page.wait_for_selector('dialog.td-choose', state="detached")
    done = page.evaluate("window.__fakeFb.snapshot('todoDone')")
    assert len(done) == 1 and done[0]["person"] == "N"
    assert page.get_attribute('[data-todo-row="k1"] [data-todo-check]', "aria-pressed") == "false"   # Mauro fehlt noch
    page.click('[data-todo-row="k1"] [data-todo-check]')
    page.wait_for_selector('dialog.td-choose [data-choose="N"][aria-pressed="true"]')
    page.click('dialog.td-choose [data-choose="M"]')
    page.wait_for_selector('[data-todo-row="k1"] [data-todo-check][aria-pressed="true"]')
    page.click('[data-todo-row="e2"] [data-todo-check]')                   # S ist dabei: direkt, kein Dialog
    page.wait_for_selector('[data-todo-row="e2"] [data-todo-check][aria-pressed="true"]')
    assert page.locator('dialog[open]').count() == 0


def test_todo_edit_replaces_repeat_fields(page, vp):
    seed = {"todos": [{"id": "w1", "title": "Wöchentlich", "people": ["C"], "repeat": {"type": "weekly", "weekdays": [1, 3]}, "stars": 0,
                       "createdAt": _iso(-5, 8)}]}
    _open_todos(page, seed)
    page.click('[data-todo-row="w1"] .td-main')
    page.wait_for_selector('dialog.todo-ed[open]')
    page.click('dialog.todo-ed [data-rep="monthly"]')
    page.fill('dialog.todo-ed [data-f="dom"]', "5")
    page.click('dialog.todo-ed [data-save]')
    page.wait_for_selector('dialog.todo-ed', state="detached")
    t = _todos(page)[0]
    assert t["repeat"] == {"type": "monthly", "dayOfMonth": 5}, t["repeat"]
    assert t.get("createdAt") and t["title"] == "Wöchentlich"                 # übrige Felder bleiben
    page.click('[data-todo-row="w1"] .td-main')
    page.wait_for_selector('dialog.todo-ed[open]')
    page.click('dialog.todo-ed [data-rep="daily"]')
    page.click('dialog.todo-ed [data-save]')
    page.wait_for_selector('dialog.todo-ed', state="detached")
    assert _todos(page)[0]["repeat"] == {"type": "daily"}


def test_fake_merge_is_deep_and_replaces_arrays(page, vp):
    open_app(page)
    r = page.evaluate("""async () => {
      const f = window.__fakeFb;
      await f.set('x', 'a', {n: {p: 1, q: 2}, l: [1, 2], k: 1});
      await f.set('x', 'a', {n: {p: 9}, l: [3]}, {merge: true});
      const merged = f.snapshot('x')[0];
      await f.set('x', 'a', {n: {z: 1}}, {mergeFields: true});
      return [merged, f.snapshot('x')[0]];
    }""")
    assert r[0]["n"] == {"p": 9, "q": 2} and r[0]["l"] == [3] and r[0]["k"] == 1
    assert r[1]["n"] == {"z": 1} and r[1]["k"] == 1


SDK_RE = re.compile(r"https://www\.gstatic\.com/firebasejs/.*")


def test_sw_precaches_firebase_sdk(page, vp):
    page.context.route(re.compile(r"https://fonts\.(googleapis|gstatic)\.com/.*"),
                       lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    page.context.route(SDK_RE, lambda r: r.fulfill(status=200, content_type="text/javascript",
                       headers={"access-control-allow-origin": "*"}, body="export {};"))
    page.add_init_script("window.__ENABLE_SW__ = true")
    page.goto(BASE + "index.html")
    page.wait_for_selector('input[type=email]')
    page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=8000)
    urls = page.evaluate("caches.open('familie-v4').then(c => c.keys()).then(k => k.map(r => r.url))")
    for f in ("firebase-app.js", "firebase-auth.js", "firebase-firestore.js"):
        assert f"https://www.gstatic.com/firebasejs/11.0.1/{f}" in urls, urls


def test_sw_install_survives_unreachable_sdk(page, vp):
    page.context.route(re.compile(r"https://fonts\.(googleapis|gstatic)\.com/.*"),
                       lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    page.context.route(SDK_RE, lambda r: r.abort())
    page.add_init_script("window.__ENABLE_SW__ = true")
    page.goto(BASE + "index.html")
    page.wait_for_selector('input[type=email]')
    page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=8000)
    assert page.evaluate("caches.open('familie-v4').then(c => c.keys()).then(k => k.length)") > 10



def test_no_offline_chip_after_warm_start(page, vp):
    page.add_init_script("window.__FAMILY_FB_FAKE_WARM__ = true")
    open_app(page, seed={"shopping": [{"id": "s1", "name": "Milch", "done": False}]})
    page.wait_for_selector('[data-view="heute"]')
    page.wait_for_timeout(4200)                      # länger als die Schonfrist von 3 s
    assert page.locator('[data-chip="offline"]').count() == 0
    # Metadaten-Ereignis zeichnet nicht neu: Markierung am Element bleibt
    page.evaluate("document.querySelector('[data-view=\"heute\"] h1').dataset.mark = '1'")
    page.evaluate("window.__fakeFb.setFromCache(false)")
    page.wait_for_timeout(300)
    assert page.evaluate("document.querySelector('[data-view=\"heute\"] h1').dataset.mark") == "1"


def test_no_redraw_on_cache_flag_change_only(page, vp):
    open_app(page)
    page.wait_for_selector('[data-view="heute"]')
    page.evaluate("document.querySelector('[data-view=\"heute\"] h1').dataset.mark = '1'")
    page.evaluate("window.__fakeFb.setFromCache(true)")
    page.wait_for_timeout(300)
    assert page.evaluate("document.querySelector('[data-view=\"heute\"] h1').dataset.mark") == "1"


PHOTO_FILE = """([sel]) => {
  const input = document.querySelector(sel);
  const c = document.createElement('canvas'); c.width = 800; c.height = 600;
  const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 800, 600);
  g.addColorStop(0, '#f90'); g.addColorStop(1, '#39f'); x.fillStyle = g; x.fillRect(0, 0, 800, 600);
  return new Promise((res) => c.toBlob((b) => {
    const dt = new DataTransfer(); dt.items.add(new File([b], 'foto.png', { type: 'image/png' }));
    input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); res(b.size);
  }, 'image/png'));
}"""


def _pick_photo(page, key):
    page.click(f'[data-photo-pick="{key}"]')      # setzt die Zielperson (Dateiauswahl bleibt unbeantwortet)
    page.evaluate(PHOTO_FILE, ['[data-photo-input]'])


def _open_familie(page):
    open_app(page)
    page.wait_for_selector('[data-view="heute"]')
    page.click('[data-action="family-photos"]')
    page.wait_for_selector('[data-view="familie"]')


def test_familie_photo_upload_and_remove(page, vp):
    _open_familie(page)
    assert page.locator('[data-fam]').count() == 4
    assert page.locator('[data-photo-input]').count() == 1
    assert page.locator('[data-photo-remove]').count() == 0
    assert page.get_attribute('[data-photo-input]', "accept") == "image/*"
    _pick_photo(page, "N")
    page.wait_for_selector('[data-fam="N"] img.avatar[alt="Nino"]')
    doc = page.evaluate("window.__fakeFb.snapshot('people')")
    d = doc["N"] if isinstance(doc, dict) else next(x for x in doc if x.get("id") == "N")
    assert d["photo"].startswith("data:image/jpeg") and len(d["photo"]) <= 60 * 1024, len(d["photo"])
    assert page.locator('[data-photo-remove="N"]').count() == 1 and page.locator('[data-photo-remove="M"]').count() == 0
    _goto(page, "#/heute")
    page.wait_for_selector('[data-person="N"] img.avatar[alt="Nino"]')
    assert page.locator('[data-person="N"] img.avatar').first.evaluate("e => e.style.borderColor") != ""
    _goto(page, "#/kinder")
    page.wait_for_selector('[data-kid="N"] img.avatar')
    assert page.locator('[data-kid="M"] img').count() == 0
    _goto(page, "#/familie")
    page.click('[data-photo-remove="N"]')
    page.wait_for_selector('[data-fam="N"] div.avatar:has-text("N")')
    assert page.locator('[data-fam="N"] img').count() == 0
    _goto(page, "#/heute")
    page.wait_for_selector('[data-person="N"] div.avatar')


def test_familie_photo_too_large_and_unreadable(page, vp):
    import tempfile
    _open_familie(page)
    page.evaluate("HTMLCanvasElement.prototype.toDataURL = () => 'data:image/jpeg;base64,' + 'A'.repeat(100 * 1024)")
    _pick_photo(page, "M")
    page.wait_for_selector('[data-photo-error="M"]:has-text("Das Bild ist zu gross")')
    assert page.locator('[data-fam="M"] img').count() == 0
    path = os.path.join(tempfile.mkdtemp(), "kaputt.txt")
    open(path, "wb").write(b"kein Bild")
    with page.expect_file_chooser() as fc:
        page.click('[data-photo-pick="C"]')
    fc.value.set_files(path)
    page.wait_for_selector('[data-photo-error="C"]:has-text("Das Bild konnte nicht gelesen werden")')


def test_familie_photo_save_error_and_cleared(page, vp):
    _open_familie(page)
    page.evaluate("import('/tests/fake-firebase.js').then(m => { m.fb.set = async () => { throw Object.assign(new Error('x'), { code: 'permission-denied' }); }; })")
    _pick_photo(page, "N")
    page.wait_for_selector('[data-photo-error="N"]:has-text("Speichern hat nicht geklappt")')
    _goto(page, "#/heute"); page.wait_for_selector('[data-view="heute"]'); _goto(page, "#/familie")
    page.wait_for_selector('[data-view="familie"]')
    assert page.locator('[data-photo-error="N"]').inner_text() == ""
    assert page.locator('[data-photo-input]').count() == 1


def test_familie_photo_offline(page, vp):
    _open_familie(page)
    page.evaluate("window.__fakeFb.setOnline(false)")
    _pick_photo(page, "S")
    page.wait_for_selector(f'text={OFFLINE_MSG}')
    assert page.locator('[data-fam="S"] img').count() == 0


def test_familie_photo_in_picker_and_link_hidden_in_kid_mode(page, vp):
    seed = {"people": [{"id": "M", "photo": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="}]}
    page.add_init_script(f"window.__FAMILY_FB_FAKE_SEED__ = {__import__('json').dumps(seed)}")
    page.goto(BASE + "index.html")
    login(page)
    page.wait_for_selector('h1:has-text("Wer bist du?")')
    page.wait_for_selector('[data-pick="M"] img.avatar[alt="Mauro"]')
    assert page.locator('[data-pick="N"] img').count() == 0
    pick_person(page, "S")
    page.wait_for_selector('[data-action="family-photos"]')
    _goto(page, "#/kinder")
    page.wait_for_selector('[data-kid="M"] img.avatar')
    assert page.locator('[data-action="family-photos"]').count() == 0


SYNC_URL = "https://script.google.com/macros/s/AKfycbTEST/exec?key=abc123"
SYNC_SEED = {"config": [{"id": "sync", "url": SYNC_URL}]}


def _sync_route(page, body, status=200, delay=0, hits=None):
    def handle(route):
        if hits is not None: hits.append(route.request.url)
        route.fulfill(status=status, content_type="application/json", body=body,
                      headers={"access-control-allow-origin": "*"})
    page.route("https://script.google.com/**", handle)


def test_sync_button_hidden_without_config(page, vp):
    open_app(page)
    page.wait_for_selector('[data-view="heute"]')
    assert page.locator('[data-sync]').count() == 0
    _goto(page, "#/woche")
    page.wait_for_selector('[data-view="woche"]')
    assert page.locator('[data-sync]').count() == 0


def test_sync_button_shown_and_success(page, vp):
    hits = []
    _sync_route(page, '{"ok":true,"at":"2026-12-18T10:00:00.000Z"}', hits=hits)
    open_app(page, seed=SYNC_SEED)
    page.wait_for_selector('[data-view="heute"] [data-sync]')
    b = page.locator('[data-sync]')
    assert b.get_attribute("aria-label") == "Termine abholen"
    box = b.bounding_box(); assert box["width"] >= 44 and box["height"] >= 44, box
    b.click()
    page.wait_for_selector('[data-toast]:has-text("Termine abgeholt")')
    assert hits == [SYNC_URL], hits
    _goto(page, "#/woche")
    page.wait_for_selector('[data-view="woche"] [data-sync]')
    page.click('[data-sync]')
    page.wait_for_selector('[data-toast]:has-text("Termine abgeholt")')
    assert len(hits) == 2


def test_sync_button_spinner_disables_and_busy(page, vp):
    state = {"release": None}
    def handle(route):
        import time
        time.sleep(0.6)
        route.fulfill(status=200, content_type="application/json", body='{"ok":true,"busy":true}',
                      headers={"access-control-allow-origin": "*"})
    page.route("https://script.google.com/**", handle)
    open_app(page, seed=SYNC_SEED)
    page.wait_for_selector('[data-sync]')
    page.click('[data-sync]')
    page.wait_for_selector('[data-sync].spinning:disabled')
    page.wait_for_selector('[data-toast]:has-text("Wird gerade schon abgeholt")')
    page.wait_for_selector('[data-sync]:not(.spinning):not(:disabled)')


FAIL_MSG = "Abholen hat nicht geklappt – Link in «Familie & Fotos» prüfen"


def _sync_fails(page, body, status):
    _sync_route(page, body, status=status)
    open_app(page, seed=SYNC_SEED)
    page.wait_for_selector('[data-sync]')
    page.click('[data-sync]')
    page.wait_for_selector(f'[data-toast]:has-text("{FAIL_MSG}")')
    page.wait_for_selector('[data-sync]:not(.spinning):not(:disabled)')


def test_sync_button_resets_after_redraw_during_sync(page, vp):
    held = []
    page.route("https://script.google.com/**", lambda r: held.append(r))
    open_app(page, seed=SYNC_SEED)
    page.wait_for_selector('[data-sync]')
    page.click('[data-sync]')
    page.wait_for_selector('[data-sync].spinning')
    page.evaluate("window.__fakeFb.add('shopping', {name: 'Milch', done: false})")   # Neuzeichnen mitten im Abholen
    page.wait_for_selector('[data-shop-card], .shop-card:has-text("Milch")')
    page.wait_for_function("window.__fakeFb && true")
    for _ in range(50):
        if held: break
        page.wait_for_timeout(50)
    held[0].fulfill(status=200, content_type="application/json", body='{"ok":true}', headers={"access-control-allow-origin": "*"})
    page.wait_for_selector('[data-toast]:has-text("Termine abgeholt")')
    page.wait_for_selector('[data-sync]:not(.spinning):not(:disabled)')


def test_sync_button_non_json_is_failure(page, vp):
    _sync_fails(page, "<html>Google Anmeldung</html>", 200)


def test_sync_button_forbidden(page, vp):
    _sync_fails(page, '{"ok":false,"error":"forbidden"}', 200)


def test_sync_button_script_error(page, vp):
    _sync_fails(page, '{"ok":false,"error":"Anmeldung fehlgeschlagen"}', 200)


def test_sync_button_offline(page, vp):
    hits = []
    _sync_route(page, '{"ok":true}', hits=hits)
    open_app(page, seed=SYNC_SEED)
    page.wait_for_selector('[data-sync]')
    page.evaluate("window.__fakeFb.setOnline(false)")
    page.click('[data-sync]')
    page.wait_for_selector(f'[data-toast]:has-text("{OFFLINE_MSG}")')
    assert hits == []


def test_sync_link_settings_validation_and_save(page, vp):
    _open_familie(page)
    assert page.locator('[data-sync]').count() == 0
    assert page.locator('[data-sync-remove]').count() == 0
    for bad in ("hallo", "https://script.google.com/macros/s/AKx/exec", "https://evil.example/macros/s/A/exec?key=a"):
        page.fill('[data-sync-url]', bad)
        page.click('[data-sync-save]')
        page.wait_for_selector('[data-sync-error]:has-text("Bitte den Link aus Apps Script einfügen")')
        assert page.evaluate("(window.__fakeFb.snapshot('config') || []).length") == 0
    page.fill('[data-sync-url]', "  " + SYNC_URL + " ")
    page.click('[data-sync-save]')
    page.wait_for_selector('[data-sync-remove]')
    assert page.inner_text('[data-sync-error]').strip() == ""
    snap = page.evaluate("window.__fakeFb.snapshot('config')")
    assert snap[0]["id"] == "sync" and snap[0]["url"] == SYNC_URL, snap
    _goto(page, "#/heute")
    page.wait_for_selector('[data-view="heute"] [data-sync]')
    _goto(page, "#/familie")
    page.click('[data-sync-remove]')
    page.wait_for_selector('[data-sync-remove]', state="detached")
    _goto(page, "#/heute")
    page.wait_for_selector('[data-view="heute"]')
    assert page.locator('[data-sync]').count() == 0


TESTS = [test_login_shown, test_login_error, test_picker_and_shell,
         test_me_persists_and_switch, test_unknown_hash,
         test_scroll_preserved, test_typing_survives_data_change,
         test_login_not_rebuilt_on_hashchange, test_route_change_while_focused,
         test_dialog_defers_then_flushes, test_view_error_fallback,
         test_heute_columns_and_banner, test_heute_banner_singular_and_hidden, test_heute_todo_toggle,
         test_popup_assign_nino, test_popup_later_and_undo, test_ohne_person_empty,
         test_termin_detail_toggles, test_termin_unknown,
         test_all_todo_toggle_across_columns,
         test_woche_layout, test_plan_list_and_status, test_plan_add_block_shows_in_week,
         test_plan_block_validation, test_plan_range_validation, test_plan_new_semester,
         test_plan_new_semester_empty, test_new_event_dialog_creates, test_new_event_cancel_and_all_people,
         test_new_event_allday_spans_only_its_day,
         test_einkauf_list_and_avatars, test_einkauf_add_enter_plus_empty_focus,
         test_einkauf_toggle_and_clear, test_einkauf_empty_and_xss,
         test_todos_groups_and_rows, test_todos_check_today, test_todo_create_monthly_with_kid_stars_icon,
         test_todo_validation_and_weekly, test_todo_monthly_day_validation, test_todo_all_and_stars_rules,
         test_todo_once_with_due, test_todo_cancel, test_todo_edit_and_delete, test_todo_no_delete_when_new_and_xss,
         test_kinder_fullscreen_switch_tiles, test_kinder_default_kid_and_empty, test_kinder_tile_toggles_stars,
         test_kinder_no_double_stars_on_double_tap, test_kinder_offline_message, test_kinder_zero_star_todo_works_offline,
         test_kinder_hold_to_leave, test_kinder_to_schatz_and_chrome, test_schatz_open_and_not_enough,
         test_schatz_defaults_and_surprise, test_schatz_offline_redeem, test_schatz_hold_to_setup,
         test_truhen_edit_price_and_save, test_truhen_price_bounds, test_truhen_image_upload_and_show,
         test_truhen_image_too_large, test_truhen_image_unreadable, test_truhen_save_offline,
         test_kinder_star_refund_after_stars_edited_to_zero, test_popup_not_in_kid_mode,
         test_popup_not_opened_when_loading_kid_mode,
         test_pwa_offline_start, test_sw_serves_updated_file_fresh, test_sw_caches_fonts_css_with_cors,
         test_sw_stalled_network_falls_back_to_cache, test_no_sw_without_opt_in]

TESTS += [test_sync_button_hidden_without_config, test_sync_button_shown_and_success, test_sync_button_spinner_disables_and_busy,
          test_sync_button_forbidden, test_sync_button_script_error,
          test_sync_button_resets_after_redraw_during_sync, test_sync_button_non_json_is_failure, test_app_event_has_no_title_edit_button, test_sync_button_offline, test_sync_link_settings_validation_and_save,
          test_no_offline_chip_after_warm_start, test_no_redraw_on_cache_flag_change_only, test_listeners_are_bounded,
          test_once_todo_archived_when_done_and_restored,
          test_once_todo_with_stars_and_several_people_archive,
          test_redemption_does_not_copy_image,
          test_listener_errors_show_banner,
          test_offline_chip,
          test_invited_by_shows_name_everywhere,
          test_overdue_todo_hint,
          test_app_event_edit, test_invite_title_edit_persists, test_event_without_title_and_unreadable_source,
          test_untitled_unassigned_in_list_and_popup,
          test_app_event_delete_with_confirm,
          test_invite_event_not_editable_but_shows_location,
          test_popup_closes_when_assigned_elsewhere,
          test_einkauf_input_stays_focused_and_stable,
          test_redraw_on_visibility_and_midnight,
          test_kid_mode_persists_across_restart,
          test_kid_touch_css,
          test_plan_new_semester_double_tap_and_client_id,
          test_new_event_defaults_to_viewed_week,
          test_todo_chooser_for_parent_with_several_kids,
          test_todo_edit_replaces_repeat_fields,
          test_fake_merge_is_deep_and_replaces_arrays,
          test_sw_precaches_firebase_sdk,
          test_sw_install_survives_unreachable_sdk,
          test_familie_photo_upload_and_remove, test_familie_photo_too_large_and_unreadable,
          test_familie_photo_save_error_and_cleared, test_familie_photo_offline, test_familie_photo_in_picker_and_link_hidden_in_kid_mode]


def main():
    global BASE
    srv, BASE = start_server()
    failures = 0
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for vp, (w, h) in VIEWPORTS.items():
            for t in TESTS:
                if SELECT and not any(k in t.__name__ for k in SELECT):
                    continue
                ctx = browser.new_context(viewport={"width": w, "height": h})
                ctx.add_init_script("window.__FAMILY_FB_FAKE__ = true")
                page = ctx.new_page(); page.set_default_timeout(4000)
                errors = []
                # Google Fonts: leere Antwort statt Netzwerk (keine Konsolenfehler)
                page.route(re.compile(r"https://fonts\.(googleapis|gstatic)\.com/.*"),
                           lambda r: r.fulfill(status=200, content_type="text/css", body=""))
                page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
                page.on("pageerror", lambda e: errors.append(str(e)))
                try:
                    t(page, vp)
                    page.wait_for_timeout(100)
                    # Schriften von Google dürfen im Sandkasten fehlen
                    assert not errors, f"Konsolenfehler: {errors}"
                    print(f"PASS {vp} {t.__name__}")
                except Exception as e:
                    failures += 1
                    import traceback
                    tb = traceback.extract_tb(e.__traceback__)
                    where = next((f"line {f.lineno}" for f in reversed(tb) if f.filename == __file__), "")
                    print(f"FAIL {vp} {t.__name__} ({where}): {(str(e).splitlines() or [repr(e)])[0][:200] + (" || " + " | ".join(str(e).splitlines()[1:12]) if os.environ.get("SMOKE_V") else "")}")
                finally:
                    ctx.close()
        browser.close()
    srv.shutdown()
    print("FAILED" if failures else "OK", failures)
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
