"""Required agency defaults, safe migration and existing shared workflows."""
from test_browser import create_app
from playwright.sync_api import sync_playwright
from copy import deepcopy

NEW={'interior','rail','ports','maritime','medicolegal','ems','aviation'}
OLD={'police','road','hospital','redcrescent'}
ALL=NEW|OLD

def main():
 with sync_playwright() as p:
  b=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  page,errors=create_app(b); page.locator('.login-submit').click()
  original=page.evaluate('HavadesDebug.getState()')
  assert {x['id'] for x in original['agencies']}==ALL
  assert len(original['reports'])==58 and len(original['incidents'])==24
  assert len(original['integrations'])==4
  page.evaluate("App.go('agencies')")
  assert page.locator('.agency-catalog-table tbody tr').count()==11
  assert page.locator('.agency-symbol').count()==11
  page.evaluate("App.go('entry')")
  assert page.locator('.agency-chip').count()==11
  for key in sorted(NEW):
   page.evaluate("App.go('entry')")
   page.evaluate('(k)=>App.changeEntryAgency(k)',key)
   assert page.locator('.agency-chip.active .agency-symbol').count()==1
   page.locator('[name=externalId]').fill('V142-'+key)
   page.locator('[name=policeCode]').fill('POL-1405-10101')
   page.locator('#entry-form button[type=submit]').click()
   assert page.evaluate('(k)=>HavadesDebug.getState().reports.some(r=>r.agency===k&&r.externalId==="V142-"+k)',key)
   page.locator('.modal-close').click()
  assert page.evaluate('HavadesDebug.getState().incidents.length')==24
  assert page.evaluate('HavadesDebug.getState().reports.length')==65
  assert page.evaluate('HavadesDebug.getState().medicoLegalRecords.length')==len(original['medicoLegalRecords'])
  print('PASS 11 default agencies, icons, 7 manual registrations and existing sketch linkage; independent forensic notices intact')
  page.evaluate("App.go('services')")
  page.get_by_role('button',name='تعریف سرویس جدید').first.click()
  assert set(page.locator('#target option').evaluate_all('es=>es.map(e=>e.value)'))==ALL
  for key in NEW:
   result=page.evaluate('''k=>{const I=HavadesIntegrations,c=I.cfg({id:'test',name:'test',agency:k});return [I.checkConfig(c),I.mapRow({externalId:'X',province:'تهران',happenedAt:'1405/08/25 10:30',severity:'جرحی'},c)];}''',key)
   assert result[0]==[] and result[1]['data']['agency']==key and result[1]['errors']==[],result
  page.evaluate("App.go('users');App.showUserForm()")
  assert ALL <= set(page.locator('[name=agency] option').evaluate_all('es=>es.map(e=>e.value)'))
  print('PASS all new agencies eligible for service mapping and user assignment')
  # Simulate a real saved v1.4.1 catalogue with manually defined organization and deactivated police.
  old=deepcopy(original); old['reports']=[r for r in old['reports'] if not r['externalId'].startswith('DEMO-V143-')]; old['incidents']=[i for i in old['incidents'] if not all(r.startswith('R-DEMO-V143-') for r in i['sourceIds'])];
  for i in old['incidents']: i['sourceIds']=[r for r in i['sourceIds'] if not r.startswith('R-DEMO-V143-')]
  old['sequence']=16; old.pop('demoCoverageV143',None)
  old['agencies']=[a for a in old['agencies'] if a['id'] in OLD]
  old['agencies'][0].update(name='پلیس راهور سفارشی',active=False,icon='⭐')
  custom={'id':'org-existing-ems','name':'سازمان اورژانس کشور','active':False,'icon':'💙','description':'تنظیم قبلی'}
  old['agencies'].append(custom)
  old['integrations'][0]['name']='سرویس سفارشی قبلی'
  page2,e2=create_app(b,old_state=old)
  migrated=page2.evaluate('HavadesDebug.getState()')
  assert len(migrated['agencies'])==11
  assert 'ems' not in {a['id'] for a in migrated['agencies']}
  assert all(migrated[k]==old[k] for k in old if k not in {'agencies','reports','incidents','sequence'}), [k for k in old if k not in {'agencies','reports','incidents','sequence'} and migrated[k]!=old[k]]
  assert migrated['reports'][:44]==old['reports'] and len(migrated['reports'])==56
  assert len(migrated['incidents'])==24
  assert all({**new,'sourceIds':before['sourceIds']}==before and new['sourceIds'][:len(before['sourceIds'])]==before['sourceIds'] for before,new in zip(old['incidents'],migrated['incidents']))
  assert migrated['agencies'][0]==old['agencies'][0]
  match=next(a for a in migrated['agencies'] if a['id']==custom['id'])
  assert all(match[k]==v for k,v in custom.items())
  assert match['defaultAgencyKey']=='ems'
  # Restart same saved version, including a renamed custom equivalent: never append duplicates.
  match['name']='اورژانس سفارشی'
  page3,e3=create_app(b,old_state=migrated)
  assert page3.evaluate('HavadesDebug.getState().agencies.length')==11
  assert not (errors or e2 or e3), (errors,e2,e3)
  print('PASS upgrade preserves all existing reports, incidents, users, integrations, disabled states, IDs and custom icons; repeat load does not duplicate')
  b.close()
if __name__=='__main__':main()
