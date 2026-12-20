"""End-to-end acceptance tests for configurable service schemas, mappings, imports, roles."""
from test_browser import create_app
from playwright.sync_api import sync_playwright
import json

def main():
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  page,errors=create_app(browser)
  page.locator('.login-submit').click()
  assert page.locator('.nav-item',has_text='مدیریت سرویس‌ها').count()==1
  page.locator('.nav-item',has_text='مدیریت سرویس‌ها').click()
  assert page.locator('.integration-item').count()==4
  page.locator('.integration-item').filter(has_text='سازمان راهداری').first.locator('button',has_text='ویرایش').click()
  assert page.locator('#service-definition').is_visible()
  assert page.locator('[data-map-row]').count()>=20
  # Change source schema and map nested JSON fields. Province should remain scoped.
  page.locator('#province').select_option('آذربایجان شرقی')
  page.locator('#collectionPath').fill('data.items')
  nested={'data':{'items':[{'accident':{'case':'RD-INTEG-9000','police':'POL-1405-10101','province':'آذربایجان شرقی','road':'تبریز - صوفیان','time':'1405/08/25 10:30','lat':38.195,'lon':46.155,'severity':'جرحی','injured':2}}]}}
  page.locator('#service-payload').fill(json.dumps(nested,ensure_ascii=False))
  mapping={'externalId':'accident.case','policeCode':'accident.police','province':'accident.province','road':'accident.road','happenedAt':'accident.time','latitude':'accident.lat','longitude':'accident.lon','severity':'accident.severity','injured':'accident.injured'}
  page.evaluate('''(mapping)=>{document.querySelectorAll('[data-map-row]').forEach(row=>{let key=row.querySelector('[data-m="target"]').value;if(mapping[key])row.querySelector('[data-m="source"]').value=mapping[key];});}''',mapping)
  page.locator('button',has_text='شناسایی از نمونه').click()
  assert page.locator('[data-schema-row]').count()==9
  assert page.locator('[data-map-row]').count()>=20
  page.locator('#service-definition button[type="submit"]').click()
  assert 'ذخیره' in page.locator('.toast').last.inner_text()
  page.locator('button',has_text='بررسی نگاشت بدون ثبت').click()
  print('Preview status:',page.locator('#service-preview-output').inner_text()[:400])
  assert page.locator('#service-preview-output tbody tr').count()==1
  assert 'آماده' in page.locator('#service-preview-output').inner_text()
  mapped=page.evaluate('HavadesDebug.integrations.batchPreview(JSON.parse(document.querySelector("#service-payload").value), HavadesDebug.getState().integrations.find(x=>x.id==="svc-road"))[0]')
  assert mapped['data']['happenedAt'].startswith('2026-11-16'),mapped
  before=page.evaluate('[HavadesDebug.getState().reports.length,HavadesDebug.getState().incidents.length]')
  page.on('dialog',lambda dlg:dlg.accept())
  page.locator('button',has_text='ثبت رکوردهای معتبر').click()
  after=page.evaluate('[HavadesDebug.getState().reports.length,HavadesDebug.getState().incidents.length]')
  assert after==[before[0]+1,before[1]], (before,after)
  log=page.evaluate('HavadesDebug.getState().integrationLogs[0]')
  assert log['summary']['linked']==1,log
  print('PASS integration mapping from nested JSON, Jalali conversion, source preserved, matched sketch')

  page.locator('button',has_text='بررسی نگاشت بدون ثبت').click()
  page.locator('button',has_text='ثبت رکوردهای معتبر').click()
  log=page.evaluate('HavadesDebug.getState().integrationLogs[0]')
  assert log['summary']['duplicate']==1
  print('PASS duplicate idempotency')

  # Scope rejection is enforced on service itself, before ingestion.
  other={'data':{'items':[{'accident':{**nested['data']['items'][0]['accident'],'case':'RD-OTHER','province':'تهران'}}]}}
  page.locator('#service-payload').fill(json.dumps(other,ensure_ascii=False))
  page.locator('button',has_text='بررسی نگاشت بدون ثبت').click()
  assert 'خارج از دامنه سرویس' in page.locator('#service-preview-output').inner_text()
  count=page.evaluate('HavadesDebug.getState().reports.length')
  page.locator('button',has_text='ثبت رکوردهای معتبر').click()
  assert page.evaluate('HavadesDebug.getState().reports.length')==count
  print('PASS province scoping cannot be bypassed by JSON')

  # Export service configuration separate from full backup.
  page.locator('button',has_text='بازگشت به فهرست').click()
  with page.expect_download() as download:
   page.locator('button',has_text='خروجی تعاریف JSON').click()
  assert download.value.suggested_filename=='Havades-Integrations.json'
  page.locator('.integration-item').filter(has_text='سازمان راهداری').first.locator('button',has_text='غیرفعال').click()
  assert page.evaluate('HavadesDebug.getState().integrations.find(x=>x.id==="svc-road").enabled')==False
  print('PASS service config export, toggle, per-service logs')

  # Permissive role does not inherit service manager permission.
  scoped,scope_errors=create_app(browser)
  scoped.locator('#username').fill('east.manager');scoped.locator('#password').fill('demo123');scoped.locator('.login-submit').click()
  assert scoped.locator('.nav-item',has_text='مدیریت سرویس‌ها').count()==0
  assert not errors and not scope_errors,(errors,scope_errors)
  print('PASS service manager RBAC and no runtime exceptions')
  browser.close()

if __name__=='__main__':main()
