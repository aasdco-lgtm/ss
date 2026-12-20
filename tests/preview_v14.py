from test_browser import create_app
from playwright.sync_api import sync_playwright
from pathlib import Path
root=Path(__file__).resolve().parent.parent/'preview'
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
 page,errors=create_app(b,width=1540,height=960)
 page.locator('.login-submit').click()
 page.locator('.nav-item',has_text='دستگاه‌های اجرایی').last.click()
 page.screenshot(path=str(root/'v14-agencies.png'),full_page=True)
 page.locator('.nav-item',has_text='استعلام کد ملی').click()
 page.locator('#person-national-id').fill('0012345679')
 page.get_by_role('button',name='جستجوی سوابق').click()
 page.screenshot(path=str(root/'v14-national-search.png'),full_page=True)
 page.evaluate("App.openReport('source-pie')")
 page.screenshot(path=str(root/'v14-charts.png'),full_page=True)
 assert not errors,errors
 print('Screenshots saved')
 b.close()
