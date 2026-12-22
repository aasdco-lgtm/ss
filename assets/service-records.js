/* افزونه ورود و نگهداری عین داده‌های پوشه «شرح خدمات»
 * داده‌ها در IndexedDB همین مرورگر ذخیره می‌شوند؛ هیچ داده‌ای به سرور ارسال نمی‌شود.
 * فایل‌های CSV اصلی در مخزن کپی نمی‌شوند. کاربر مجاز آن‌ها را از رایانه سازمان بارگذاری می‌کند.
 */
(function () {
  'use strict';

  const DB_NAME = 'havades_service_records_v1';
  const STORE = 'datasets';
  const TYPES = {
    accident: 'رکورد تصادف',
    fatality: 'رکورد فوتی / پزشکی قانونی',
    emergency: 'رکورد مصدومین / اورژانس'
  };
  let selected = 'accident';
  let preview = null;
  let page = 0;
  let search = '';
  let mappingCategory = 'accident';
  const MAP_FIELDS = [['externalId','شماره گزارش منبع (الزامی)'],['policeCode','کد کروکی پلیس'],['province','استان (الزامی)'],['happenedAt','تاریخ و ساعت وقوع (الزامی)'],['road','نام راه یا محور'],['latitude','عرض جغرافیایی GPS (فقط اگر واقعاً GPS است)'],['longitude','طول جغرافیایی GPS (فقط اگر واقعاً GPS است)'],['projectedX','مختصات X خام (تبدیل‌نشده)'],['projectedY','مختصات Y خام (تبدیل‌نشده)'],['severity','شدت حادثه'],['collisionType','شرح نوع برخورد'],['lightCondition','وضعیت روشنایی'],['sceneCondition','وضعیت صحنه'],['distanceFrom','فاصله از مبدأ/نقطه مرجع'],['accidentAgent','عامل حادثه'],['regionType','نوع منطقه'],['areaType','محدوده درون‌شهری/برون‌شهری'],['impactMethod','نحوه برخورد'],['primaryCause','علت اولیه'],['policeStation','نام پاسگاه'],['stationCode','کد پاسگاه'],['provinceCode','کد استان'],['roadType','نوع راه'],['shoulderType','نوع شانه راه'],['shoulderWidth','عرض شانه راه'],['routeStart','ابتدای مسیر'],['routeEnd','انتهای مسیر'],['roadLength','طول راه'],['roadWidth','عرض راه'],['intersectionControl','وضعیت کنترل تقاطع'],['trafficDirection','جهت حرکت راه'],['roadDefect','نقص راه'],['speedLimit','سرعت مجاز'],['roadMaintenance','وضعیت تعمیرات راه'],['injured','تعداد مجروحان'],['severeInjured','مجروحان شدید'],['fatalities','تعداد متوفیان'],['weather','وضعیت هوا'],['cause','علت'],['details','شرح']];
  const FATALITY_MAP_FIELDS = [['reportYear','سال اعلام'],['reportMonth','ماه اعلام'],['province','استان معاینه'],['center','مرکز پزشکی قانونی'],['licenseNo','شماره جواز (شناسه حساس)'],['fullName','نام و نام خانوادگی (هویتی)'],['nationalId','کد ملی (هویتی)'],['gender','جنس'],['age','سن'],['incidentDate','تاریخ تصادف'],['deathDate','تاریخ فوت'],['deathTime','ساعت فوت'],['referralNo','شماره نامه ارجاعی (شناسه حساس)'],['policeCode','شماره کروکی کام ۱۱۴'],['causeOfDeath','علت فوت'],['deathPlace','محل فوت']];
  const EMS_MAP_FIELDS = [['missionId','شناسه مأموریت (الزامی)'],['centerName','نام مرکز (الزامی)'],['emergencyAddress','آدرس فوریت'],['latitude','عرض جغرافیایی'],['longitude','طول جغرافیایی'],['notifiedDate','تاریخ اطلاع‌رسانی (الزامی)'],['notifiedTime','ساعت اطلاع‌رسانی (الزامی)'],['sceneArrivalTime','ساعت رسیدن به صحنه'],['transferCount','تعداد انتقال به بیمارستان'],['hospitalName','نام بیمارستان'],['hospitalArrivalTime','ساعت رسیدن به بیمارستان']];

  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);
  const fa = n => Number(n || 0).toLocaleString('fa-IR');
  const dbOpen = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE))
        req.result.createObjectStore(STORE, { keyPath: 'category' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  async function getDataset(category) {
    const db = await dbOpen();
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(category);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }
  async function putDataset(dataset) {
    const db = await dbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(dataset);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }
  async function deleteDataset(category) {
    const db = await dbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(category);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  // CSV parser مطابق RFC4180: کوتیشن، کاما و خط جدید داخل سلول را حفظ می‌کند.
  function parseCSV(text, delimiter) {
    const rows = [];
    let row = [], cell = '', quoted = false;
    const input = String(text).replace(/^\uFEFF/, '');
    for (let i = 0; i < input.length; i++) {
      const c = input[i];
      if (c === '"') {
        if (quoted && input[i + 1] === '"') { cell += '"'; i++; }
        else quoted = !quoted;
      } else if (c === delimiter && !quoted) {
        row.push(cell); cell = '';
      } else if ((c === '\n' || c === '\r') && !quoted) {
        if (c === '\r' && input[i + 1] === '\n') i++;
        row.push(cell);
        if (row.some(v => v !== '')) rows.push(row);
        row = []; cell = '';
      } else cell += c;
    }
    if (quoted) throw new Error('یک کوتیشن در فایل CSV بسته نشده است.');
    row.push(cell);
    if (row.some(v => v !== '')) rows.push(row);
    if (!rows.length) throw new Error('فایل خالی است.');
    const headers = rows.shift().map((v, i) => i === 0 ? v.replace(/^\uFEFF/, '') : v);
    if (!headers.some(Boolean)) throw new Error('سربرگ ستون‌ها پیدا نشد.');
    // Store each CSV row as an array, not an object, so duplicate/blank headers
    // and every original column position are preserved without overwriting.
    const records = rows.map(values => headers.map((_, i) => values[i] ?? ''));
    return { headers, records };
  }

  function normalizeHeader(value) {
    return String(value || '').replace(/[يى]/g,'ی').replace(/ك/g,'ک')
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .toLowerCase().replace(/[\s_\-ـ().:：\/]+/g,'').trim();
  }
  const HEADER_ALIASES = {
    accident: {
      externalId:['SERIALNO','شناسه گزارش','شماره گزارش','کد گزارش','شناسه'],
      policeCode:['POLICECODE','کد کروکی','شماره کروکی','شماره كروكي','کروکی'],
      province:['OSTAN','استان','نام استان'],
      happenedAt:['ACCIDENTDATE','TARIKH_SHAMSI','تاریخ و ساعت وقوع','تاریخ وقوع','زمان وقوع'],
      road:['NAM_RAH','نام راه','نام محور','محور','راه'],
      areaType:['DARON_BRON','محدوده شهری','محدوده درون شهری','درون برون شهری'],
      roadType:['NOE_RAH','نوع راه'], shoulderType:['NOE_SHANE_RAH','نوع شانه راه'], shoulderWidth:['ARZ_SHANE','عرض شانه'],
      routeStart:['EBTEDA_RAH','ابتدای راه','ابتدای مسیر'], routeEnd:['ENTEHARAH','انتهای راه','انتهای مسیر'], roadLength:['TOL_RAH','طول راه'], roadWidth:['ARZ_RAH','عرض راه'],
      intersectionControl:['KONTROL_TAGHATO','کنترل تقاطع','وضعیت کنترل تقاطع'], trafficDirection:['JAHAT_HARKAT_RAH','جهت حرکت راه'], roadDefect:['NAGHS_RAH','نقص راه'], speedLimit:['SORAT_MOJAZ','سرعت مجاز'], roadMaintenance:['TAMIRAT_RAH','تعمیرات راه','وضعیت تعمیرات راه'],
      latitude:['LATITUDE','LAT','عرض جغرافیایی GPS'],
      longitude:['LONGITUDE','LON','LONG','طول جغرافیایی GPS'],
      projectedX:['XPOSITION','مختصات X','X'],
      projectedY:['YPOSITION','مختصات Y','Y'],
      severity:['SEVERITY','NOE_TASADOF','شدت حادثه','شدت','نوع تصادف'],
      collisionType:['NOE_BARKHORD','نوع برخورد'],
      lightCondition:['ROSHANAEI','LIGHTSTATUSID','وضعیت روشنایی','روشنایی'],
      sceneCondition:['VAZEATSAHNE','SCENESTATUSID','وضعیت صحنه'],
      distanceFrom:['DISTANCEFROM','فاصله از مبدأ','فاصله از نقطه مرجع'],
      accidentAgent:['AMELTASADOF','عامل تصادف','عامل حادثه'],
      regionType:['NOE_MANTAGHEH','نوع منطقه','نوع محدوده'],
      impactMethod:['NAHVE_BARKHORD','نحوه برخورد'],
      primaryCause:['ELAL_AVALI','علت اولیه','علت اولیه حادثه'],
      policeStation:['PASGAH','نام پاسگاه','پاسگاه'],
      stationCode:['CODE_PASGAH','کد پاسگاه'],
      provinceCode:['CODE_OSTAN','کد استان'],
      injured:['INJURED','تعداد مجروح','مجروح'],
      fatalities:['FATALITIES','تعداد فوتی','متوفیان','فوتی'],
      weather:['WEATHER','وضعیت هوا'], cause:['CAUSE','علت حادثه','علت'],
      details:['DETAILS','شرح','توضیحات']
    },
    fatality: {
      reportYear:['سال اعلام','سال','REPORTYEAR'],
      reportMonth:['ماه','ماه اعلام','REPORTMONTH'],
      province:['استان معاینه','استان','PROVINCE'],
      center:['مرکز پزشکی قانونی','مرکز','نام مرکز','CENTER'],
      licenseNo:['شماره جواز','شماره جواز دفن','LICENSENO'],
      fullName:['نام و نام خانوادگی','نام و نام‌خانوادگی','نام متوفی','FULLNAME'],
      nationalId:['کدملی','کد ملی','شماره ملی','NATIONALID'],
      gender:['جنس','جنسیت','GENDER'],
      age:['سن','AGE'],
      incidentDate:['تاریخ تصادف','تاریخ حادثه','INCIDENTDATE'],
      deathDate:['تاریخ فوت','تاریخ وفات','DEATHDATE'],
      deathTime:['ساعت فوت','زمان فوت','DEATHTIME'],
      referralNo:['شماره نامه ارجاعی','شماره نامه','شماره نامه معرفی','REFERRALNO'],
      policeCode:['شماره کروکی کام ۱۱۴','شماره کروکی','کد کروکی','شماره کروکی پلیس','POLICECODE'],
      causeOfDeath:['علت فوت','CAUSEOFDEATH'],
      deathPlace:['محل فوت','محل وقوع فوت','DEATHPLACE']
    },
    emergency: {
      missionId:['شناسه ماموریت','شناسه مأموریت','شماره ماموریت','کد ماموریت','MISSIONID'],
      centerName:['نام مرکز','مرکز','نام پایگاه','CENTERNAME'],
      emergencyAddress:['آدرس فوریت','نشانی فوریت','آدرس حادثه','آدرس'],
      latitude:['LAT','LATITUDE','عرض جغرافیایی'],
      longitude:['LONG','LON','LONGITUDE','طول جغرافیایی'],
      notifiedDate:['تاریخ اطلاع رسانی','تاریخ اطلاع‌رسانی','تاریخ اعلام','NOTIFIEDDATE'],
      notifiedTime:['ساعت اطلاع رسانی','ساعت اطلاع‌رسانی','ساعت اعلام','NOTIFIEDTIME'],
      sceneArrivalTime:['ساعت رسیدن به فوریت','ساعت رسیدن به صحنه','زمان رسیدن به صحنه','SCENEARRIVALTIME'],
      transferCount:['تعداد انتقال به بیمارستان','تعداد انتقال','تعداد اعزام به بیمارستان','TRANSFERCOUNT'],
      hospitalName:['بیمارستان','نام بیمارستان','HOSPITALNAME'],
      hospitalArrivalTime:['زمان رسیدن به درمانی','ساعت رسیدن به بیمارستان','زمان رسیدن به بیمارستان','HOSPITALARRIVALTIME']
    }
  };
  function detectMapping(category, headers) {
    const aliases = HEADER_ALIASES[category] || {};
    const normalized = headers.map(normalizeHeader);
    const fields = {};
    for (const [key, candidates] of Object.entries(aliases)) {
      const wanted = candidates.map(normalizeHeader);
      // Candidate order is intentional: ACCIDENTDATE takes precedence over
      // TARIKH_SHAMSI when both are present; the latter is a fallback only.
      let index = -1;
      for (const candidate of wanted) {
        index = normalized.findIndex(header => header === candidate);
        if (index >= 0) break;
      }
      if (index >= 0) fields[key] = index;
    }
    // شناسه گزارش و کد کروکی دو مفهوم مستقل‌اند؛ هرگز SERIALNO را جایگزین کد کروکی نکن.
    const note = category === 'accident' && fields.policeCode === undefined
      ? 'در فایل ستون مستقلی برای کد کروکی شناسایی نشد. شناسه گزارش جداگانه نگاشت می‌شود؛ بدون کد کروکی، پرونده وارد می‌شود اما به حادثه دیگری خودکار متصل نخواهد شد.'
      : '';
    return { agency: category === 'emergency' ? 'ems' : 'police', fields, note };
  }

  function detectDelimiter(text) {
    const line = String(text).replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] || '';
    const candidates = [',', ';', '\t'];
    return candidates.sort((a,b) => line.split(b).length - line.split(a).length)[0];
  }

  function render() {
    const root = $('content');
    if (!root) return;
    root.innerHTML = `
      <div class="page-header">
        <div><h1>داده‌های شرح خدمات</h1>
        <p>ورود، نگهداری و مشاهده سه مجموعه داده با حفظ نام ستون‌ها و مقادیر اصلی</p></div>
      </div>
      <section class="card" style="padding:18px;margin-bottom:18px">
        <h2>۱. انتخاب مجموعه و بارگذاری فایل اصلی</h2>
        <div class="callout">توجه: این نسخه اطلاعات را فقط در حافظه مرورگر همین رایانه نگه می‌دارد و برای کار چندکاربره یا داده محرمانه مناسب نیست. فایل واقعی دارای نام یا کد ملی پزشکی قانونی را فعلاً بارگذاری نکنید.</div>
        <div class="field">
          <label for="sr-category">نوع رکورد</label>
          <select id="sr-category" onchange="HavadesServiceRecords.choose(this.value)">
            ${Object.entries(TYPES).map(([k,v]) => `<option value="${k}" ${selected===k?'selected':''}>${esc(v)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="sr-encoding">کدگذاری فایل</label>
          <select id="sr-encoding">
            <option value="utf-8">UTF-8 (پیشنهادی)</option>
            <option value="windows-1256">Windows-1256 (اگر فارسی به‌هم‌ریخته است)</option>
          </select>
          <small class="help">اگر حروف فارسی اشتباه دیده شد، فایل را دوباره با گزینه دیگر بخوانید. فایل اصلی تغییر نمی‌کند.</small>
        </div>
        <div class="field">
          <label for="sr-file">فایل CSV</label>
          <input id="sr-file" type="file" accept=".csv,text/csv">
        </div>
        <div class="form-actions">
          <button class="button" type="button" onclick="HavadesServiceRecords.previewFile()">بررسی فایل</button>
          <button class="button ghost" type="button" onclick="HavadesServiceRecords.clearPreview()">پاک‌کردن پیش‌نمایش</button>
        </div>
        <div id="sr-preview" class="section-gap"></div>
      </section>
      <section class="card" style="padding:18px">
        <div class="card-title"><h2>۲. اطلاعات ذخیره‌شده</h2><button class="button ghost small-button" onclick="HavadesServiceRecords.refresh()">به‌روزرسانی</button></div>
        <div id="sr-stored" class="section-gap">در حال خواندن اطلاعات...</div>
      </section>
      <section class="card section-gap" style="padding:18px">
        <div class="card-title"><h2>۳. نگاشت ستون‌ها و اعمال در سامانه</h2></div>
        <p class="subtitle">ستون‌های فایل CSV را به فیلدهای سامانه وصل کنید؛ تنظیم نگاشت برای هر مجموعه جداگانه ذخیره می‌شود.</p>
        <div id="sr-mapping" class="section-gap">در حال آماده‌سازی نگاشت...</div>
      </section>`;
    refresh();
    if (preview) showPreview();
  }

  function choose(value) { selected = value; mappingCategory = value; preview = null; page = 0; search = ''; render(); }
  function clearPreview() { preview = null; const el = $('sr-preview'); if (el) el.innerHTML = ''; }
  async function previewFile() {
    const file = $('sr-file')?.files?.[0];
    if (!file) return alert('ابتدا فایل CSV را انتخاب کنید.');
    if (selected === 'fatality' && !confirm('فقط فایل کاملاً ساختگی یا ناشناس‌سازی‌شده را ادامه دهید. اطلاعات واقعی هویتی/پزشکی قانونی را در این نسخه بارگذاری نکنید. ادامه می‌دهید؟')) return;
    if (file.size > 30 * 1024 * 1024) return alert('حجم فایل بیش از ۳۰ مگابایت است.');
    try {
      const encoding = $('sr-encoding').value;
      const bytes = await file.arrayBuffer();
      const rawText = new TextDecoder(encoding, { fatal: false }).decode(bytes);
      const delimiter = detectDelimiter(rawText);
      const parsed = parseCSV(rawText, delimiter);
      if (!parsed.records.length) throw new Error('هیچ رکورد داده‌ای در فایل پیدا نشد.');
      preview = { category:selected, filename:file.name, encoding, delimiter, rawText,
        headers:parsed.headers, records:parsed.records, size:file.size };
      showPreview();
    } catch (e) { alert('خواندن فایل ناموفق بود: ' + e.message); }
  }
  function showPreview() {
    const el = $('sr-preview');
    if (!el || !preview) return;
    const sample = preview.records.slice(0, 4);
    el.innerHTML = `
      <div class="callout">فایل «${esc(preview.filename)}» خوانده شد؛ ${fa(preview.headers.length)} ستون و ${fa(preview.records.length)} رکورد شناسایی شد. هنوز چیزی ذخیره نشده است.</div>
      <div class="table-wrap section-gap"><table class="data-table"><thead><tr>${preview.headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${sample.map(r=>`<tr>${preview.headers.map((h,i)=>`<td>${preview.category==='fatality'?'••••••':esc(r[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <div class="form-actions"><button class="button" type="button" onclick="HavadesServiceRecords.savePreview()">ذخیره کامل همین فایل</button></div>`;
  }
  async function savePreview() {
    if (!preview) return;
    if (!confirm(`تمام ${preview.records.length} رکورد مجموعه «${TYPES[preview.category]}» با همه ستون‌ها ذخیره شود؟ داده قبلی همین مجموعه جایگزین خواهد شد.`)) return;
    try {
      const payload = { ...preview, mapping:detectMapping(preview.category, preview.headers), importedAt:new Date().toISOString() };
      await putDataset(payload);
      preview = null;
      alert('فایل با موفقیت در حافظه محلی همین مرورگر ذخیره شد.');
      refresh();
      const el = $('sr-preview'); if (el) el.innerHTML = '';
    } catch (e) { alert('ذخیره ناموفق بود: ' + e.message); }
  }
  async function refresh() {
    const el = $('sr-stored');
    if (!el) return;
    try {
      const entries = await Promise.all(Object.keys(TYPES).map(getDataset));
      el.innerHTML = `<div class="grid-3">${entries.map((d,i)=>`
        <div class="card" style="padding:14px">
          <strong>${TYPES[Object.keys(TYPES)[i]]}</strong>
          <div class="stat-number">${d ? fa(d.records.length) : '۰'}</div>
          <small>${d ? `${fa(d.headers.length)} ستون · ${esc(d.filename)}` : 'هنوز فایلی وارد نشده'}</small>
          ${d ? `<div class="form-actions"><button class="button small-button" onclick="HavadesServiceRecords.view('${d.category}')">مشاهده رکوردها</button><button class="button ghost small-button" onclick="HavadesServiceRecords.exportCSV('${d.category}')">خروجی CSV</button><button class="button ghost small-button" onclick="HavadesServiceRecords.remove('${d.category}')">حذف مجموعه</button></div>` : ''}
        </div>`).join('')}</div>`;
      const ems = window.App?.getEmsRecords?.() || [];
      if (ems.length) el.innerHTML += `<section class="card section-gap" style="padding:14px"><div class="card-title"><h3>مأموریت‌های اورژانس ثبت‌شده</h3><strong>${fa(ems.length)} مأموریت</strong></div><div class="table-wrap"><table class="data-table"><thead><tr><th>شناسه مأموریت</th><th>مرکز</th><th>تاریخ اطلاع</th><th>ساعت اطلاع</th><th>زمان رسیدن (دقیقه)</th><th>انتقال</th><th>بیمارستان</th></tr></thead><tbody>${ems.slice(-20).reverse().map(x=>`<tr><td>${esc(x.missionId)}</td><td>${esc(x.centerName)}</td><td>${esc(x.notifiedDate)}</td><td>${esc(x.notifiedTime)}</td><td>${x.responseMinutes===null?'—':fa(Math.round(x.responseMinutes*100)/100)}</td><td>${x.transferCount===null?'—':fa(x.transferCount)}</td><td>${esc(x.hospitalName||'—')}</td></tr>`).join('')}</tbody></table></div><small class="help">این مأموریت‌ها جدا از پرونده‌های تصادف نگهداری می‌شوند و هنوز به حادثه‌ای متصل نشده‌اند.</small></section>`;

      await renderMapping();
      if (window.__srCurrent) await view(window.__srCurrent);
    } catch (e) { el.textContent = 'خطا در خواندن حافظه مرورگر: ' + e.message; }
  }
  async function view(category) {
    const d = await getDataset(category);
    if (!d) return alert('برای این مجموعه داده‌ای ذخیره نشده است.');
    window.__srCurrent = category;
    const el = $('sr-stored');
    if (!el) return;
    const q = search.trim().toLocaleLowerCase();
    const filtered = q ? d.records.filter(r => r.some(v => String(v ?? '').toLocaleLowerCase().includes(q))) : d.records;
    const pageSize = 25, pages = Math.max(1, Math.ceil(filtered.length/pageSize));
    page = Math.min(page, pages-1);
    const rows = filtered.slice(page*pageSize, (page+1)*pageSize);
    el.innerHTML = `
      <div class="card-title"><h3>${esc(TYPES[category])} · ${fa(filtered.length)} رکورد</h3>
        <button class="button ghost small-button" onclick="HavadesServiceRecords.backToSummary()">بازگشت به خلاصه</button></div>
      <div class="field"><label for="sr-search">جست‌وجو در تمام ستون‌ها</label>
        <input id="sr-search" value="${esc(search)}" placeholder="عبارت مورد نظر..." oninput="HavadesServiceRecords.search(this.value)"></div>
      <div class="table-wrap"><table class="data-table"><thead><tr>${d.headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(r=>`<tr>${d.headers.map((h,i)=>`<td>${category==='fatality'?'••••••':esc(r[i])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${d.headers.length}">رکوردی پیدا نشد.</td></tr>`}</tbody></table></div>
      <div class="form-actions"><button class="button ghost small-button" ${page===0?'disabled':''} onclick="HavadesServiceRecords.turnPage(-1)">قبلی</button>
      <span>صفحه ${fa(page+1)} از ${fa(pages)}</span>
      <button class="button ghost small-button" ${page>=pages-1?'disabled':''} onclick="HavadesServiceRecords.turnPage(1)">بعدی</button></div>
      <small class="help">نام ستون‌ها و متن سلول‌ها همان‌طور که از CSV خوانده شده‌اند نمایش داده می‌شوند؛ جدول صفحه‌بندی شده است.</small>`;
  }
  async function renderMapping() {
    const el = $('sr-mapping');
    if (!el) return;
    const d = await getDataset(mappingCategory);
    if (!d) { el.innerHTML = `<div class="field"><label for="sr-map-category">مجموعه داده</label><select id="sr-map-category" onchange="HavadesServiceRecords.chooseMapping(this.value)">${Object.entries(TYPES).map(([k,v])=>`<option value="${k}" ${mappingCategory===k?'selected':''}>${esc(v)}</option>`).join('')}</select></div><div class="callout">برای این مجموعه هنوز فایلی ذخیره نشده است. ابتدا فایل را در بخش بالا بارگذاری کنید.</div>`; return; }
    const stored = d.mapping || detectMapping(d.category, d.headers);
    const mapFields = d.category === 'fatality' ? FATALITY_MAP_FIELDS : d.category === 'emergency' ? EMS_MAP_FIELDS : MAP_FIELDS;
    const agencyOptions = [['police','پلیس راهور'],['road','راهداری'],['ems','اورژانس'],['redcrescent','هلال احمر'],['hospital','مرکز درمانی']];
    el.innerHTML = `
      <div class="field"><label for="sr-map-category">مجموعه داده</label><select id="sr-map-category" onchange="HavadesServiceRecords.chooseMapping(this.value)">${Object.entries(TYPES).map(([k,v])=>`<option value="${k}" ${mappingCategory===k?'selected':''}>${esc(v)}</option>`).join('')}</select></div>
      <div class="callout">فایل «${esc(d.filename)}» · ${fa(d.records.length)} ردیف · ${fa(d.headers.length)} ستون. نگاشت برای همین مجموعه ذخیره می‌شود.</div>
      ${stored.note ? `<div class="callout">${esc(stored.note)}</div>` : ""}
      ${d.category==='fatality' ? `
      <div class="callout">این بخش فایل اصلی را در حافظه محلی نگه می‌دارد و مقدار سلول‌های پزشکی قانونی را نمایش نمی‌دهد. برای ورود ردیف‌ها به صفحه «اعلام‌های پزشکی قانونی» از همان صفحه، گزینه «ورود فایل CSV پزشکی قانونی» را انتخاب کنید؛ اتصال به حادثه پس از ورود و با تأیید کارشناس انجام می‌شود.</div>
      <div class="callout">چون ساختار و معنای ستون‌های این مجموعه هنوز تأیید نشده، سامانه مقصد پزشکی/هویتی از پیش تعیین نمی‌کند. برای هر ستون می‌توانید یک عنوان موقتِ بررسی بنویسید.</div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>ستون فایل</th><th>نمونه مقدار</th><th>عنوان موقت برای بررسی</th></tr></thead><tbody>
      ${d.headers.map((h,i)=>{const mapped=Object.entries(stored.fields||{}).find(([,column])=>column===i)?.[0]||'';const suggested=FATALITY_MAP_FIELDS.find(([key])=>key===mapped)?.[1]||'';return `<tr><td>${esc(h||'(بدون عنوان)')} · ستون ${fa(i+1)}</td><td>برای حفاظت از اطلاعات شخصی، مقدار نمونه نمایش داده نمی‌شود.</td><td><input id="sr-fatality-target-${i}" value="${esc(stored.reviewTargets?.[i]||suggested)}" placeholder="${esc(suggested||'عنوان فیلد برای بررسی')}"></td></tr>`;}).join('')}
      </tbody></table></div>
      <div class="form-actions"><button class="button ghost" type="button" onclick="HavadesServiceRecords.saveFatalityReviewMapping()">ذخیره نگاشتِ بررسی</button></div>
      <small class="help">این نگاشت صرفاً یادداشت بررسی است و برای تشخیص خودکار یا ثبت/اتصال اطلاعات استفاده نمی‌شود. برای نگاشت معنایی واقعی، ابتدا باید فرهنگ ستون‌های فایل و مجوز پردازش آن تأیید شود.</small>
      ` : `
      <div class="field"><label for="sr-map-agency">دستگاه مقصد</label><select id="sr-map-agency">${agencyOptions.map(([k,v])=>`<option value="${k}" ${(stored.agency|| (d.category==='emergency'?'ems':'police'))===k?'selected':''}>${v}</option>`).join('')}</select></div>
      <div class="grid-2">${mapFields.map(([key,label])=>`<div class="field"><label for="sr-map-${key}">${label}</label><select id="sr-map-${key}"><option value="">-- انتخاب ستون --</option>${d.headers.map((h,i)=>`<option value="${i}" ${String(stored.fields?.[key]??'')===String(i)?'selected':''}>${esc(h||'(بدون عنوان)')} · ستون ${fa(i+1)}</option>`).join('')}</select></div>`).join('')}</div>
      <div class="form-actions"><button class="button ghost" type="button" onclick="HavadesServiceRecords.autoMap()">تشخیص خودکار ستون‌ها</button><button class="button ghost" type="button" onclick="HavadesServiceRecords.saveMapping()">ذخیره نگاشت</button><button class="button" type="button" onclick="HavadesServiceRecords.applyMapping()">اعمال نگاشت و ثبت اطلاعات</button></div>
      <small class="help">${d.category==='emergency'?'مختصات اورژانس باید طول و عرض جغرافیایی اعشاری معتبر باشد؛ زمان رسیدن به صحنه در صورت عبور از نیمه‌شب به‌صورت روز بعد محاسبه می‌شود.':'برای پلیس، شناسه گزارش، استان و تاریخ/ساعت لازم است. اگر فایل شدت حادثه نداشته باشد، شدت «نامشخص» می‌ماند؛ NOE_TASADOF برای شدت و NOE_BARKHORD برای نوع برخورد استفاده می‌شود. روشنایی، وضعیت صحنه، فاصله، عامل حادثه، نوع منطقه، نحوه برخورد، علت اولیه و کدهای پاسگاه/استان نیز در صورت وجود قابل نگاشت‌اند؛ تمام ستون‌های دیگر هم در جزئیات گزارش خام حفظ می‌شوند. در صورت وجود هر دو تاریخ، ACCIDENTDATE اولویت دارد و TARIKH_SHAMSI فقط جایگزین تاریخ نامعتبر/غایب است. کد کروکی اختیاری است؛ در نبود آن اتصال خودکار انجام نمی‌شود. XPOSITION/YPOSITION خام‌اند و تا تأیید سیستم مختصات نباید به GPS تبدیل شوند.'}</small>`}`;
  }
  async function chooseMapping(category) { mappingCategory=category; await renderMapping(); }
  async function autoMap() {
    const d=await getDataset(mappingCategory); if(!d)return;
    d.mapping=detectMapping(d.category,d.headers);
    await putDataset(d);
    await renderMapping();
    const found=Object.keys(d.mapping.fields).length;
    const total=(d.category==='fatality'?FATALITY_MAP_FIELDS:d.category==='emergency'?EMS_MAP_FIELDS:MAP_FIELDS).length;
    alert(`تشخیص خودکار انجام شد: ${fa(found)} ستون از ${fa(total)} فیلد پیدا شد. موارد پیدا نشده را فقط در صورت اطمینان دستی انتخاب کنید.`);
  }
  async function saveMapping() {
    const d=await getDataset(mappingCategory); if(!d)return;
    const fields={}; (mappingCategory==='emergency'?EMS_MAP_FIELDS:MAP_FIELDS).forEach(([k])=>{const v=$('sr-map-'+k)?.value;if(v!=='')fields[k]=Number(v);});
    d.mapping={agency:$('sr-map-agency')?.value||'police',fields};
    await putDataset(d); alert('تنظیم نگاشت ذخیره شد.'); await renderMapping();
  }
  async function saveFatalityReviewMapping() {
    if (mappingCategory !== 'fatality') return;
    const d = await getDataset('fatality'); if (!d) return;
    const reviewTargets = d.headers.map((_, i) => $('sr-fatality-target-' + i)?.value?.trim() || '');
    const detected = detectMapping('fatality', d.headers);
    d.mapping = { ...detected, reviewTargets };
    await putDataset(d);
    alert('یادداشت نگاشت بررسی ذخیره شد؛ هیچ اطلاعاتی به پرونده‌های عمومی منتقل نشد.');
    await renderMapping();
  }
  async function applyMapping() {
    const d=await getDataset(mappingCategory); if(!d)return;
    if(d.category==='fatality')return alert('اعمال مستقیم داده پزشکی قانونی فعلاً غیرفعال است تا حفاظت و مجوز اختصاصی فراهم شود.');
    const fields={}; (mappingCategory==='emergency'?EMS_MAP_FIELDS:MAP_FIELDS).forEach(([k])=>{const v=$('sr-map-'+k)?.value;if(v!=='')fields[k]=Number(v);});
    const agency=$('sr-map-agency')?.value||'police';
    if(d.category==='emergency'){
      if(agency!=='ems')return alert('مجموعه اورژانس فقط باید به دستگاه اورژانس متصل شود.');
      if(['missionId','centerName','notifiedDate','notifiedTime'].some(k=>fields[k]===undefined))return alert('برای اورژانس، شناسه مأموریت، نام مرکز، تاریخ و ساعت اطلاع‌رسانی الزامی است.');
    } else {
      const required=['externalId','province','happenedAt'];
      if(required.some(k=>fields[k]===undefined))return alert('سه ستون شناسه گزارش، استان و تاریخ/ساعت وقوع باید مشخص شوند؛ شدت در صورت نبودن در فایل «نامشخص» ثبت می‌شود.');
    }
    if(d.category!=='emergency'&&agency==='police'&&fields.policeCode===undefined&&!confirm('در فایل کد کروکی مستقلی نگاشت نشده است. گزارش‌ها با شناسه منبع وارد می‌شوند، اما به پرونده دیگری خودکار متصل نمی‌شوند. ادامه می‌دهید؟'))return;
    if(!confirm(`نگاشت روی ${fa(d.records.length)} ردیف اجرا شود؟ اطلاعات خام حفظ می‌شود و رکوردهای تکراری دوباره ثبت نخواهند شد.`))return;
    const result=window.App?.applyServiceDataset?.({category:d.category,agency,headers:d.headers,records:d.records,fields});
    if(!result)return;
    alert(result.message);
    await refresh();
  }
  function searchChanged(value) {
    search = value; page = 0;
    if (window.__srCurrent) view(window.__srCurrent).then(() => {
      const input = $('sr-search');
      if (input) { input.focus(); input.setSelectionRange(search.length, search.length); }
    });
  }
  function turnPage(delta) { page = Math.max(0, page + delta); if (window.__srCurrent) view(window.__srCurrent); }
  function backToSummary() { window.__srCurrent = null; search=''; refresh(); }
  async function exportCSV(category) {
    const d = await getDataset(category);
    if (!d) return;
    const blob = new Blob(['\uFEFF', d.rawText], { type:'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url; a.download=d.filename || `${category}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }
  async function remove(category) {
    if (!confirm(`مجموعه «${TYPES[category]}» از حافظه این مرورگر حذف شود؟`)) return;
    await deleteDataset(category);
    window.__srCurrent = null; search=''; refresh();
  }

  window.HavadesServiceRecords = {
    render, choose, previewFile, clearPreview, savePreview, refresh, view, chooseMapping, autoMap, saveMapping, saveFatalityReviewMapping, applyMapping, parseCSV,
    search:searchChanged, turnPage, backToSummary, exportCSV, remove
  };
})();