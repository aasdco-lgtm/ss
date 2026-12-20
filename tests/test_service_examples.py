"""Example config portability, schema rejection, backward-compatible saved state."""
from test_browser import create_app
from playwright.sync_api import sync_playwright
from pathlib import Path
import json
ROOT=Path(__file__).resolve().parent.parent

def main():
 with sync_playwright() as p:
  b=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  page,errors=create_app(b);page.locator('.login-submit').click();page.locator('.nav-item',has_text='مدیریت سرویس‌ها').click()
  page.on('dialog',lambda d:d.accept())
  page.locator('#service-import-defs').set_input_files(str(ROOT/'examples/integrations-config.json'))
  page.locator('.integration-item').nth(4).wait_for()
  assert page.locator('.integration-item').count()==5
  page.locator('.integration-item').filter(has_text='بیمارستان نمونه').locator('button',has_text='ویرایش').click()
  page.locator('#service-input-file').set_input_files(str(ROOT/'examples/nested-hospital-payload.json'))
  page.wait_for_timeout(100)
  page.locator('button',has_text='بررسی نگاشت بدون ثبت').click()
  assert 'MD-DEMO-NESTED-01' in page.locator('#service-preview-output tbody').inner_text()
  assert 'آماده برای ثبت' in page.locator('#service-preview-output').inner_text()
  before=page.evaluate('HavadesDebug.getState().incidents.length')
  page.locator('button',has_text='ثبت رکوردهای معتبر').click()
  assert page.evaluate('HavadesDebug.getState().incidents.length')==before
  assert page.evaluate('HavadesDebug.getState().integrationLogs[0].summary.linked')==1
  print('PASS portable example catalogue, nested hospital patient entry, existing sketch linkage')
  invalid=page.evaluate('''() => {const I=HavadesDebug.integrations,c=I.defaults()[0];let r=I.batchPreview({reports:[{externalId:'X',province:'تهران'}]},c);return [r[0].errors,I.checkConfig({...c,mappings:[...c.mappings,{source:'x',target:'externalId',transform:'string',valueMap:{}}]})];}''')
  assert invalid[0] and invalid[1]
  assert not errors,errors
  print('PASS mandatory mapping errors and duplicate target validation')
  b.close()
if __name__=='__main__':main()
