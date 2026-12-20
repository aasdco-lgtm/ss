"""UI smoke/acceptance tests. Requires pip install playwright and installed Chromium.
The harness injects local assets without navigation to work in locked-down CI browsers.
"""
from pathlib import Path
import json
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent

def create_app(browser,width=1400,height=900,old_state=None):
    page=browser.new_page(viewport={'width':width,'height':height},accept_downloads=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('https://tile.openstreetmap.org/**',lambda r:r.abort())
    html=(ROOT/'index.html').read_text(encoding='utf-8')
    html=html.replace('<link rel="stylesheet" href="assets/styles.css">','')
    # Strip all external scripts for the in-memory browser harness. The project now includes extension modules.
    import re
    html=re.sub(r'<script src="assets/[^"]+"\s*></script>', '', html)
    page.set_content(html)
    page.add_style_tag(content=(ROOT/'assets/styles.css').read_text(encoding='utf-8'))
    page.evaluate('''() => {let make=()=>{let x={};return {getItem:k=>x[k]??null,setItem:(k,v)=>{x[k]=String(v)},removeItem:k=>delete x[k],clear:()=>{x={}}}};const local=make(),session=make();Object.defineProperty(window,'localStorage',{configurable:true,get:()=>local});Object.defineProperty(window,'sessionStorage',{configurable:true,get:()=>session});}''')
    if old_state is not None:
        page.evaluate('(data)=>localStorage.setItem("havades.data.v1",JSON.stringify(data))',old_state)
    for name in ('seed','calendar','geo','map','integrations','service-ui','agency-management','person-search','reference-reports','additional-reports','app'):
        page.add_script_tag(content=(ROOT/f'assets/{name}.js').read_text(encoding='utf-8'))
    return page,errors

def main():
 with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
    page,errors=create_app(browser)
    assert page.locator('#login-screen').is_visible()
    page.locator('.login-submit').click()
    assert page.locator('h1').inner_text()=='پیشخوان مدیریتی'
    assert page.locator('.stat-number').count()==4
    assert page.locator('.map-pin').count()>5, 'Saved GPS coordinates must produce mapped markers'
    assert page.evaluate('HavadesDebug.getState().incidents.length')==24
    assert page.evaluate('HavadesDebug.getState().reports.length')==58
    print('PASS initial login, dashboard, unique events and map markers')

    # datepicker, incidents searching, person file search
    page.locator('#filter-from + .jalali-input').click()
    assert page.locator('.cal-day').count()>=29
    page.locator('[data-cal="close"]').click()
    page.locator('.nav-item',has_text='پرونده‌های حوادث').click()
    page.locator('#incident-search').fill('HSP-30001')
    assert page.locator('.data-table tbody tr').count()==1
    print('PASS Jalali date-picker and search by hospital case')
    page.locator('#incident-search').fill('')

    # Existing police sketch from the seed --> linkage rather than new incident.
    page.locator('.nav-item',has_text='ثبت گزارش دستگاه').click()
    page.locator('[name="externalId"]').fill('ROAD-AT-001')
    page.locator('[name="policeCode"]').fill('POL-1405-10101')
    page.locator('[name="road"]').fill('تبریز - صوفیان')
    page.locator('[name="latitude"]').fill('38.195')
    page.locator('[name="longitude"]').fill('46.155')
    page.locator('#entry-form button[type="submit"]').click()
    assert page.evaluate('HavadesDebug.getState().incidents.length')==24
    assert page.evaluate('HavadesDebug.getState().reports.length')==59
    assert page.locator('#modal-root .modal-panel').count()==1
    page.locator('.modal-close').click()
    print('PASS agency form, same-code association, modal detail')

    # Import via JSON: one new accident; second attempt idempotent.
    page.locator('.nav-item',has_text='ورود اطلاعات').click()
    page.locator('.tab',has_text='شبیه‌ساز وب‌سرویس').click()
    payload={'agency':'police','externalId':'POL-AT-NEW','policeCode':'POL-AT-NEW','province':'اردبیل','road':'اردبیل - نمین','happenedAt':'2026-11-10T12:10:00','latitude':38.18,'longitude':48.4,'severity':'injury','injured':1}
    page.locator('#api-payload').fill(json.dumps(payload,ensure_ascii=False))
    page.locator('button',has_text='ارسال به موتور دریافت').click()
    assert page.evaluate('HavadesDebug.getState().incidents.length')==25
    assert '۱' in page.locator('.card.section-gap .metric-strip').last.inner_text()
    page.locator('#api-payload').fill(json.dumps(payload,ensure_ascii=False))
    page.locator('button',has_text='ارسال به موتور دریافت').click()
    assert page.evaluate('HavadesDebug.getState().incidents.length')==25
    print('PASS JSON/API simulator and idempotency')

    # Review candidate from seed and merge; scope must stay consistent.
    page.locator('.nav-item',has_text='تطبیق و پاکسازی').click()
    assert page.locator('button',has_text='تأیید و ادغام').count()>=1
    page.on('dialog',lambda dlg:dlg.accept())
    before=page.evaluate('HavadesDebug.getState().incidents.length')
    page.locator('button',has_text='تأیید و ادغام').first.click()
    assert page.evaluate('HavadesDebug.getState().incidents.length')==before-1
    print('PASS manual reconciliation and source-preserving merge')

    # Hospital case with no sketch and no coordinates: manually link by case investigation.
    page.locator('.nav-item',has_text='ورود اطلاعات').click()
    page.locator('.tab',has_text='شبیه‌ساز وب‌سرویس').click()
    orphan={'agency':'hospital','externalId':'MD-ORPHAN','personCaseId':'HSP-ORPHAN',
      'province':'آذربایجان شرقی','road':'تبریز - صوفیان',
      'happenedAt':'2026-11-01T12:00:00','severity':'injury','injured':1,
      'personOutcome':'injured','university':'علوم پزشکی تبریز'}
    page.locator('#api-payload').fill(json.dumps(orphan,ensure_ascii=False))
    page.locator('button',has_text='ارسال به موتور دریافت').click()
    orphan_id=page.evaluate('HavadesDebug.getState().incidents.at(-1).id')
    prior_count=page.evaluate('HavadesDebug.getState().incidents.length')
    page.locator('.nav-item',has_text='تطبیق و پاکسازی').click()
    page.locator('#merge-target').select_option('HVD-2026-00001')
    page.locator('#merge-source').select_option(orphan_id)
    page.locator('button',has_text='بررسی و اتصال دستی').click()
    assert page.evaluate('HavadesDebug.getState().incidents.length')==prior_count-1
    assert page.evaluate('HavadesDebug.getState().incidents.find(x=>x.id==="HVD-2026-00001").sourceIds.length')>=3
    print('PASS manually joining a hospital case without police sketch or GPS')

    # Incident output is real GeoJSON saved from currently filtered data.
    page.locator('.nav-item',has_text='نقشه حوادث').click()
    assert page.locator('#full-map .map-pin').count()>=5
    with page.expect_download() as download_info:
       page.locator('button',has_text='خروجی GeoJSON').click()
    dl=download_info.value
    assert dl.suggested_filename.endswith('.geojson')
    print('PASS actual GeoJSON download and geolocated map')

    # All report groups and charts can render.
    page.locator('.nav-item',has_text='گزارش‌های آماری').click()
    page.locator('.report-filter select').nth(1).select_option('personAge')
    assert page.locator('.chart-svg').count()==1
    page.locator('.report-filter select').nth(2).select_option('pie')
    assert page.locator('.donut-layout').count()==1
    print('PASS configurable statistical report and person-age charts')

    # User management and self test
    page.locator('.nav-item',has_text='مدیریت کاربران').click()
    assert page.locator('tbody tr').count()==9
    page.locator('button',has_text='ایجاد کاربر').click()
    page.locator('#modal-root [name="username"]').fill('example.new')
    page.locator('#modal-root [name="name"]').fill('آزمایشی استانی')
    page.locator('#modal-root [name="password"]').fill('pass1234')
    page.locator('#modal-root [name="province"]').select_option('گیلان')
    page.locator('#modal-root button[type="submit"]').click()
    assert page.evaluate('HavadesDebug.getState().users.length')==10
    page.locator('.nav-item',has_text='راهبری و تنظیمات').click()
    page.locator('button',has_text='اجرای تست‌های منطقی').click()
    assert '۹ از ۹' in page.locator('#tests-output .callout').inner_text()
    assert not errors, errors
    print('PASS user provisioning, 9 logical unit checks, no page exceptions')

    # Separate session in limited provincial viewer role.
    scoped,other_errors=create_app(browser)
    scoped.locator('#username').fill('tehran.view')
    scoped.locator('#password').fill('demo123')
    scoped.locator('.login-submit').click()
    assert scoped.locator('.nav-item').count()==6,scoped.locator('.nav-item').all_inner_texts()
    assert scoped.locator('button.nav-item',has_text='ثبت گزارش دستگاه').count()==0
    scoped.locator('.nav-item',has_text='پرونده‌های حوادث').click()
    assert scoped.locator('#incident-table tbody tr').count()==2
    assert 'تبریز' not in scoped.locator('#incident-table').inner_text()
    assert not other_errors, other_errors
    print('PASS provincial access, hidden edits, and province-filtered incidents')

    operator,operator_errors=create_app(browser)
    operator.locator('#username').fill('police.tbz')
    operator.locator('#password').fill('demo123')
    operator.locator('.login-submit').click()
    operator.locator('.nav-item',has_text='ورود اطلاعات').click()
    operator.locator('.tab',has_text='شبیه‌ساز وب‌سرویس').click()
    forbidden={'agency':'police','externalId':'POL-NOT-AUTHORIZED','policeCode':'POL-NOT-AUTHORIZED',
      'province':'تهران','road':'تهران - قم','happenedAt':'2026-11-12T11:00:00',
      'latitude':35.4,'longitude':51.4,'severity':'injury','injured':1}
    operator.locator('#api-payload').fill(json.dumps(forbidden,ensure_ascii=False))
    original_count=operator.evaluate('HavadesDebug.getState().reports.length')
    operator.locator('button',has_text='ارسال به موتور دریافت').click()
    assert operator.evaluate('HavadesDebug.getState().reports.length')==original_count
    assert 'نامعتبر' in operator.locator('.card.section-gap .table-wrap').last.inner_text()
    assert not operator_errors,operator_errors
    print('PASS server-like province/agency validation on ingested payloads')

    mobile,_=create_app(browser,width=390,height=844)
    mobile.locator('.login-submit').click()
    assert mobile.locator('#menu-toggle').is_visible()
    mobile.locator('#menu-toggle').click()
    assert mobile.locator('#sidebar').evaluate('(e)=>e.classList.contains("open")')
    print('PASS mobile responsive navigation')
    print('ALL UI TESTS PASSED')
    browser.close()

if __name__=='__main__':main()
