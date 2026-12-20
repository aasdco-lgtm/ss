"""End-to-end mapping of ten uploaded legacy screenshots to Havades functional screens."""
from test_browser import create_app
from playwright.sync_api import sync_playwright
import json


def main():
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  page,errors=create_app(browser)
  page.locator('.login-submit').click()
  page.locator('.nav-item',has_text='پرونده‌های حوادث').click()
  assert page.locator('[role=tab]').count()==2
  page.get_by_role('tab',name='فهرست پیام‌های دستگاه‌ها و پیگیری').click()
  assert '۵۸' in page.locator('.ref-kpis div').first.inner_text()
  assert page.locator('.data-table tbody tr').count()==10
  print('PASS 9.png: Raw incident message list, summary counts, paging')
  page.locator('#msg-agency').select_option('hospital')
  assert page.locator('.data-table tbody tr').count()>=1
  assert 'مراکز درمانی' in page.locator('.data-table').inner_text()
  assert 'پلیس راهور' not in page.locator('.data-table tbody').inner_text()
  page.locator('#msg-agency').select_option('all')
  page.locator('button',has_text='ثبت درخواست بررسی جدید').click()
  page.locator('#modal-root input[name="subject"]').fill('بررسی کد کروکی')
  page.locator('#modal-root textarea[name="description"]').fill('بررسی داده‌های گزارش')
  page.locator('#modal-root button[type=submit]').click()
  assert page.evaluate('HavadesDebug.getState().supportRequests.length')==1
  page.locator('button',has_text='پیگیری درخواست‌های ثبت‌شده').click()
  assert page.locator('#modal-root tbody tr').count()==1
  page.locator('#modal-root button',has_text='تأیید رسیدگی').click()
  assert page.evaluate('HavadesDebug.getState().supportRequests[0].status')=='done'
  page.locator('#modal-root button.modal-close').click()
  print('PASS 9.png: Create and track local support request')

  page.locator('.nav-item',has_text='گزارش‌های آماری').click()
  assert page.get_by_role('tab',name='گزارش‌ساز پویا').count()==1
  page.get_by_role('tab',name='نمودارهای استان و ارگان').click()
  assert page.locator('.ref-province-row').count()==len(page.evaluate('HavadesSeed.provinces'))
  assert page.locator('.ref-chart-grid .donut-layout').count()==2
  assert page.locator('#ref-metric').select_option('incidents')==['incidents']
  assert 'تعداد حوادث یکتا به تفکیک استان' in page.locator('.card-title').all_inner_texts()[0] or 'تعداد حوادث' in page.locator('.ref-province-bars').locator('xpath=..').inner_text()
  print('PASS 4.png/6.png/2.png: All provinces, bar metrics, both agency pies')

  page.get_by_role('tab',name='نقشه و آمار دستگاه‌ها').click()
  assert page.locator('#ref-org-map').count()==1
  assert page.locator('#ref-org-map .map-pin').count()>3
  assert page.locator('.data-table tbody tr').count()==11
  page.locator('#ref-org').select_option('hospital')
  assert page.locator('#ref-org-map .map-pin').count()>0
  assert 'مراکز درمانی' in page.locator('.page-heading').inner_text() or 'مراکز درمانی' in page.locator('.card-title').all_inner_texts()[-1]
  print('PASS 7.png/8.png/5.png: Mapped agency source reports, advanced filters, organization summary')
  page.locator('#ref-org').select_option('all')
  page.locator('.ref-advanced select[multiple]').first.select_option(['تهران','آذربایجان شرقی'])
  assert page.evaluate('document.querySelectorAll(".ref-advanced select[multiple]")[0].selectedOptions.length')==2
  assert page.locator('#ref-org-map .map-pin').count()>=3
  page.locator('#ref-group').select_option('both')
  assert page.locator('.data-table tbody tr').count()>=2
  print('PASS 5.png: multi-province selection and combined province-agency grouping')


  page.get_by_role('tab',name='گزارش تفصیلی و چاپی').click()
  assert page.locator('.ref-printable .ref-print-table tbody tr').count()==11
  page.locator('#ref-print-metric').select_option('fatalities')
  page.locator('input[type=number]').last.fill('100')
  page.locator('input[type=number]').last.press('Tab')
  assert '۰ پیام خام' in page.locator('.ref-printable').inner_text() or '0 پیام خام' in page.locator('.ref-printable').inner_text()
  page.locator('#ref-print-metric').select_option('all')
  page.locator('button',has_text='نمایش / استخراج گزارش').click()
  with page.expect_download() as download:
   page.locator('button',has_text='دریافت CSV').click()
  assert download.value.suggested_filename.endswith('.csv')
  with page.expect_download() as download:
   page.locator('button',has_text='دریافت Excel').click()
  assert download.value.suggested_filename.endswith('.xls')
  print('PASS 19.png/18.png: Detailed printable per-agency report with conditional filters and downloads')

  page.get_by_role('tab',name='روند ماهانه').click()
  assert page.locator('.ref-monthly-svg').count()==2
  assert page.locator('.ref-line-legend').count()==2
  assert len(page.locator('.ref-monthly-svg').first.locator('circle').all())>=48
  print('PASS 20.png: Two 12-month Jalali reporting series across four agencies')

  page.locator('.nav-item',has_text='ورود اطلاعات').click()
  page.locator('.tab',has_text='شبیه‌ساز وب‌سرویس').click()
  payload={'agency':'road','externalId':'REF-REPORT-DEMO','policeCode':'POL-1405-10101','province':'آذربایجان شرقی','road':'تبریز - صوفیان','happenedAt':'2026-11-15T11:00:00','severity':'injury','injured':2,'lossAmount':12300000,'weather':'بارانی','cause':'عدم توجه به جلو','title':'آزمون اطلاعات تکمیلی','notificationStatus':'confirmed'}
  page.locator('#api-payload').fill(json.dumps(payload,ensure_ascii=False))
  page.locator('button',has_text='ارسال به موتور دریافت').click()
  assert page.evaluate('HavadesDebug.getState().reports.find(x=>x.externalId==="REF-REPORT-DEMO").lossAmount')==12300000
  assert page.evaluate('HavadesDebug.getState().reports.find(x=>x.externalId==="REF-REPORT-DEMO").cause')=='عدم توجه به جلو'
  page.locator('.nav-item',has_text='پرونده‌های حوادث').click()
  page.get_by_role('tab',name='فهرست پیام‌های دستگاه‌ها و پیگیری').click()
  page.locator('input[type=search]').fill('REF-REPORT-DEMO')
  assert page.locator('.data-table tbody tr').count()==1
  assert 'بارانی' in page.locator('.data-table').inner_text()
  assert 'عدم توجه به جلو' in page.locator('.data-table').inner_text()
  print('PASS optional weather, cause, monetary loss, title and status carried through ingestion to legacy list')
  map_result=page.evaluate('''() => {const cfg=HavadesDebug.integrations.defaults().find(x=>x.agency==='road');let raw={externalId:'EXT1',province:'تهران',happenedAt:'2026-11-11T10:00:00',severity:'جرحی',lossAmount:'۱۲۳٬۴۵۶',weather:'برفی',cause:'انحراف از مسیر',title:'عنوان آزمایشی',notificationStatus:'confirmed'};return HavadesDebug.integrations.mapRow(raw,cfg);}''')
  assert map_result['data']['weather']=='برفی',map_result
  assert map_result['data']['lossAmount']==123456,map_result
  assert not map_result['errors'],map_result
  print('PASS new optional source mapping fields from Persian numerals and JSON')

  assert not errors, errors

  # Simulate opening existing version 1.1 LocalStorage without new request array and mapping fields.
  old=page.evaluate('JSON.parse(JSON.stringify(HavadesDebug.getState()))')
  old.pop('supportRequests',None)
  new_fields={'title','weather','cause','lossAmount','notificationStatus'}
  for service in old['integrations']:
   service['mappings']=[m for m in service['mappings'] if m['target'] not in new_fields]
  migrated,migration_errors=create_app(browser,old_state=old)
  assert migrated.evaluate('HavadesDebug.getState().reports.length')==len(old['reports'])
  assert migrated.evaluate('HavadesDebug.getState().incidents.length')==len(old['incidents'])
  assert migrated.evaluate('Array.isArray(HavadesDebug.getState().supportRequests)')
  assert migrated.evaluate('HavadesDebug.getState().integrations.every(s=>s.mappings.some(m=>m.target==="lossAmount" && m.source===""))')
  assert not migration_errors,migration_errors
  print('PASS backward-compatible v1.1 LocalStorage migration preserving reports, incidents, custom mappings')

  scoped,scope_errors=create_app(browser)
  scoped.locator('#username').fill('tehran.view')
  scoped.locator('#password').fill('demo123')
  scoped.locator('.login-submit').click()
  scoped.locator('.nav-item',has_text='گزارش‌های آماری').click()
  scoped.get_by_role('tab',name='نقشه و آمار دستگاه‌ها').click()
  assert scoped.locator('#ref-org-map .map-pin').count()==2
  assert 'تبریز' not in scoped.locator('.ref-printable').all_inner_texts() if scoped.locator('.ref-printable').count() else True
  scoped.get_by_role('tab',name='نمودارهای استان و ارگان').click()
  assert scoped.locator('.ref-province-row').count()==1
  assert not scope_errors, scope_errors
  print('PASS provincial access control across reference organization views')
  browser.close()
  print('ALL REFERENCE WORKFLOW TESTS PASSED')

if __name__=='__main__': main()
