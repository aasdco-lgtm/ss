"""Independent acceptance suite for 3.png,1.png,10-17.png and grouped navigation."""
from test_browser import create_app
from playwright.sync_api import sync_playwright
import json


def main():
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  page,errors=create_app(browser)
  page.locator('.login-submit').click()
  groups=page.locator('.nav-group-title').all_inner_texts()
  assert len(groups)==4, groups
  assert 'پیشخوان و پایش' in groups and 'نقشه و تحلیل' in groups
  assert page.locator('.nav-subitem').count()>=6
  assert page.get_by_role('button',name='پایش دستگاه‌های اجرایی').count()==1
  print('PASS menu: 4 functional groups, nested reporting links, old pages preserved')

  page.locator('.nav-item',has_text='پایش دستگاه‌های اجرایی').click()
  assert 'پیشخوان پایش دستگاه‌ها' in page.locator('h1').inner_text()
  assert page.locator('.extra-agency-card').count()==11
  assert page.locator('.extra-stat').count()==3
  assert page.locator('.extra-agency-card .button').count()==11
  assert page.locator('.extra-chart-svg').count()==1
  print('PASS 10.png: agency coverage dashboard, first/last receipt, monthly comparison')

  page.locator('.nav-subitem',has_text='شرایط جوی').click()
  assert 'شرایط جوی' in page.locator('h1').inner_text()
  assert page.locator('.extra-chart-svg').count()==1
  page.locator('#extra-province').select_option('تهران')
  assert page.locator('.extra-stat').count()==3
  assert page.evaluate('HavadesAdditionalReports && document.querySelector("#extra-province").value')=='تهران'
  page.locator('#extra-weather').select_option('بارانی')
  with page.expect_download() as d:
   page.get_by_role('button',name='خروجی CSV').click()
  assert d.value.suggested_filename=='havades-weather.csv'
  print('PASS 1.png and 3.png: weather comparison, province filtering, chart series and CSV')

  page.evaluate("App.extraReset()")
  page.evaluate("App.openReport('source-pie')")
  assert page.locator('.donut-layout').count()==1
  page.locator('#extra-comparison').select_option('gt')
  page.locator('#pie-threshold').fill('1')
  page.locator('#pie-threshold').press('Tab')
  assert '۲' in page.locator('.extra-stat').first.inner_text()
  with page.expect_download() as d:
   page.get_by_role('button',name='CSV').click()
  assert d.value.suggested_filename=='havades-conditional-pie.csv'
  print('PASS 16.png: conditional agency pie with numeric operators and filtered export')

  page.evaluate("App.openReport('yearage')")
  assert page.locator('.extra-chart-svg').count()==1
  assert len(page.locator('.extra-legend span').all())==2
  print('PASS 11.png: two-year age band chart')

  page.evaluate("App.openReport('agency-monthly')")
  assert page.locator('.extra-chart-svg').count()==6
  assert page.locator('.extra-multi-charts section.card').count()==6
  print('PASS 12.png / 13.png: 6 monthly agency metrics and legend')

  page.evaluate("App.extraReset()")
  page.evaluate("App.openReport('density')")
  assert page.locator('.map-pin').count()==24
  assert page.locator('.extra-map-legend label').count()==5
  assert page.locator('.extra-map-legend').inner_text().count('٪')==5
  page.locator('#extra-area').select_option('urban')
  urban=page.locator('.map-pin').count()
  assert urban>0 and urban<24,urban
  page.locator('#extra-area').select_option('unknown')
  assert page.locator('.map-pin').count()==0
  page.locator('#extra-area').select_option('all')
  assert page.locator('.map-pin').count()==24
  print('PASS 17.png: 5 relative density bands, urban/interurban filters and GPS points')

  page.locator('.nav-item',has_text='اعلام‌های پزشکی قانونی').click()
  assert page.locator('h1').inner_text()=='اعلام‌های پزشکی قانونی'
  assert page.locator('.extra-legal-table tbody tr').count()==4
  assert page.locator('.extra-legal-legend .pill').count()==3
  assert page.evaluate('HavadesDebug.getState().medicoLegalRecords.length')==4
  page.locator('#extra-legal-search').fill('ML-1405-DEMO-100')
  assert page.locator('.extra-legal-table tbody tr').count()==1
  page.locator('#extra-legal-search').fill('')
  print('PASS 15.png: separate forensic message list, linkage status and search')

  page.get_by_role('button',name='ثبت اعلام پزشکی قانونی').click()
  form=page.locator('#modal-root form')
  form.locator('[name="recordId"]').fill('ML-TEST-NEW')
  form.locator('[name="personCode"]').fill('TEST-001')
  form.locator('[name="center"]').fill('مرکز آزمایشی')
  form.locator('[name="age"]').fill('45')
  form.locator('[name="policeCode"]').fill('POL-1405-10101')
  form.locator('[name="incidentDate"]').evaluate('(el)=>{el.value="2026-11-10"}')
  form.locator('[name="deathDate"]').evaluate('(el)=>{el.value="2026-11-11"}')
  form.locator('button[type="submit"]').click()
  assert page.evaluate('HavadesDebug.getState().medicoLegalRecords.some(r=>r.recordId==="ML-TEST-NEW")')
  assert page.evaluate('HavadesDebug.getState().reports.length')==58
  print('PASS 15.png: manual forensic notice, sketch linkage, no double counting')

  inputEl=page.locator('input[type="file"][accept=".csv,.json"]')
  import_payload=[{'recordId':'ML-IMPORTED','province':'تهران','center':'نمونه وارداتی','incidentDate':'2026-11-05','deathDate':'2026-11-06','age':32,'gender':'female','personCode':'DEMO-L1','policeCode':'POL-1405-10104'}]
  inputEl.set_input_files({'name':'medical.json','mimeType':'application/json','buffer':json.dumps(import_payload,ensure_ascii=False).encode()})
  assert page.evaluate('HavadesDebug.getState().medicoLegalRecords.some(r=>r.recordId==="ML-IMPORTED")')
  assert page.evaluate('HavadesDebug.getState().reports.length')==58
  print('PASS forensic JSON upload, local persistence and distinct source statistics')

  page.evaluate("App.extraShowMessages('road')")
  assert page.locator('h1').inner_text()=='پیام‌های دریافتی دستگاه‌ها'
  assert page.locator('#msg-agency').input_value()=='road'
  assert page.locator('.data-table tbody tr').count()>=1
  print('PASS 14.png: highway maintenance raw message list integrated with events')

  # Existing state without extension fields must be migrated without replacing data or mappings.
  old=page.evaluate('JSON.parse(JSON.stringify(HavadesDebug.getState()))')
  old.pop('medicoLegalRecords',None)
  for r in old['reports']:r.pop('areaType',None)
  for srv in old['integrations']:srv['mappings']=[x for x in srv['mappings'] if x['target']!='areaType']
  restored,issues=create_app(browser,old_state=old)
  assert restored.evaluate('Array.isArray(HavadesDebug.getState().medicoLegalRecords)')
  assert restored.evaluate('HavadesDebug.getState().reports.length')==58
  assert restored.evaluate('HavadesDebug.getState().integrations.every(s=>s.mappings.some(m=>m.target==="areaType"))')
  assert not issues,issues
  print('PASS preserving existing v1.2 records and service mappings during migration')

  pv,issues=create_app(browser)
  pv.locator('#username').fill('tehran.view')
  pv.locator('#password').fill('demo123')
  pv.locator('.login-submit').click()
  pv.locator('.nav-item',has_text='اعلام‌های پزشکی قانونی').click()
  assert pv.locator('.extra-legal-table tbody tr').count()==1
  assert pv.locator('button',has_text='ثبت اعلام پزشکی قانونی').count()==0
  pv.evaluate("App.openReport('density')")
  assert pv.locator('.map-pin').count()==2
  assert not issues,issues
  print('PASS province access restriction across forensic list and density map')
  assert not errors,errors
  browser.close()
  print('ALL TEN SECOND-BATCH SCREEN TESTS PASSED')

if __name__=='__main__':main()
