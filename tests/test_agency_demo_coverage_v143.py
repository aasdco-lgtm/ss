"""All default agencies have real seeded report entries; no change to processing or live data."""
from copy import deepcopy
from collections import Counter
from pathlib import Path
import json
from playwright.sync_api import sync_playwright
from test_browser import create_app

EXPECTED={'police':15,'road':10,'hospital':13,'redcrescent':6,'interior':2,'ems':2,'medicolegal':2,'rail':2,'ports':2,'maritime':2,'aviation':2}

def main():
 with sync_playwright() as p:
  b=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  page,errors=create_app(b); fresh=page.evaluate('HavadesDebug.getState()')
  assert Counter(r['agency'] for r in fresh['reports'])==EXPECTED
  assert len(fresh['incidents'])==24 and len(fresh['medicoLegalRecords'])==4
  assert Counter(id for i in fresh['incidents'] for id in i['sourceIds'])==Counter(r['id'] for r in fresh['reports'])
  assert len({(r['agency'],r['externalId']) for r in fresh['reports']})==58
  assert all(not page.evaluate('(record)=>HavadesDebug.validateReport(record)',r) for r in fresh['reports'])
  assert page.evaluate('HavadesSeed.agencyCoverageV143')==json.loads((Path(__file__).resolve().parents[1]/'examples/agency-coverage-v143.json').read_text())['reports']
  # Original 44 records are kept exactly; original incidents retain casualty counts.
  old=deepcopy(fresh); old['reports']=old['reports'][:44]; old['incidents']=old['incidents'][:16]; old['sequence']=16; old.pop('demoCoverageV143')
  for i in old['incidents']: i['sourceIds']=[x for x in i['sourceIds'] if not x.startswith('R-DEMO-V143-')]
  prior=page.evaluate('''s=>s.incidents.map(i=>{let x=HavadesDebug.deriveIncident(i,s);return [x.id,x.fatalities,x.injured,x.severeInjured]})''',old)
  assert page.evaluate('''s=>s.incidents.slice(0,16).map(i=>{let x=HavadesDebug.deriveIncident(i,s);return [x.id,x.fatalities,x.injured,x.severeInjured]})''',fresh)==prior
  page.locator('.login-submit').click(); page.evaluate("App.go('agency')")
  assert page.locator('.extra-agency-card').count()==11
  assert all(x.strip() != '۰ پیام' for x in page.locator('.extra-agency-header .pill').all_inner_texts())
  assert all('—' not in x for x in page.locator('.extra-agency-card').all_inner_texts())
  assert page.locator('.donut-legend-name').count()==11
  page.evaluate("App.openReport('orgmap')")
  for agency in EXPECTED:
   page.locator('#ref-org').select_option(agency)
   assert page.locator('#ref-org-map .map-pin').count()>0,agency
  page.evaluate("App.go('incidents');App.setIncidentView('messages')")
  for agency in EXPECTED:
   page.locator('#msg-agency').select_option(agency)
   assert page.locator('.data-table tbody tr').count()>=min(2,EXPECTED[agency]),agency
  print('PASS 11 agencies, 58 valid source records, 24 linked incidents, every agency visible on dashboard/map/raw list, prior casualty totals unchanged')
  upgraded,err2=create_app(b,old_state=old); migrated=upgraded.evaluate('HavadesDebug.getState()')
  assert migrated['reports']==fresh['reports']; assert len(migrated['incidents'])==24
  assert all(migrated[k]==old[k] for k in old if k not in {'reports','incidents','sequence'})
  again,err3=create_app(b,old_state=migrated); assert again.evaluate('HavadesDebug.getState()')==migrated
  print('PASS original demo migration append-only and restart idempotent')
  # Mixed datasets must not be contaminated, including previous edited catalogue.
  mixed=deepcopy(old); mixed['reports'][0]['createdBy']='operator'; mixed['reports'][0]['details']='اطلاعات کاربر'; mixed['agencies'][0]['name']='پلیس سفارشی'; mixed['integrations'][0]['name']='اتصال حفظ شود'
  unchanged,err4=create_app(b,old_state=mixed); assert unchanged.evaluate('HavadesDebug.getState()')==mixed
  print('PASS non-demo data and user settings unchanged')
  # User can explicitly import the optional package through the unchanged JSON input.
  upgraded.locator('.login-submit').click(); upgraded.evaluate("App.go('import');App.setImportTab('api')")
  payload=json.dumps({'reports':page.evaluate('HavadesSeed.agencyCoverageV143')},ensure_ascii=False)
  upgraded.locator('#api-payload').fill(payload); upgraded.locator('button',has_text='ارسال به موتور دریافت').click()
  assert upgraded.evaluate('HavadesDebug.getState().reports.length')==58
  assert upgraded.evaluate('HavadesDebug.getState().imports[0].duplicate')==14
  print('PASS standard JSON re-import skips all 14 duplicate reports')
  unchanged.locator('.login-submit').click(); unchanged.evaluate("App.go('import');App.setImportTab('api')")
  unchanged.locator('#api-payload').fill(payload); unchanged.locator('button',has_text='ارسال به موتور دریافت').click()
  manual=unchanged.evaluate('HavadesDebug.getState()')
  assert manual['reports'][:44]==mixed['reports'] and Counter(r['agency'] for r in manual['reports'])==EXPECTED
  assert manual['integrations']==mixed['integrations'] and manual['agencies']==mixed['agencies']
  assert manual['imports'][0]['linked']==6 and manual['imports'][0]['created']==8
  print('PASS optional explicit import adds missing samples without replacing user records or integrations')
  assert not (errors or err2 or err3 or err4), (errors,err2,err3,err4)
  b.close()
if __name__=='__main__':main()
