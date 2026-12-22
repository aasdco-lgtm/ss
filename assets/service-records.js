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
      </section>`;
    refresh();
    if (preview) showPreview();
  }

  function choose(value) { selected = value; preview = null; page = 0; search = ''; render(); }
  function clearPreview() { preview = null; const el = $('sr-preview'); if (el) el.innerHTML = ''; }
  async function previewFile() {
    const file = $('sr-file')?.files?.[0];
    if (!file) return alert('ابتدا فایل CSV را انتخاب کنید.');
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
      <tbody>${sample.map(r=>`<tr>${preview.headers.map((h,i)=>`<td>${esc(r[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <div class="form-actions"><button class="button" type="button" onclick="HavadesServiceRecords.savePreview()">ذخیره کامل همین فایل</button></div>`;
  }
  async function savePreview() {
    if (!preview) return;
    if (!confirm(`تمام ${preview.records.length} رکورد مجموعه «${TYPES[preview.category]}» با همه ستون‌ها ذخیره شود؟ داده قبلی همین مجموعه جایگزین خواهد شد.`)) return;
    try {
      const payload = { ...preview, importedAt:new Date().toISOString() };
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
      <tbody>${rows.map(r=>`<tr>${d.headers.map((h,i)=>`<td>${esc(r[i])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${d.headers.length}">رکوردی پیدا نشد.</td></tr>`}</tbody></table></div>
      <div class="form-actions"><button class="button ghost small-button" ${page===0?'disabled':''} onclick="HavadesServiceRecords.turnPage(-1)">قبلی</button>
      <span>صفحه ${fa(page+1)} از ${fa(pages)}</span>
      <button class="button ghost small-button" ${page>=pages-1?'disabled':''} onclick="HavadesServiceRecords.turnPage(1)">بعدی</button></div>
      <small class="help">نام ستون‌ها و متن سلول‌ها همان‌طور که از CSV خوانده شده‌اند نمایش داده می‌شوند؛ جدول صفحه‌بندی شده است.</small>`;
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
    render, choose, previewFile, clearPreview, savePreview, refresh, view,
    search:searchChanged, turnPage, backToSummary, exportCSV, remove
  };
})();