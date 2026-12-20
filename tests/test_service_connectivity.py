"""Service connector: browser HTTP/CORS fetch, CSV file, backup and sensitive key rules."""
from test_browser import create_app
from playwright.sync_api import sync_playwright
import json

def main():
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  page,errors=create_app(browser)
  page.locator('.login-submit').click()
  page.locator('.nav-item',has_text='مدیریت سرویس‌ها').click()
  page.locator('.integration-item').filter(has_text='پلیس').first.locator('button',has_text='ویرایش').click()
  page.locator('#transport').select_option('http')
  page.locator('#url').fill('https://api.example.test/traffic')
  page.locator('#authType').select_option('bearer')
  page.locator('#service-definition button[type=submit]').click()
  assert 'ذخیره' in page.locator('.toast').last.inner_text()
  page.route('https://api.example.test/traffic',lambda route:route.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*','Content-Type':'application/json'},body=json.dumps({'reports':[{'externalId':'API-POL-300','policeCode':'API-POL-300','province':'اصفهان','road':'اصفهان - نایین','happenedAt':'2026-11-13T14:00:00','latitude':32.5,'longitude':52.1,'severity':'injury','injured':1}]},ensure_ascii=False)))
  page.locator('#service-secret').fill('TEST-TEMP-KEY')
  page.locator('button',has_text='فراخوانی HTTP').click()
  page.wait_for_timeout(250)
  print('http toasts',page.locator('.toast').all_inner_texts())
  assert page.locator('#service-preview-output tbody tr').count()==1
  assert 'API-POL-300' in page.locator('#service-preview-output tbody').inner_text()
  assert 'TEST-TEMP-KEY' not in page.evaluate('JSON.stringify(localStorage)')
  page.on('dialog',lambda d:d.accept())
  count=page.evaluate('HavadesDebug.getState().incidents.length')
  page.locator('button',has_text='ثبت رکوردهای معتبر').click()
  assert page.evaluate('HavadesDebug.getState().incidents.length')==count+1
  print('PASS browser HTTP fetch, input normalization, new unique accident, no key persistence')

  page.locator('button',has_text='بازگشت به فهرست').click()
  page.locator('.integration-item').filter(has_text='هلال').first.locator('button',has_text='ویرایش').click()
  page.locator('#transport').select_option('file');page.locator('#format').select_option('csv')
  page.locator('#service-definition button[type=submit]').click()
  csv='externalId,policeCode,province,road,happenedAt,latitude,longitude,severity,injured\nRC-CSV-500,POL-1405-10101,آذربایجان شرقی,تبریز - صوفیان,1405/08/25 13:20,38.195,46.155,جرحی,2\n'
  page.locator('#service-input-file').set_input_files({'name':'rescue.csv','mimeType':'text/csv','buffer':csv.encode('utf8')})
  page.wait_for_timeout(100)
  page.locator('button',has_text='بررسی نگاشت بدون ثبت').click()
  print('CSV preview',page.locator('#service-preview-output').inner_text()[:300]);print('CSV toasts',page.locator('.toast').all_inner_texts()[-3:])
  assert 'RC-CSV-500' in page.locator('#service-preview-output').inner_text()
  page.locator('button',has_text='ثبت رکوردهای معتبر').click()
  log=page.evaluate('HavadesDebug.getState().integrationLogs[0]')
  assert log['summary']['linked']==1,log
  print('PASS CSV connector, new source linked to police sketch')
  assert not errors,errors
  browser.close()

if __name__=='__main__':main()
