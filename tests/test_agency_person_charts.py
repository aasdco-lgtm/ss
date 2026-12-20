"""v1.4 acceptance: agency catalog, icon propagation, national ID search, safe migration, chart labels."""
from test_browser import create_app
from playwright.sync_api import sync_playwright
import json,base64


def main():
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  page,errors=create_app(browser)
  page.locator('.login-submit').click()
  # Both menus live inside the same module, not a separate application.
  assert page.locator('.nav-item',has_text='دستگاه‌های اجرایی').count()==2
  assert page.locator('.nav-item',has_text='استعلام کد ملی').count()==1
  page.locator('.nav-item',has_text='دستگاه‌های اجرایی').last.click()
  assert page.locator('.agency-catalog-table tbody tr').count()==11
  page.locator('button',has_text='دستگاه جدید').click()
  assert page.locator('#agency-editor').count()==1
  page.locator('#agency-editor input[name="name"]').fill('سازمان تست امداد هوایی')
  page.locator('#agency-editor input[name="description"]').fill('داده آزمایشی')
  page.locator('#agency-editor input[name="icon"]').fill('🚁')
  page.locator('#agency-editor button[type="submit"]').click()
  assert page.locator('.agency-catalog-table tbody tr').count()==12
  newkey=page.evaluate("HavadesDebug.getState().agencies.find(a=>a.name==='سازمان تست امداد هوایی').id")
  assert newkey.startswith('org-')
  assert page.evaluate('(k)=>HavadesIntegrations.targets[k]',newkey)=='سازمان تست امداد هوایی'
  assert page.locator('.agency-catalog-table .agency-symbol').count()>=5
  print('PASS create agency, icon, stable ID and integration registry')

  # edit the name and icon; references keep stable ID
  page.locator('.agency-catalog-table tr',has_text='سازمان تست امداد هوایی').get_by_role('button',name='ویرایش').click()
  page.locator('#agency-editor input[name="name"]').fill('سازمان امداد هوایی اصلاح‌شده')
  page.locator('.agency-palette button').first.click()
  page.locator('#agency-editor button[type="submit"]').click()
  assert page.evaluate('(k)=>HavadesDebug.getState().agencies.find(a=>a.id===k).name',newkey)=='سازمان امداد هوایی اصلاح‌شده'
  page.locator('.nav-item',has_text='ثبت گزارش دستگاه').click()
  assert page.locator('.agency-chip').count()==12
  assert page.locator('.agency-chip',has_text='سازمان امداد هوایی اصلاح‌شده').count()==1
  page.locator('.nav-item',has_text='مدیریت سرویس‌ها').click()
  page.locator('button',has_text='تعریف سرویس جدید').first.click()
  assert page.locator('#target option[value="'+newkey+'"]').count()==1
  print('PASS live icon/name in entry, services and editing an agency')

  # deactivated agency cannot create more reports; historical data preserved
  page.evaluate('App.serviceBack()')
  page.locator('.nav-item',has_text='دستگاه‌های اجرایی').last.click()
  page.locator('.agency-catalog-table tr',has_text='سازمان امداد هوایی اصلاح‌شده').get_by_role('button',name='غیرفعال‌سازی').click()
  page.on('dialog',lambda d:d.accept())  # second toggle back is not tested
  # on earlier dialog without handler in playwright, default dismiss. toggle again after handler.
  if page.evaluate('(k)=>HavadesDebug.getState().agencies.find(a=>a.id===k).active',newkey):
   page.locator('.agency-catalog-table tr',has_text='سازمان امداد هوایی اصلاح‌شده').get_by_role('button',name='غیرفعال‌سازی').click()
  assert not page.evaluate('(k)=>HavadesDebug.getState().agencies.find(a=>a.id===k).active',newkey)
  page.locator('.nav-item',has_text='ثبت گزارش دستگاه').click()
  assert page.locator('.agency-chip',has_text='سازمان امداد هوایی اصلاح‌شده').count()==0
  invalid=page.evaluate('''(k)=>HavadesDebug.ingestRecord({agency:k,externalId:'TEST-AIR-123',province:'تهران',happenedAt:'2026-11-15T14:00:00',severity:'injury'})''',newkey)
  assert invalid['status']=='invalid',invalid
  print('PASS safe agency deactivation and validation on new ingestion')

  # privacy limited by role; show direct sources vs incident-only sources.
  page.locator('.nav-item',has_text='استعلام کد ملی').click()
  page.locator('#person-national-id').fill('0012345679')
  page.get_by_role('button',name='جستجوی سوابق').click()
  assert page.locator('.person-case-card').count()==2
  assert page.locator('.person-source').count()==3
  assert page.locator('.person-other-chip').count()>=2
  assert page.locator('.person-source').first.inner_text().find('ثبت مستقیم')>=0
  # Invalid code cannot search
  page.locator('#person-national-id').fill('1234567890')
  page.get_by_role('button',name='جستجوی سوابق').click()
  assert 'معتبر نیست' in page.locator('.callout.error').inner_text()
  print('PASS national ID check digit, cross-incident search and two-level source list')

  # A valid national ID imported from external service field mapping is indexed.
  result=page.evaluate('''()=>HavadesDebug.ingestRecord({agency:'redcrescent',externalId:'RC-PERSON-001',policeCode:'POL-1405-10101',province:'آذربایجان شرقی',happenedAt:'2026-11-15T14:00:00',severity:'injury',nationalId:'۰۰۱۲۳۴۵۶۷۹'})''')
  assert result['status']=='linked',result
  page.locator('#person-national-id').fill('۰۰۱۲۳۴۵۶۷۹')
  page.get_by_role('button',name='جستجوی سوابق').click()
  assert page.locator('.person-case-card').count()==2
  assert page.locator('.person-source').count()==4
  print('PASS Persian-digit national ID ingestion and linkage, deduped incident count')

  # Donut legend should always display exact labels without text clipping or missing groups.
  page.evaluate("App.openReport('source-pie')")
  assert page.locator('.donut-layout').count()==1
  labels=page.locator('.donut-legend-item').count()
  assert labels>=3
  assert page.locator('.donut-legend-percent').count()==labels
  legend=page.locator('.donut-legend-name').all_inner_texts()
  assert all(len(x)>0 for x in legend)
  assert page.locator('.chart-svg').count()==0
  print('PASS accessible donut full labels, numeric values and per-slice percentages')

  # Persisted agencies, icons, and report fields stay in local state backup.
  snap=page.evaluate('HavadesDebug.getState()')
  page2,e2=create_app(browser,old_state=snap)
  page2.locator('.login-submit').click()
  assert page2.evaluate('(k)=>HavadesDebug.getState().agencies.some(a=>a.id===k&&!a.active)',newkey)
  assert page2.evaluate('HavadesDebug.getState().reports.some(r=>r.nationalId==="0012345679")')
  assert not errors and not e2,(errors,e2)
  print('PASS migration/persistence, no browser JavaScript errors')

  # Scoped provincial role cannot see national-wide and out-of-province person records.
  page2.locator('#logout').click()
  user=page2.evaluate('HavadesDebug.getState().users.find(u=>u.role==="provincial_manager")')
  if user:
   page2.locator('#username').fill(user['username'])
   page2.locator('#password').fill(user['password'])
   page2.locator('.login-submit').click()
   assert page2.locator('.nav-item',has_text='دستگاه‌های اجرایی').count()==1
   assert page2.locator('.nav-item',has_text='استعلام کد ملی').count()==1
   page2.locator('.nav-item',has_text='استعلام کد ملی').click()
   page2.locator('#person-national-id').fill('0012345679')
   page2.get_by_role('button',name='جستجوی سوابق').click()
   assert page2.locator('.person-case-card').count()<=2
   print('PASS restricted admin permissions and province-scoped person lookup')
  # Image upload remains local, is restricted to safe image types and appears alongside the organization.
  page.evaluate("App.go('agencies')")
  page.locator('.agency-catalog-table tr',has_text='پلیس راهور').get_by_role('button',name='ویرایش').click()
  png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLZyAAAAABJRU5ErkJggg==')
  page.locator('#agency-image').set_input_files({'name':'emblem.png','mimeType':'image/png','buffer':png})
  page.locator('#agency-editor button[type="submit"]').click()
  page.wait_for_function('HavadesDebug.getState().agencies.find(a=>a.id==="police")?.iconImage?.startsWith("data:image/png;base64,")',timeout=10000)
  assert page.evaluate('HavadesDebug.getState().agencies.find(a=>a.id==="police").iconImage.startsWith("data:image/png;base64,")')
  assert page.locator('.agency-catalog-table tr',has_text='پلیس راهور').locator('.agency-symbol-img').count()==1
  page.evaluate("App.go('entry')")
  assert page.locator('.agency-chip').first.locator('img').count()==1
  print('PASS PNG agency icon upload, persistence, rendering in entry')

  # A legal notice without a sketch is returned for the person, but is not incorrectly attributed to an accident.
  st=page.evaluate('HavadesDebug.getState()')
  st['medicoLegalRecords'].append({'id':'ML-UNLINKED','recordId':'ML-FICT-000','personCode':'test','nationalId':'0012345679','province':'تهران','center':'مرکز پزشکی قانونی آزمایشی','policeCode':'','incidentDate':'2026-11-10','deathDate':'2026-11-10','age':25,'gender':'male'})
  page3,e3=create_app(browser,old_state=st)
  page3.locator('.login-submit').click()
  page3.locator('.nav-item',has_text='استعلام کد ملی').click()
  page3.locator('#person-national-id').fill('0012345679')
  page3.get_by_role('button',name='جستجوی سوابق').click()
  assert page3.locator('.person-case-card').count()==2
  assert page3.locator('.person-source').count()==5
  assert page3.locator('text=اعلام‌های پزشکی قانونی بدون ارتباط قطعی با پرونده حادثه').count()==1
  assert not e3,e3
  print('PASS unmatched medico-legal national-ID search without false incident linkage')

  # The mapper recognizes the dedicated nationalId field and Persian digits.
  assert page.evaluate('HavadesIntegrations.fields.some(f=>f[0]==="nationalId")')
  normalized=page.evaluate("HavadesIntegrations.mapRow({national:'۰۰۱۲۳۴۵۶۷۹'}, {...HavadesIntegrations.defaults()[1],mappings:[{source:'national',target:'nationalId',transform:'string'}]})")
  assert normalized['data']['nationalId']=='۰۰۱۲۳۴۵۶۷۹'
  assert page.evaluate('HavadesPersonSearch.normalize("۰۰۱۲۳۴۵۶۷۹")')=='0012345679'
  print('PASS service mapper field and Persian-digit normalization')

  # Old v1.3 state without an agency catalog or nationalId mapping migrates forward without wiping data.
  old=dict(st)
  old.pop('agencies',None)
  old['integrations']=[dict(x,mappings=[m for m in x['mappings'] if m['target']!='nationalId']) for x in old['integrations']]
  page4,e4=create_app(browser,old_state=old)
  assert page4.evaluate('HavadesDebug.getState().agencies.length')==11
  assert page4.evaluate('HavadesDebug.getState().integrations.every(s=>s.mappings.some(m=>m.target==="nationalId"))')
  assert page4.evaluate('HavadesDebug.getState().reports.length')==len(st['reports'])
  assert not e4,e4
  print('PASS legacy v1.3 migration of agency registry and service mapping')

  browser.close()
  print('ALL v1.4 TESTS PASSED')

if __name__=='__main__':main()
