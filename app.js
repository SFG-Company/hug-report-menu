'use strict';
/* HUG report builder mini app (Bale). Static page, no data of its own:
   - option lists (active visitors, recent Jalali days) arrive from the bot in the URL fragment  #hm=z<base64url deflate-raw JSON>
     (a fragment is never sent to the page host);
   - the user's choice goes back to the bot with Bale.WebApp.sendData(JSON) and the bot builds and sends the report.
   The bot re-validates everything; this page only helps to pick a valid request. */
(function () {
  const $ = id => document.getElementById(id);
  const WA = window.Bale && window.Bale.WebApp ? window.Bale.WebApp : null;
  const REPORTS = [
    { id: 'visits', t: 'ویزیت‌ها و درخواست', live: true, filters: ['period', 'visitor'] },
    { id: 'target', t: 'تارگت', live: false, filters: [] },
    { id: 'ceo', t: 'داشبورد مدیرعامل', live: false, filters: [] },
    { id: 'dues', t: 'مطالبات', live: false, filters: [] },
    { id: 'resources', t: 'منابع و مصارف', live: false, filters: [] }
  ];
  const PERIODS = [['today', 'امروز'], ['yday', 'دیروز'], ['7d', '۷ روز اخیر'], ['30d', '۳۰ روز اخیر'], ['month', 'ماه جاری'], ['pmonth', 'ماه قبل'], ['custom', 'بازهٔ دلخواه']];
  const FA = s => String(s).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const norm = s => String(s || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[‌\s]+/g, ' ').trim();
  const st = { r: 'visits', p: 'today', f: '', t: '', vis: 'all', visName: 'همه ویزیتورها' };
  let opt = { vs: [], ds: [] };

  function b64urlBytes(s) {
    const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u;
  }
  async function readOptions() {
    const h = (window.__hugHash && window.__hugHash.indexOf('hm=') >= 0) ? window.__hugHash : location.hash;
    const raw = h.replace(/^#/, '').split('&').map(x => x.split('=')).find(x => x[0] === 'hm');
    if (!raw || !raw[1]) throw new Error('nolist');
    const v = decodeURIComponent(raw[1]);
    if (v[0] === 'z') {
      if (typeof DecompressionStream === 'undefined') throw new Error('nozip');
      const stream = new Blob([b64urlBytes(v.slice(1))]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return JSON.parse(await new Response(stream).text());
    }
    if (v[0] === 'j') return JSON.parse(new TextDecoder().decode(b64urlBytes(v.slice(1))));
    throw new Error('badlist');
  }

  function chip(label, on, disabled, onClick, small) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (on ? ' on' : ''); b.disabled = !!disabled;
    b.textContent = label; if (small) { const s = document.createElement('small'); s.textContent = small; b.appendChild(s); }
    b.onclick = onClick; return b;
  }
  function drawReports() {
    const box = $('reports'); box.textContent = '';
    for (const r of REPORTS) box.appendChild(chip(r.t, st.r === r.id, !r.live, () => { st.r = r.id; draw(); }, r.live ? '' : '(به‌زودی)'));
  }
  function drawPeriods() {
    const box = $('periods'); box.textContent = '';
    for (const [id, t] of PERIODS) box.appendChild(chip(t, st.p === id, false, () => { st.p = id; draw(); }));
    $('custom').hidden = st.p !== 'custom';
  }
  function fillDays() {
    for (const id of ['from', 'to']) {
      const sel = $(id); sel.textContent = '';
      const ph = document.createElement('option'); ph.value = ''; ph.textContent = 'انتخاب روز'; sel.appendChild(ph);
      for (const d of opt.ds || []) { const o = document.createElement('option'); o.value = d; o.textContent = FA(d); sel.appendChild(o); }
      sel.onchange = () => { st[id === 'from' ? 'f' : 't'] = sel.value; drawSummary(); };
    }
  }
  function drawVisitors() {
    const q = norm($('vsearch').value), box = $('vlist'); box.textContent = '';
    const all = [['all', 'همه ویزیتورها'], ...(opt.vs || [])];
    const shown = all.filter(([c, n]) => c === 'all' || !q || norm(n).includes(q));
    for (const [code, name] of shown) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'item' + (st.vis === code ? ' on' : '');
      b.textContent = name; b.onclick = () => { st.vis = code; st.visName = name; drawVisitors(); drawSummary(); };
      box.appendChild(b);
    }
    if (shown.length === 1 && q) { const p = document.createElement('div'); p.className = 'item mute'; p.textContent = 'ویزیتوری با این نام پیدا نشد'; box.appendChild(p); }
  }
  function drawSummary() {
    const r = REPORTS.find(x => x.id === st.r), p = PERIODS.find(x => x[0] === st.p)[1];
    const range = st.p === 'custom' ? `از ${st.f ? FA(st.f) : '…'} تا ${st.t ? FA(st.t) : '…'}` : p;
    $('summary').textContent = `${r.t} · ${range} · ${st.visName} · متن`;
    $('go').disabled = !r.live || (st.p === 'custom' && (!st.f || !st.t));
  }
  function draw() {
    const r = REPORTS.find(x => x.id === st.r);
    drawReports(); drawPeriods();
    $('sec-period').hidden = !r.filters.includes('period');
    $('sec-visitor').hidden = !r.filters.includes('visitor');
    $('sec-soon').hidden = r.live; $('sec-soon').textContent = r.live ? '' : 'این گزارش به‌زودی به گزارش‌ساز اضافه می‌شود.';
    drawSummary();
  }
  function showMsg(t) { $('msg').textContent = t; $('msg').hidden = !t; }

  $('go').onclick = () => {
    const req = { v: 1, r: st.r, p: st.p, f: st.p === 'custom' ? st.f : '', t: st.p === 'custom' ? st.t : '', vis: st.vis, o: 'text' };
    if (st.p === 'custom' && st.f && st.t && st.f > st.t) { req.f = st.t; req.t = st.f; }
    const data = JSON.stringify(req);
    // Inside Bale, initData (signed by Bale) is present; the SDK script also loads in a normal browser, where it is empty.
    if (WA && WA.initData && typeof WA.sendData === 'function') { WA.sendData(data); return; }   // Bale closes the mini app after this
    $('preview').hidden = false; $('preview').textContent = 'Preview outside Bale - would send:\n' + data;
  };
  $('vsearch').oninput = drawVisitors;

  (async () => {
    try { if (WA && WA.ready) WA.ready(); if (WA && WA.expand) WA.expand(); } catch (e) { /* older clients */ }
    try {
      opt = await readOptions();
      $('fresh').textContent = `فهرست به‌روز از سیستم: ${FA(opt.today || '')} · ${FA((opt.vs || []).length)} ویزیتور فعال`;
    } catch (e) {
      console.error('options', e);
      showMsg(e.message === 'nozip' ? 'این نسخهٔ بله فهرست فشرده را باز نمی‌کند؛ فقط «همه ویزیتورها» در دسترس است.' : 'فهرست ویزیتورها نرسید؛ گزارش‌ساز را از دکمهٔ «🧭 گزارش‌ساز» داخل ربات باز کنید. فعلاً فقط «همه ویزیتورها» در دسترس است.');
    }
    fillDays(); drawVisitors(); draw();
  })();
})();
